import time
import uuid
from collections.abc import AsyncGenerator
from datetime import UTC, datetime

import jwt
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.db.session import get_db
from app.main import app
from app.models.audit_log import AuditLog
from app.models.conversation import Conversation, ConversationMessage
from app.models.organisation import Organisation
from app.models.user import User
from app.services.embeddings import get_embedding_service
from app.services.rag import (
    NOT_FOUND_FALLBACK_MESSAGE,
    CitationItem,
    RagAnswerResult,
    get_rag_service,
)
from app.services.retrieval import RetrievedChunk

TEST_JWT_SECRET = "test-secret-key-with-at-least-32-bytes-length"


def _make_token(*, sub: uuid.UUID, email: str) -> str:
    now = int(time.time())
    return jwt.encode(
        {
            "sub": str(sub),
            "email": email,
            "aud": "authenticated",
            "role": "authenticated",
            "iat": now,
            "exp": now + 3600,
        },
        TEST_JWT_SECRET,
        algorithm="HS256",
    )


class _FakeEmbeddingService:
    async def embed_query(self, query: str) -> list[float]:
        return [0.05] * 768


class _FakeRagService:
    async def answer_question(
        self,
        *,
        question: str,
        retrieved_chunks: list[RetrievedChunk],
    ) -> RagAnswerResult:
        if not retrieved_chunks:
            return RagAnswerResult(
                answer=NOT_FOUND_FALLBACK_MESSAGE,
                found_in_documents=False,
                citations=[],
            )
        chunk = retrieved_chunks[0]
        return RagAnswerResult(
            answer="Passwords must be at least 14 characters long.",
            found_in_documents=True,
            citations=[
                CitationItem(
                    document_id=chunk.document_id,
                    filename=chunk.filename,
                    chunk_id=chunk.chunk_id,
                    page_number=chunk.page_number,
                    section_heading=chunk.section_heading,
                    similarity=chunk.similarity,
                    excerpt=chunk.content,
                )
            ],
        )


class _FakeResult:
    def __init__(self, rows: list[object]) -> None:
        self._rows = rows

    def scalar_one_or_none(self) -> object:
        return self._rows[0] if self._rows else None

    def scalars(self) -> "_FakeResult":
        return self

    def all(self) -> list[object]:
        return self._rows


class _InMemoryAssistantSession:
    def __init__(self) -> None:
        self.users: dict[uuid.UUID, User] = {}
        self.conversations: dict[uuid.UUID, Conversation] = {}
        self.messages: list[ConversationMessage] = []
        self.audit_logs: list[AuditLog] = []
        self.pending: list[object] = []

    def add(self, obj: object) -> None:
        self.pending.append(obj)

    async def flush(self) -> None:
        now = datetime.now(UTC)
        for obj in self.pending:
            if isinstance(obj, Conversation):
                if obj.id is None:
                    obj.id = uuid.uuid4()
                if obj.created_at is None:
                    obj.created_at = now
                if obj.updated_at is None:
                    obj.updated_at = now
                self.conversations[obj.id] = obj
            elif isinstance(obj, ConversationMessage):
                if obj.id is None:
                    obj.id = uuid.uuid4()
                if obj.created_at is None:
                    obj.created_at = now
                self.messages.append(obj)
            elif isinstance(obj, AuditLog):
                if obj.id is None:
                    obj.id = uuid.uuid4()
                self.audit_logs.append(obj)
        self.pending.clear()

    async def commit(self) -> None:
        await self.flush()

    async def refresh(self, _obj: object) -> None:
        return None

    async def delete(self, obj: object) -> None:
        if isinstance(obj, Conversation):
            self.conversations.pop(obj.id, None)
            self.messages = [m for m in self.messages if m.conversation_id != obj.id]

    async def execute(self, statement: object) -> _FakeResult:
        sql = str(statement)
        params = statement.compile().params  # type: ignore[attr-defined]
        if "FROM users" in sql:
            user = self.users.get(next(iter(params.values())))
            return _FakeResult([user] if user else [])

        if "FROM conversations" in sql:
            values = list(params.values())
            if len(values) == 3:
                conv_id, org_id, user_id = values
                conv = self.conversations.get(conv_id)
                if conv and conv.org_id == org_id and conv.user_id == user_id:
                    return _FakeResult([conv])
                return _FakeResult([])
            org_id, user_id = values
            matching = [
                c
                for c in self.conversations.values()
                if c.org_id == org_id and c.user_id == user_id
            ]
            matching.sort(key=lambda c: c.updated_at, reverse=True)
            return _FakeResult(matching)  # type: ignore[arg-type]

        if "FROM conversation_messages" in sql:
            conv_id, org_id = list(params.values())
            matching = [
                m
                for m in self.messages
                if m.conversation_id == conv_id and m.org_id == org_id
            ]
            matching.sort(key=lambda m: m.created_at)
            return _FakeResult(matching)  # type: ignore[arg-type]

        raise NotImplementedError(f"Unexpected query in stub: {sql}")


