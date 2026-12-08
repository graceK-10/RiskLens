import io
import time
import uuid
from collections.abc import AsyncGenerator
from datetime import UTC, datetime

import docx
import jwt
import pymupdf
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.db.session import get_db
from app.main import app
from app.models.audit_log import AuditLog
from app.models.document import Document, DocumentChunk, DocumentEmbedding
from app.models.organisation import Organisation
from app.models.user import User
from app.services.document_parser import ExtractedSegment, chunk_segments
from app.services.embeddings import get_embedding_service
from app.services.retrieval import RetrievedChunk
from app.services.storage import get_storage_service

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


def _make_pdf_bytes(pages: list[str]) -> bytes:
    pdf_doc = pymupdf.open()
    for page_text in pages:
        page = pdf_doc.new_page()
        page.insert_text((72, 72), page_text)
    raw = pdf_doc.tobytes()
    pdf_doc.close()
    return raw


def _make_docx_bytes(heading: str, body: str) -> bytes:
    word_doc = docx.Document()
    word_doc.add_heading(heading, level=1)
    word_doc.add_paragraph(body)
    buf = io.BytesIO()
    word_doc.save(buf)
    return buf.getvalue()


class _FakeStorage:
    def __init__(self) -> None:
        self.objects: dict[str, bytes] = {}

    async def upload_bytes(self, storage_path: str, data: bytes, content_type: str) -> None:
        self.objects[storage_path] = data

    async def delete_object(self, storage_path: str) -> None:
        self.objects.pop(storage_path, None)


class _FakeEmbeddingService:
    model_name = "gemini-embedding-001"
    dimensions = 768

    async def embed_documents(self, texts: list[str]) -> list[list[float]]:
        return [[0.01 * (idx + 1)] * 768 for idx, _ in enumerate(texts)]

    async def embed_query(self, query: str) -> list[float]:
        return [0.05] * 768


class _FakeResult:
    def __init__(self, rows: list[object]) -> None:
        self._rows = rows

    def scalar_one_or_none(self) -> object:
        return self._rows[0] if self._rows else None

    def all(self) -> list[object]:
        return self._rows

    def scalars(self) -> "_FakeResult":
        return self


class _InMemoryDocumentSession:
    def __init__(self) -> None:
        self.users: dict[uuid.UUID, User] = {}
        self.documents: dict[uuid.UUID, Document] = {}
        self.chunks: list[DocumentChunk] = []
        self.embeddings: list[DocumentEmbedding] = []
        self.audit_logs: list[AuditLog] = []
        self.pending: list[object] = []

    def add(self, obj: object) -> None:
        self.pending.append(obj)

    async def flush(self) -> None:
        now = datetime.now(UTC)
        for obj in self.pending:
            if isinstance(obj, Document):
                if obj.id is None:
                    obj.id = uuid.uuid4()
                if obj.created_at is None:
                    obj.created_at = now
                self.documents[obj.id] = obj
            elif isinstance(obj, DocumentChunk):
                if obj.id is None:
                    obj.id = uuid.uuid4()
                self.chunks.append(obj)
            elif isinstance(obj, DocumentEmbedding):
                if obj.id is None:
                    obj.id = uuid.uuid4()
                self.embeddings.append(obj)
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
        if isinstance(obj, Document):
            self.documents.pop(obj.id, None)
            self.chunks = [c for c in self.chunks if c.document_id != obj.id]

    async def execute(self, statement: object) -> _FakeResult:
        sql = str(statement)
        params = statement.compile().params  # type: ignore[attr-defined]
        if "FROM users" in sql:
            target_id = next(iter(params.values()))
            user = self.users.get(target_id)
            return _FakeResult([user] if user else [])

        if "FROM documents LEFT OUTER JOIN" in sql:
            org_id = params.get("org_id_1")
            query_filter = params.get("filename_1")
            rows: list[tuple[Document, int]] = []
            for doc in self.documents.values():
                if doc.org_id != org_id:
                    continue
                if query_filter:
                    needle = str(query_filter).strip("%").lower()
                    if needle not in doc.filename.lower():
                        continue
                chunk_count = sum(1 for c in self.chunks if c.document_id == doc.id)
                rows.append((doc, chunk_count))
            rows.sort(key=lambda item: item[0].created_at, reverse=True)
            return _FakeResult(rows)  # type: ignore[arg-type]

        if "FROM documents" in sql:
            doc_id = next(iter(params.values()))
            org_id = list(params.values())[1]
            doc = self.documents.get(doc_id)
            if doc and doc.org_id == org_id:
                return _FakeResult([doc])
            return _FakeResult([])

        if "FROM document_chunks" in sql:
            doc_id = next(iter(params.values()))
            org_id = list(params.values())[1]
            matching = [
                c for c in self.chunks if c.document_id == doc_id and c.org_id == org_id
            ]
            matching.sort(key=lambda c: c.chunk_index)
            return _FakeResult(matching)  # type: ignore[arg-type]

        raise NotImplementedError(f"Unexpected query in stub: {sql}")


