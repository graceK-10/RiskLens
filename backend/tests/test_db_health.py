from collections.abc import AsyncGenerator

from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.db.session import get_db, get_engine, get_session_factory
from app.main import app


class _DummySession:
    async def execute(self, _statement: object) -> None:
        return None


def test_db_health_returns_503_when_unconfigured(monkeypatch) -> None:
    monkeypatch.setenv("DATABASE_URL", "")
    get_settings.cache_clear()
    get_engine.cache_clear()
    get_session_factory.cache_clear()

    client = TestClient(app)
    response = client.get("/api/v1/health/db")
    assert response.status_code == 503
    assert "DATABASE_URL is missing" in response.json()["detail"]

    get_settings.cache_clear()
    get_engine.cache_clear()
    get_session_factory.cache_clear()


def test_db_health_returns_200_with_active_session() -> None:
    async def override_get_db() -> AsyncGenerator[_DummySession, None]:
        yield _DummySession()

    app.dependency_overrides[get_db] = override_get_db
    try:
        client = TestClient(app)
        response = client.get("/api/v1/health/db")
        assert response.status_code == 200
        assert response.json() == {"status": "ok", "database": "connected"}
    finally:
        app.dependency_overrides.clear()