def _setup_env(
    monkeypatch,
    session: _InMemoryAssistantSession,
) -> tuple[User, User]:
    monkeypatch.setenv("SUPABASE_JWT_SECRET", TEST_JWT_SECRET)
    get_settings.cache_clear()

    org_a = Organisation(id=uuid.uuid4(), name="Org Alpha")
    org_b = Organisation(id=uuid.uuid4(), name="Org Beta")
    user_a = User(id=uuid.uuid4(), org_id=org_a.id, email="user@alpha.test", role="viewer")
    user_b = User(id=uuid.uuid4(), org_id=org_b.id, email="user@beta.test", role="admin")
    session.users = {user_a.id: user_a, user_b.id: user_b}

    async def override_get_db() -> AsyncGenerator[_InMemoryAssistantSession, None]:
        yield session

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_embedding_service] = lambda: _FakeEmbeddingService()
    app.dependency_overrides[get_rag_service] = lambda: _FakeRagService()
    return user_a, user_b


def test_ask_requires_authentication(monkeypatch) -> None:
    session = _InMemoryAssistantSession()
    _setup_env(monkeypatch, session)
    try:
        client = TestClient(app)
        resp = client.post("/api/v1/assistant/ask", json={"question": "What is our password policy?"})
        assert resp.status_code == 401
    finally:
        app.dependency_overrides.clear()
        get_settings.cache_clear()


def test_ask_creates_conversation_with_citations_and_supports_followup(monkeypatch) -> None:
    session = _InMemoryAssistantSession()
    user_a, user_b = _setup_env(monkeypatch, session)

    chunk = RetrievedChunk(
        chunk_id=uuid.uuid4(),
        document_id=uuid.uuid4(),
        filename="Password_Policy.pdf",
        chunk_index=0,
        page_number=2,
        section_heading="3.1 Password creation",
        content="User passwords must be at least 14 characters long.",
        similarity=0.79,
    )

    async def fake_search(*_args: object, **_kwargs: object) -> list[RetrievedChunk]:
        return [chunk]

    monkeypatch.setattr("app.api.v1.assistant.search_similar_chunks", fake_search)
    try:
        token_a = _make_token(sub=user_a.id, email=user_a.email)
        token_b = _make_token(sub=user_b.id, email=user_b.email)
        client = TestClient(app)

        first = client.post(
            "/api/v1/assistant/ask",
            json={"question": "What is the minimum password length?"},
            headers={"Authorization": f"Bearer {token_a}"},
        )
        assert first.status_code == 200
        first_body = first.json()
        conv_id = first_body["conversation_id"]
        assert first_body["found_in_documents"] is True
        assert len(first_body["assistant_message"]["citations"]) == 1
        assert first_body["assistant_message"]["citations"][0]["filename"] == "Password_Policy.pdf"
        assert first_body["assistant_message"]["citations"][0]["page_number"] == 2
        assert session.audit_logs[-1].action == "assistant.queried"

        followup = client.post(
            "/api/v1/assistant/ask",
            json={"question": "Can you repeat that?", "conversation_id": conv_id},
            headers={"Authorization": f"Bearer {token_a}"},
        )
        assert followup.status_code == 200
        assert followup.json()["conversation_id"] == conv_id

        detail = client.get(
            f"/api/v1/assistant/conversations/{conv_id}",
            headers={"Authorization": f"Bearer {token_a}"},
        )
        assert detail.status_code == 200
        assert len(detail.json()["messages"]) == 4

        # Cross-org isolation: Org B user cannot read, continue, or delete Org A's conversation.
        assert (
            client.get(
                f"/api/v1/assistant/conversations/{conv_id}",
                headers={"Authorization": f"Bearer {token_b}"},
            ).status_code
            == 404
        )
        assert (
            client.post(
                "/api/v1/assistant/ask",
                json={"question": "Hijack?", "conversation_id": conv_id},
                headers={"Authorization": f"Bearer {token_b}"},
            ).status_code
            == 404
        )
        assert (
            client.delete(
                f"/api/v1/assistant/conversations/{conv_id}",
                headers={"Authorization": f"Bearer {token_b}"},
            ).status_code
            == 404
        )

        # Owner can delete their own conversation.
        assert (
            client.delete(
                f"/api/v1/assistant/conversations/{conv_id}",
                headers={"Authorization": f"Bearer {token_a}"},
            ).status_code
            == 204
        )
        assert session.audit_logs[-1].action == "conversation.deleted"
    finally:
        app.dependency_overrides.clear()
        get_settings.cache_clear()


def test_ask_returns_not_found_when_no_chunks_match(monkeypatch) -> None:
    session = _InMemoryAssistantSession()
    user_a, _ = _setup_env(monkeypatch, session)

    async def empty_search(*_args: object, **_kwargs: object) -> list[RetrievedChunk]:
        return []

    monkeypatch.setattr("app.api.v1.assistant.search_similar_chunks", empty_search)
    try:
        token_a = _make_token(sub=user_a.id, email=user_a.email)
        client = TestClient(app)
        resp = client.post(
            "/api/v1/assistant/ask",
            json={"question": "What is our office lunch budget?"},
            headers={"Authorization": f"Bearer {token_a}"},
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["found_in_documents"] is False
        assert body["assistant_message"]["citations"] == []
        assert body["assistant_message"]["content"] == NOT_FOUND_FALLBACK_MESSAGE
    finally:
        app.dependency_overrides.clear()
        get_settings.cache_clear()