def _setup_env(
    monkeypatch,
    session: _InMemoryDocumentSession,
    storage: _FakeStorage,
) -> tuple[User, User, User]:
    monkeypatch.setenv("SUPABASE_JWT_SECRET", TEST_JWT_SECRET)
    get_settings.cache_clear()

    org_a = Organisation(id=uuid.uuid4(), name="Org Alpha")
    org_b = Organisation(id=uuid.uuid4(), name="Org Beta")
    analyst_a = User(id=uuid.uuid4(), org_id=org_a.id, email="analyst@alpha.test", role="analyst")
    viewer_a = User(id=uuid.uuid4(), org_id=org_a.id, email="viewer@alpha.test", role="viewer")
    admin_b = User(id=uuid.uuid4(), org_id=org_b.id, email="admin@beta.test", role="admin")
    session.users = {
        analyst_a.id: analyst_a,
        viewer_a.id: viewer_a,
        admin_b.id: admin_b,
    }

    async def override_get_db() -> AsyncGenerator[_InMemoryDocumentSession, None]:
        yield session

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_storage_service] = lambda: storage
    app.dependency_overrides[get_embedding_service] = lambda: _FakeEmbeddingService()
    return analyst_a, viewer_a, admin_b


def test_rejects_spoofed_pdf_magic_bytes(monkeypatch) -> None:
    session = _InMemoryDocumentSession()
    storage = _FakeStorage()
    analyst_a, _, _ = _setup_env(monkeypatch, session, storage)
    try:
        token = _make_token(sub=analyst_a.id, email=analyst_a.email)
        client = TestClient(app)
        resp = client.post(
            "/api/v1/documents",
            files={"file": ("fake.pdf", b"not actually a pdf", "application/pdf")},
            headers={"Authorization": f"Bearer {token}"},
        )
        assert resp.status_code == 400
        assert "signature" in resp.json()["detail"].lower()
    finally:
        app.dependency_overrides.clear()
        get_settings.cache_clear()


def test_rejects_disallowed_extension_and_oversized_upload(monkeypatch) -> None:
    session = _InMemoryDocumentSession()
    storage = _FakeStorage()
    analyst_a, _, _ = _setup_env(monkeypatch, session, storage)
    try:
        token = _make_token(sub=analyst_a.id, email=analyst_a.email)
        client = TestClient(app)

        ext_resp = client.post(
            "/api/v1/documents",
            files={"file": ("script.exe", b"MZ...", "application/octet-stream")},
            headers={"Authorization": f"Bearer {token}"},
        )
        assert ext_resp.status_code == 400

        monkeypatch.setenv("MAX_UPLOAD_SIZE_BYTES", "16")
        get_settings.cache_clear()
        size_resp = client.post(
            "/api/v1/documents",
            files={"file": ("policy.txt", b"0123456789abcdef012345", "text/plain")},
            headers={"Authorization": f"Bearer {token}"},
        )
        assert size_resp.status_code == 413
    finally:
        app.dependency_overrides.clear()
        get_settings.cache_clear()


