from datetime import datetime
from uuid import UUID

from pydantic import BaseModel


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
