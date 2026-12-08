from dataclasses import dataclass
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.document import Document, DocumentChunk, DocumentEmbedding


@dataclass(frozen=True)
class RetrievedChunk:
    """Semantic search match with provenance metadata and similarity score."""

    chunk_id: UUID
    document_id: UUID
    filename: str
    chunk_index: int
    page_number: int | None
    section_heading: str | None
    content: str
    similarity: float


async def search_similar_chunks(
    db: AsyncSession,
    *,
    org_id: UUID,
    query_embedding: list[float],
    top_k: int = 5,
    document_ids: list[UUID] | None = None,
) -> list[RetrievedChunk]:
    """Perform pgvector cosine similarity search strictly scoped to org_id."""
    distance = DocumentEmbedding.embedding.cosine_distance(query_embedding).label("distance")

    stmt = (
        select(DocumentChunk, Document.filename, distance)
        .join(DocumentEmbedding, DocumentEmbedding.chunk_id == DocumentChunk.id)
        .join(Document, Document.id == DocumentChunk.document_id)
        .where(
            DocumentEmbedding.org_id == org_id,
            DocumentChunk.org_id == org_id,
            Document.org_id == org_id,
            Document.status == "ready",
        )
    )

    if document_ids:
        stmt = stmt.where(Document.id.in_(document_ids))

    stmt = stmt.order_by(distance.asc()).limit(top_k)

    rows = (await db.execute(stmt)).all()
    results: list[RetrievedChunk] = []
    for chunk, filename, dist in rows:
        similarity = max(0.0, min(1.0, 1.0 - float(dist)))
        results.append(
            RetrievedChunk(
                chunk_id=chunk.id,
                document_id=chunk.document_id,
                filename=filename,
                chunk_index=chunk.chunk_index,
                page_number=chunk.page_number,
                section_heading=chunk.section_heading,
                content=chunk.content,
                similarity=round(similarity, 4),
            )
        )
    return results