def test_upload_pdf_docx_txt_and_retain_citations(monkeypatch) -> None:
    session = _InMemoryDocumentSession()
    storage = _FakeStorage()
    analyst_a, _, _ = _setup_env(monkeypatch, session, storage)
    try:
        token = _make_token(sub=analyst_a.id, email=analyst_a.email)
        client = TestClient(app)

        pdf_bytes = _make_pdf_bytes(["Access control requires MFA.", "Incident response within 1 hour."])
        pdf_resp = client.post(
            "/api/v1/documents",
            files={"file": ("../../security_policy.pdf", pdf_bytes, "application/pdf")},
            headers={"Authorization": f"Bearer {token}"},
        )
        assert pdf_resp.status_code == 201
        pdf_data = pdf_resp.json()
        assert pdf_data["filename"] == "security_policy.pdf"
        assert pdf_data["page_count"] == 2
        assert pdf_data["chunk_count"] == 2
        assert len(storage.objects) == 1

        detail = client.get(
            f"/api/v1/documents/{pdf_data['id']}",
            headers={"Authorization": f"Bearer {token}"},
        )
        assert detail.status_code == 200
        pages = [chunk["page_number"] for chunk in detail.json()["chunks"]]
        assert pages == [1, 2]

        docx_bytes = _make_docx_bytes("Encryption Standard", "All data at rest must use AES-256.")
        docx_resp = client.post(
            "/api/v1/documents",
            files={
                "file": (
                    "crypto.docx",
                    docx_bytes,
                    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                )
            },
            headers={"Authorization": f"Bearer {token}"},
        )
        assert docx_resp.status_code == 201
        docx_detail = client.get(
            f"/api/v1/documents/{docx_resp.json()['id']}",
            headers={"Authorization": f"Bearer {token}"},
        )
        assert docx_detail.json()["chunks"][0]["section_heading"] == "Encryption Standard"

        txt_resp = client.post(
            "/api/v1/documents",
            files={"file": ("notes.txt", b"Vendor risk review is annual.", "text/plain")},
            headers={"Authorization": f"Bearer {token}"},
        )
        assert txt_resp.status_code == 201
        assert len(session.audit_logs) == 3
        assert all(log.action == "document.uploaded" for log in session.audit_logs)
        assert len(session.embeddings) == len(session.chunks)
        assert all(len(emb.embedding) == 768 for emb in session.embeddings)
        assert all(emb.org_id == analyst_a.org_id for emb in session.embeddings)
    finally:
        app.dependency_overrides.clear()
        get_settings.cache_clear()


