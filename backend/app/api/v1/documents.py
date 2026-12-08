import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, UploadFile, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.rate_limit import rate_limit
from app.core.security import get_current_user, require_roles
from app.db.session import get_db
from app.models.document import Document, DocumentChunk, DocumentEmbedding
from app.models.user import User
from app.schemas.document import (
    DocumentChunkResponse,
    DocumentDetailResponse,
    DocumentListResponse,
    DocumentResponse,
    DocumentSearchRequest,
    DocumentSearchResponse,
    RetrievedChunkResponse,
)
from app.services.audit import record_audit_log
from app.services.document_parser import chunk_segments, extract_segments, validate_and_detect_file
from app.services.embeddings import EmbeddingService, get_embedding_service
from app.services.retrieval import search_similar_chunks
from app.services.storage import SupabaseStorageService, get_storage_service

router = APIRouter()


@router.post(
    "",
    response_model=DocumentResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit(max_requests=20, window_seconds=60, scope="document_upload"))],
)
async def upload_document(
    request: Request,
    file: Annotated[UploadFile, File(...)],
    current_user: Annotated[User, Depends(require_roles("admin", "analyst"))],
    db: Annotated[AsyncSession, Depends(get_db)],
    storage: Annotated[SupabaseStorageService, Depends(get_storage_service)],
    embeddings: Annotated[EmbeddingService, Depends(get_embedding_service)],
) -> DocumentResponse:
    """Validate, store, parse, chunk, and embed a PDF, DOCX, or TXT document."""
    settings = get_settings()
    raw_bytes = await file.read()

    validated = validate_and_detect_file(
        filename=file.filename,
        content=raw_bytes,
        max_bytes=settings.max_upload_size_bytes,
    )
    segments, page_count = extract_segments(raw_bytes, validated.file_type)
    chunks = chunk_segments(segments)
    vectors = await embeddings.embed_documents([chunk.content for chunk in chunks])

    doc_id = uuid.uuid4()
    storage_path = f"{current_user.org_id}/{doc_id}.{validated.file_type}"

    await storage.upload_bytes(
        storage_path=storage_path,
        data=raw_bytes,
        content_type=validated.content_type,
    )

    document = Document(
        id=doc_id,
        org_id=current_user.org_id,
        uploaded_by=current_user.id,
        filename=validated.sanitized_filename,
        file_type=validated.file_type,
        file_size_bytes=validated.file_size_bytes,
        sha256_hash=validated.sha256_hash,
        storage_path=storage_path,
        page_count=page_count,
        status="ready",
    )
    db.add(document)
    await db.flush()

    chunk_models: list[DocumentChunk] = []
    for chunk in chunks:
        chunk_model = DocumentChunk(
            org_id=current_user.org_id,
            document_id=document.id,
            chunk_index=chunk.chunk_index,
            page_number=chunk.page_number,
            section_heading=chunk.section_heading,
            content=chunk.content,
            char_count=chunk.char_count,
        )
        db.add(chunk_model)
        chunk_models.append(chunk_model)

    await db.flush()

    for chunk_model, vector in zip(chunk_models, vectors, strict=True):
        db.add(
            DocumentEmbedding(
                org_id=current_user.org_id,
                chunk_id=chunk_model.id,
                model_name=embeddings.model_name,
                embedding=vector,
            )
        )

    client_ip = request.client.host if request.client else None
    await record_audit_log(
        db,
        org_id=current_user.org_id,
        actor_id=current_user.id,
        action="document.uploaded",
        resource_type="document",
        resource_id=str(document.id),
        details={
            "filename": document.filename,
            "file_type": document.file_type,
            "file_size_bytes": document.file_size_bytes,
            "page_count": page_count,
            "chunk_count": len(chunks),
            "embedding_model": embeddings.model_name,
            "embedding_count": len(vectors),
        },
        ip_address=client_ip,
    )

    try:
        await db.commit()
    except Exception:
        await storage.delete_object(storage_path)
        raise

    await db.refresh(document)
    return DocumentResponse(
        id=document.id,
        org_id=document.org_id,
        uploaded_by=document.uploaded_by,
        filename=document.filename,
        file_type=document.file_type,
        file_size_bytes=document.file_size_bytes,
        sha256_hash=document.sha256_hash,
        page_count=document.page_count,
        chunk_count=len(chunks),
        status=document.status,
        created_at=document.created_at,
    )


