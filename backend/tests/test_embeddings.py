from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from app.core.config import get_settings
from app.services.embeddings import EmbeddingService, get_embedding_service


def test_get_embedding_service_raises_503_when_api_key_missing(monkeypatch) -> None:
    monkeypatch.setenv("GEMINI_API_KEY", "")
    get_settings.cache_clear()

    with pytest.raises(HTTPException) as exc_info:
        get_embedding_service()

    assert exc_info.value.status_code == 503
    assert "GEMINI_API_KEY" in exc_info.value.detail
    get_settings.cache_clear()


async def test_embedding_service_batches_and_returns_768_dim_vectors() -> None:
    service = EmbeddingService(api_key="test-key", dimensions=768, batch_size=2)
    recorded_batches: list[list[str]] = []

    class _FakeModels:
        def embed_content(self, *, model: str, contents: list[str], config: object) -> object:
            assert model == "gemini-embedding-001"
            recorded_batches.append(list(contents))
            return SimpleNamespace(
                embeddings=[SimpleNamespace(values=[0.1] * 768) for _ in contents]
            )

    service._client = SimpleNamespace(models=_FakeModels())  # type: ignore[assignment]

    vectors = await service.embed_documents(["chunk 1", "chunk 2", "chunk 3"])
    assert len(vectors) == 3
    assert all(len(v) == 768 for v in vectors)
    assert recorded_batches == [["chunk 1", "chunk 2"], ["chunk 3"]]


async def test_embedding_service_rejects_wrong_dimension_with_502() -> None:
    service = EmbeddingService(api_key="test-key", dimensions=768)

    class _BadModels:
        def embed_content(self, *, model: str, contents: list[str], config: object) -> object:
            return SimpleNamespace(embeddings=[SimpleNamespace(values=[0.1] * 128)])

    service._client = SimpleNamespace(models=_BadModels())  # type: ignore[assignment]

    with pytest.raises(HTTPException) as exc_info:
        await service.embed_query("password policy")

    assert exc_info.value.status_code == 502