def test_rbac_and_cross_org_isolation(monkeypatch) -> None:
    session = _InMemoryDocumentSession()
    storage = _FakeStorage()
    analyst_a, viewer_a, admin_b = _setup_env(monkeypatch, session, storage)
    try:
        analyst_token = _make_token(sub=analyst_a.id, email=analyst_a.email)
        viewer_token = _make_token(sub=viewer_a.id, email=viewer_a.email)
        admin_b_token = _make_token(sub=admin_b.id, email=admin_b.email)
        client = TestClient(app)

        upload = client.post(
            "/api/v1/documents",
            files={"file": ("alpha_policy.txt", b"Alpha confidential policy.", "text/plain")},
            headers={"Authorization": f"Bearer {analyst_token}"},
        )
        assert upload.status_code == 201
        doc_id = upload.json()["id"]

        # Viewer can list & read, but cannot upload or delete.
        assert (
            client.get(
                "/api/v1/documents",
                headers={"Authorization": f"Bearer {viewer_token}"},
            ).status_code
            == 200
        )
        assert (
            client.post(
                "/api/v1/documents",
                files={"file": ("v.txt", b"viewer upload", "text/plain")},
                headers={"Authorization": f"Bearer {viewer_token}"},
            ).status_code
            == 403
        )
        assert (
            client.delete(
                f"/api/v1/documents/{doc_id}",
                headers={"Authorization": f"Bearer {viewer_token}"},
            ).status_code
            == 403
        )

        # Org B admin cannot see, read, or delete Org A's document.
        org_b_list = client.get(
            "/api/v1/documents",
            headers={"Authorization": f"Bearer {admin_b_token}"},
        )
        assert org_b_list.status_code == 200
        assert org_b_list.json()["total"] == 0
        assert (
            client.get(
                f"/api/v1/documents/{doc_id}",
                headers={"Authorization": f"Bearer {admin_b_token}"},
            ).status_code
            == 404
        )
        assert (
            client.delete(
                f"/api/v1/documents/{doc_id}",
                headers={"Authorization": f"Bearer {admin_b_token}"},
            ).status_code
            == 404
        )

        # Org A analyst can delete Org A's document.
        del_resp = client.delete(
            f"/api/v1/documents/{doc_id}",
            headers={"Authorization": f"Bearer {analyst_token}"},
        )
        assert del_resp.status_code == 204
        assert len(storage.objects) == 0
        assert session.audit_logs[-1].action == "document.deleted"
    finally:
        app.dependency_overrides.clear()
        get_settings.cache_clear()


def test_semantic_search_requires_auth_and_returns_org_scoped_citations(monkeypatch) -> None:
    session = _InMemoryDocumentSession()
    storage = _FakeStorage()
    analyst_a, _, _ = _setup_env(monkeypatch, session, storage)
    captured_org_ids: list[uuid.UUID] = []

    async def fake_search_similar_chunks(
        db: object,
        *,
        org_id: uuid.UUID,
        query_embedding: list[float],
        top_k: int = 5,
        document_ids: list[uuid.UUID] | None = None,
    ) -> list[RetrievedChunk]:
        captured_org_ids.append(org_id)
        assert len(query_embedding) == 768
        assert top_k == 3
        return [
            RetrievedChunk(
                chunk_id=uuid.uuid4(),
                document_id=uuid.uuid4(),
                filename="access_policy.pdf",
                chunk_index=0,
                page_number=2,
                section_heading=None,
                content="MFA is mandatory for all privileged accounts.",
                similarity=0.9123,
            )
        ]

    monkeypatch.setattr("app.api.v1.documents.search_similar_chunks", fake_search_similar_chunks)
    try:
        client = TestClient(app)
        unauth = client.post("/api/v1/documents/search", json={"query": "MFA requirements"})
        assert unauth.status_code == 401

        token = _make_token(sub=analyst_a.id, email=analyst_a.email)
        resp = client.post(
            "/api/v1/documents/search",
            json={"query": "MFA requirements", "top_k": 3},
            headers={"Authorization": f"Bearer {token}"},
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["query"] == "MFA requirements"
        assert len(body["results"]) == 1
        assert body["results"][0]["filename"] == "access_policy.pdf"
        assert body["results"][0]["page_number"] == 2
        assert body["results"][0]["similarity"] == 0.9123
        assert captured_org_ids == [analyst_a.org_id]
    finally:
        app.dependency_overrides.clear()
        get_settings.cache_clear()


def test_chunk_segments_never_splits_words_at_boundaries() -> None:
    sentence = (
        "Multi-factor authentication is required for remote access, privileged accounts, "
        "and systems containing sensitive or business-critical information. "
    )
    long_text = sentence * 12
    chunks = chunk_segments([ExtractedSegment(text=long_text, page_number=1)], max_chars=250, overlap_chars=50)
    assert len(chunks) > 2
    for chunk in chunks:
        first_word = chunk.content.split()[0]
        last_word = chunk.content.split()[-1]
        assert first_word in long_text.split()
        assert last_word in long_text.split()
