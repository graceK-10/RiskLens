from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field


class DocumentResponse(BaseModel):
    """Document metadata returned in upload and list views."""

    id: UUID
    org_id: UUID
    uploaded_by: UUID | None
    filename: str
    file_type: str
    file_size_bytes: int
    sha256_hash: str
    page_count: int | None
    chunk_count: int
    status: str
    created_at: datetime


class DocumentChunkResponse(BaseModel):
    """Extracted document chunk with page/section citation metadata."""

    id: UUID
    chunk_index: int
    page_number: int | None
    section_heading: str | None
    content: str
    char_count: int


class DocumentDetailResponse(DocumentResponse):
    """Document metadata paired with its ordered extracted chunks."""

    chunks: list[DocumentChunkResponse]


class DocumentListResponse(BaseModel):
    """List wrapper for organisation documents."""

    items: list[DocumentResponse]
    total: int


class DocumentSearchRequest(BaseModel):
    """Semantic similarity search query scoped to the user's organisation."""

    query: str = Field(min_length=2, max_length=1000)
    top_k: int = Field(default=5, ge=1, le=20)
    document_ids: list[UUID] | None = None


class RetrievedChunkResponse(BaseModel):
    """Matched chunk returned from pgvector cosine similarity search."""

    chunk_id: UUID
    document_id: UUID
    filename: str
    chunk_index: int
    page_number: int | None
    section_heading: str | None
    content: str
    similarity: float


class DocumentSearchResponse(BaseModel):
    """Semantic search response payload."""

    query: str
    results: list[RetrievedChunkResponse]
