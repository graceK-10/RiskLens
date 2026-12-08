import asyncio
import logging

from fastapi import HTTPException, status
from google import genai
from google.genai import types

from app.core.config import get_settings

logger = logging.getLogger(__name__)


class EmbeddingService:
    """Wrapper around Google Gemini embeddings with batching and dimension checks."""

    def __init__(
        self,
        api_key: str,
        model_name: str = "gemini-embedding-001",
        dimensions: int = 768,
        batch_size: int = 50,
    ) -> None:
        self._client = genai.Client(api_key=api_key)
        self._model_name = model_name
        self._dimensions = dimensions
        self._batch_size = batch_size

    @property
    def model_name(self) -> str:
        """Return the configured embedding model name."""
        return self._model_name

    @property
    def dimensions(self) -> int:
        """Return the configured output vector dimensionality."""
        return self._dimensions

    def _embed_batch_sync(self, texts: list[str], task_type: str) -> list[list[float]]:
        response = self._client.models.embed_content(
            model=self._model_name,
            contents=texts,
            config=types.EmbedContentConfig(
                task_type=task_type,
                output_dimensionality=self._dimensions,
            ),
        )
        embeddings = response.embeddings or []
        if len(embeddings) != len(texts):
            raise ValueError(
                f"Expected {len(texts)} embeddings from Gemini, received {len(embeddings)}."
            )

        vectors: list[list[float]] = []
        for item in embeddings:
            values = list(item.values or [])
            if len(values) != self._dimensions:
                raise ValueError(
                    f"Expected {self._dimensions}-dim vector, received {len(values)}."
                )
            vectors.append(values)
        return vectors

    async def embed_documents(self, texts: list[str]) -> list[list[float]]:
        """Generate retrieval document embeddings for a list of chunk texts."""
        if not texts:
            return []

        all_vectors: list[list[float]] = []
        for start in range(0, len(texts), self._batch_size):
            batch = texts[start : start + self._batch_size]
            try:
                batch_vectors = await asyncio.to_thread(
                    self._embed_batch_sync, batch, "RETRIEVAL_DOCUMENT"
                )
            except Exception as exc:
                logger.exception("Failed to generate document embeddings via Gemini.")
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail="Failed to generate document embeddings from Gemini API.",
                ) from exc
            all_vectors.extend(batch_vectors)

        return all_vectors

    async def embed_query(self, query: str) -> list[float]:
        """Generate a single retrieval query embedding."""
        try:
            vectors = await asyncio.to_thread(
                self._embed_batch_sync, [query], "RETRIEVAL_QUERY"
            )
        except Exception as exc:
            logger.exception("Failed to generate query embedding via Gemini.")
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Failed to generate query embedding from Gemini API.",
            ) from exc
        return vectors[0]


def get_embedding_service() -> EmbeddingService:
    """FastAPI dependency returning a configured EmbeddingService."""
    settings = get_settings()
    if not settings.gemini_api_key:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Gemini API is not configured (GEMINI_API_KEY is missing).",
        )
    return EmbeddingService(
        api_key=settings.gemini_api_key,
        model_name=settings.gemini_embedding_model,
        dimensions=settings.gemini_embedding_dimensions,
    )
