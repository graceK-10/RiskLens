from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field


class CitationResponse(BaseModel):
    """Verified source citation returned with an assistant answer."""

    document_id: UUID
    filename: str
    chunk_id: UUID
    page_number: int | None
    section_heading: str | None
    similarity: float
    excerpt: str


class AskQuestionRequest(BaseModel):
    """Request payload for asking the AI Document Assistant a question."""

    question: str = Field(min_length=2, max_length=2000)
    conversation_id: UUID | None = None
    document_ids: list[UUID] | None = None
    top_k: int = Field(default=6, ge=1, le=12)


class ConversationMessageResponse(BaseModel):
    """Single message in a persisted assistant conversation."""

    id: UUID
    role: str
    content: str
    citations: list[CitationResponse]
    created_at: datetime


class AskQuestionResponse(BaseModel):
    """Response returned after asking a grounded question."""

    conversation_id: UUID
    title: str
    found_in_documents: bool
    user_message: ConversationMessageResponse
    assistant_message: ConversationMessageResponse


class ConversationSummaryResponse(BaseModel):
    """Conversation list item."""

    id: UUID
    title: str
    created_at: datetime
    updated_at: datetime


class ConversationListResponse(BaseModel):
    """List wrapper for user conversations."""

    items: list[ConversationSummaryResponse]
    total: int


class ConversationDetailResponse(BaseModel):
    """Full conversation thread with ordered messages and citations."""

    id: UUID
    title: str
    created_at: datetime
    updated_at: datetime
    messages: list[ConversationMessageResponse]