@router.get("", response_model=DocumentListResponse)
async def list_documents(
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    q: Annotated[str | None, Query(max_length=120)] = None,
) -> DocumentListResponse:
    """List documents belonging to the authenticated user's organisation."""
    chunk_counts_sq = (
        select(
            DocumentChunk.document_id,
            func.count(DocumentChunk.id).label("chunk_count"),
        )
        .where(DocumentChunk.org_id == current_user.org_id)
        .group_by(DocumentChunk.document_id)
        .subquery()
    )

    stmt = (
        select(
            Document,
            func.coalesce(chunk_counts_sq.c.chunk_count, 0).label("chunk_count"),
        )
        .outerjoin(chunk_counts_sq, Document.id == chunk_counts_sq.c.document_id)
        .where(Document.org_id == current_user.org_id)
    )
    if q and q.strip():
        stmt = stmt.where(Document.filename.ilike(f"%{q.strip()}%"))
    stmt = stmt.order_by(Document.created_at.desc())

    rows = (await db.execute(stmt)).all()
    items = [
        DocumentResponse(
            id=doc.id,
            org_id=doc.org_id,
            uploaded_by=doc.uploaded_by,
            filename=doc.filename,
            file_type=doc.file_type,
            file_size_bytes=doc.file_size_bytes,
            sha256_hash=doc.sha256_hash,
            page_count=doc.page_count,
            chunk_count=int(chunk_count),
            status=doc.status,
            created_at=doc.created_at,
        )
        for doc, chunk_count in rows
    ]
    return DocumentListResponse(items=items, total=len(items))


@router.post("/search", response_model=DocumentSearchResponse)
async def search_documents(
    payload: DocumentSearchRequest,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    embeddings: Annotated[EmbeddingService, Depends(get_embedding_service)],
) -> DocumentSearchResponse:
    """Run pgvector semantic similarity search scoped strictly to the user's organisation."""
    query_vector = await embeddings.embed_query(payload.query)
    matches = await search_similar_chunks(
        db,
        org_id=current_user.org_id,
        query_embedding=query_vector,
        top_k=payload.top_k,
        document_ids=payload.document_ids,
    )
    return DocumentSearchResponse(
        query=payload.query,
        results=[
            RetrievedChunkResponse(
                chunk_id=match.chunk_id,
                document_id=match.document_id,
                filename=match.filename,
                chunk_index=match.chunk_index,
                page_number=match.page_number,
                section_heading=match.section_heading,
                content=match.content,
                similarity=match.similarity,
            )
            for match in matches
        ],
    )


@router.get("/{document_id}", response_model=DocumentDetailResponse)
async def get_document(
    document_id: uuid.UUID,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> DocumentDetailResponse:
    """Fetch a single document and its extracted chunks scoped to the user's org."""
    doc_result = await db.execute(
        select(Document).where(
            Document.id == document_id,
            Document.org_id == current_user.org_id,
        )
    )
    document = doc_result.scalar_one_or_none()
    if document is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document not found.",
        )

    chunk_rows = (
        await db.execute(
            select(DocumentChunk)
            .where(
                DocumentChunk.document_id == document.id,
                DocumentChunk.org_id == current_user.org_id,
            )
            .order_by(DocumentChunk.chunk_index.asc())
        )
    ).scalars().all()

    return DocumentDetailResponse(
        id=document.id,
        org_id=document.org_id,
        uploaded_by=document.uploaded_by,
        filename=document.filename,
        file_type=document.file_type,
        file_size_bytes=document.file_size_bytes,
        sha256_hash=document.sha256_hash,
        page_count=document.page_count,
        chunk_count=len(chunk_rows),
        status=document.status,
        created_at=document.created_at,
        chunks=[
            DocumentChunkResponse(
                id=chunk.id,
                chunk_index=chunk.chunk_index,
                page_number=chunk.page_number,
                section_heading=chunk.section_heading,
                content=chunk.content,
                char_count=chunk.char_count,
            )
            for chunk in chunk_rows
        ],
    )


@router.delete("/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_document(
    document_id: uuid.UUID,
    request: Request,
    current_user: Annotated[User, Depends(require_roles("admin", "analyst"))],
    db: Annotated[AsyncSession, Depends(get_db)],
    storage: Annotated[SupabaseStorageService, Depends(get_storage_service)],
) -> None:
    """Delete a document from Supabase Storage and the database with audit logging."""
    doc_result = await db.execute(
        select(Document).where(
            Document.id == document_id,
            Document.org_id == current_user.org_id,
        )
    )
    document = doc_result.scalar_one_or_none()
    if document is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document not found.",
        )

    storage_path = document.storage_path
    filename = document.filename
    await storage.delete_object(storage_path)
    await db.delete(document)

    client_ip = request.client.host if request.client else None
    await record_audit_log(
        db,
        org_id=current_user.org_id,
        actor_id=current_user.id,
        action="document.deleted",
        resource_type="document",
        resource_id=str(document_id),
        details={"filename": filename},
        ip_address=client_ip,
    )
    await db.commit()
