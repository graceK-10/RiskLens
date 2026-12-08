import uuid
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.rate_limit import rate_limit
from app.core.security import get_current_user
from app.db.session import get_db
from app.models.conversation import Conversation, ConversationMessage
from app.models.user import User
from app.schemas.assistant import (
    AskQuestionRequest,
    AskQuestionResponse,
    CitationResponse,
    ConversationDetailResponse,
    ConversationListResponse,
    ConversationMessageResponse,
    ConversationSummaryResponse,
)
from app.services.audit import record_audit_log
from app.services.embeddings import EmbeddingService, get_embedding_service
from app.services.rag import RagService, get_rag_service
from app.services.retrieval import search_similar_chunks

router = APIRouter()


def _build_title(question: str) -> str:
    cleaned = " ".join(question.strip().split())
    if len(cleaned) <= 80:
        return cleaned
    return cleaned[:77].rstrip() + "..."


def _to_message_response(message: ConversationMessage) -> ConversationMessageResponse:
    return ConversationMessageResponse(
        id=message.id,
        role=message.role,
        content=message.content,
        citations=[CitationResponse.model_validate(c) for c in (message.citations or [])],
        created_at=message.created_at,
    )


@router.post(
    "/ask",
    response_model=AskQuestionResponse,
    dependencies=[Depends(rate_limit(max_requests=30, window_seconds=60, scope="assistant_ask"))],
)
async def ask_assistant(
    payload: AskQuestionRequest,
    request: Request,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    embeddings: Annotated[EmbeddingService, Depends(get_embedding_service)],
    rag: Annotated[RagService, Depends(get_rag_service)],
) -> AskQuestionResponse:
    """Answer a question grounded in the user's organisation documents with citations."""
    question_text = payload.question.strip()

    if payload.conversation_id is not None:
        conv_result = await db.execute(
            select(Conversation).where(
                Conversation.id == payload.conversation_id,
                Conversation.org_id == current_user.org_id,
                Conversation.user_id == current_user.id,
            )
        )
        conversation = conv_result.scalar_one_or_none()
        if conversation is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Conversation not found.",
            )
    else:
        conversation = Conversation(
            org_id=current_user.org_id,
            user_id=current_user.id,
            title=_build_title(question_text),
        )
        db.add(conversation)
        await db.flush()

    query_vector = await embeddings.embed_query(question_text)
    retrieved_chunks = await search_similar_chunks(
        db,
        org_id=current_user.org_id,
        query_embedding=query_vector,
        top_k=payload.top_k,
        document_ids=payload.document_ids,
    )
    rag_result = await rag.answer_question(
        question=question_text,
        retrieved_chunks=retrieved_chunks,
    )

    user_msg = ConversationMessage(
        conversation_id=conversation.id,
        org_id=current_user.org_id,
        role="user",
        content=question_text,
        citations=[],
    )
    assistant_msg = ConversationMessage(
        conversation_id=conversation.id,
        org_id=current_user.org_id,
        role="assistant",
        content=rag_result.answer,
        citations=[c.to_json_dict() for c in rag_result.citations],
    )
    conversation.updated_at = datetime.now(UTC)
    db.add(user_msg)
    db.add(assistant_msg)
    await db.flush()

    client_ip = request.client.host if request.client else None
    await record_audit_log(
        db,
        org_id=current_user.org_id,
        actor_id=current_user.id,
        action="assistant.queried",
        resource_type="conversation",
        resource_id=str(conversation.id),
        details={
            "found_in_documents": rag_result.found_in_documents,
            "citation_count": len(rag_result.citations),
        },
        ip_address=client_ip,
    )
    await db.commit()
    await db.refresh(user_msg)
    await db.refresh(assistant_msg)

    return AskQuestionResponse(
        conversation_id=conversation.id,
        title=conversation.title,
        found_in_documents=rag_result.found_in_documents,
        user_message=_to_message_response(user_msg),
        assistant_message=_to_message_response(assistant_msg),
    )


@router.get("/conversations", response_model=ConversationListResponse)
async def list_conversations(
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ConversationListResponse:
    """List assistant conversations belonging to the current user in their org."""
    rows = (
        await db.execute(
            select(Conversation)
            .where(
                Conversation.org_id == current_user.org_id,
                Conversation.user_id == current_user.id,
            )
            .order_by(Conversation.updated_at.desc())
        )
    ).scalars().all()

    items = [
        ConversationSummaryResponse(
            id=conv.id,
            title=conv.title,
            created_at=conv.created_at,
            updated_at=conv.updated_at,
        )
        for conv in rows
    ]
    return ConversationListResponse(items=items, total=len(items))


@router.get("/conversations/{conversation_id}", response_model=ConversationDetailResponse)
async def get_conversation(
    conversation_id: uuid.UUID,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ConversationDetailResponse:
    """Fetch a single conversation thread and its ordered messages."""
    conv = (
        await db.execute(
            select(Conversation).where(
                Conversation.id == conversation_id,
                Conversation.org_id == current_user.org_id,
                Conversation.user_id == current_user.id,
            )
        )
    ).scalar_one_or_none()
    if conv is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversation not found.",
        )

    messages = (
        await db.execute(
            select(ConversationMessage)
            .where(
                ConversationMessage.conversation_id == conv.id,
                ConversationMessage.org_id == current_user.org_id,
            )
            .order_by(ConversationMessage.created_at.asc())
        )
    ).scalars().all()

    return ConversationDetailResponse(
        id=conv.id,
        title=conv.title,
        created_at=conv.created_at,
        updated_at=conv.updated_at,
        messages=[_to_message_response(msg) for msg in messages],
    )


@router.delete("/conversations/{conversation_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_conversation(
    conversation_id: uuid.UUID,
    request: Request,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> None:
    """Delete a conversation owned by the authenticated user."""
    conv = (
        await db.execute(
            select(Conversation).where(
                Conversation.id == conversation_id,
                Conversation.org_id == current_user.org_id,
                Conversation.user_id == current_user.id,
            )
        )
    ).scalar_one_or_none()
    if conv is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversation not found.",
        )

    await db.delete(conv)
    client_ip = request.client.host if request.client else None
    await record_audit_log(
        db,
        org_id=current_user.org_id,
        actor_id=current_user.id,
        action="conversation.deleted",
        resource_type="conversation",
        resource_id=str(conversation_id),
        ip_address=client_ip,
    )
    await db.commit()
