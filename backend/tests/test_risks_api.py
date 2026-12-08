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
from app.models.document import Document, DocumentChunk
from app.models.organisation import Organisation
from app.models.risk import IdentifiedRisk, RiskRegisterEntry
from app.models.user import User
from app.services.risk_analyzer import AnalyzedFinding, get_risk_analyzer_service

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


class _FakeAnalyzerService:
    async def analyze_document(
        self,
        *,
        document: Document,
        chunks: list[DocumentChunk],
        framework: str = "general_grc",
        max_chunks: int = 30,
    ) -> list[AnalyzedFinding]:
        chunk = chunks[0]
        return [
            AnalyzedFinding(
                title="Missing MFA exception approval process",
                description="Document mentions MFA exceptions without specifying approval authority.",
                category="access_control",
                framework=framework,
                framework_reference="ISO 27001 A.8.5" if framework == "iso_27001" else None,
                finding_type="missing_requirement",
                suggested_likelihood=4,
                suggested_impact=5,
                suggested_mitigation="Require CISO sign-off and time-bound MFA exceptions.",
                reasoning="Uncontrolled MFA exceptions weaken privileged access security.",
                citations=[
                    {
                        "document_id": str(document.id),
                        "filename": document.filename,
                        "chunk_id": str(chunk.id),
                        "page_number": chunk.page_number,
                        "section_heading": chunk.section_heading,
                        "excerpt": chunk.content,
                    }
                ],
            ),
            AnalyzedFinding(
                title="Vague password rotation wording",
                description="Review cycle says 'periodically' without a defined cadence.",
                category="governance_compliance",
                framework=framework,
                framework_reference=None,
                finding_type="unclear_documentation",
                suggested_likelihood=2,
                suggested_impact=3,
                suggested_mitigation="Specify an annual policy review cadence.",
                reasoning="Ambiguous wording prevents consistent compliance tracking.",
                citations=[],
            ),
        ]


class _FakeResult:
    def __init__(self, rows: list[object]) -> None:
        self._rows = rows

    def scalar_one_or_none(self) -> object:
        return self._rows[0] if self._rows else None

    def scalars(self) -> "_FakeResult":
        return self

    def all(self) -> list[object]:
        return self._rows


class _InMemoryRiskSession:
    def __init__(self) -> None:
        self.users: dict[uuid.UUID, User] = {}
        self.documents: dict[uuid.UUID, Document] = {}
        self.chunks: list[DocumentChunk] = []
        self.findings: dict[uuid.UUID, IdentifiedRisk] = {}
        self.register_entries: dict[uuid.UUID, RiskRegisterEntry] = {}
        self.audit_logs: list[AuditLog] = []
        self.pending: list[object] = []

    def add(self, obj: object) -> None:
        self.pending.append(obj)

    async def flush(self) -> None:
        now = datetime.now(UTC)
        for obj in self.pending:
            if isinstance(obj, IdentifiedRisk):
                if obj.id is None:
                    obj.id = uuid.uuid4()
                if obj.created_at is None:
                    obj.created_at = now
                self.findings[obj.id] = obj
            elif isinstance(obj, RiskRegisterEntry):
                if obj.id is None:
                    obj.id = uuid.uuid4()
                if obj.created_at is None:
                    obj.created_at = now
                if obj.updated_at is None:
                    obj.updated_at = now
                self.register_entries[obj.id] = obj
            elif isinstance(obj, AuditLog):
                if obj.id is None:
                    obj.id = uuid.uuid4()
                self.audit_logs.append(obj)
        self.pending.clear()

    async def commit(self) -> None:
        await self.flush()

    async def refresh(self, _obj: object) -> None:
        return None

    async def execute(self, statement: object) -> _FakeResult:
        sql = str(statement)
        params = statement.compile().params  # type: ignore[attr-defined]
        if "FROM users" in sql:
            user = self.users.get(next(iter(params.values())))
            return _FakeResult([user] if user else [])

        if "FROM documents" in sql:
            doc_id, org_id = list(params.values())
            doc = self.documents.get(doc_id)
            if doc and doc.org_id == org_id:
                return _FakeResult([doc])
            return _FakeResult([])

        if "FROM document_chunks" in sql:
            doc_id, org_id = list(params.values())
            matching = [
                c for c in self.chunks if c.document_id == doc_id and c.org_id == org_id
            ]
            matching.sort(key=lambda c: c.chunk_index)
            return _FakeResult(matching)  # type: ignore[arg-type]

        if "FROM identified_risks" in sql:
            if "identified_risks.id =" in sql:
                finding_id, org_id = list(params.values())
                finding = self.findings.get(finding_id)
                if finding and finding.org_id == org_id:
                    return _FakeResult([finding])
                return _FakeResult([])

            org_id = params.get("org_id_1")
            review_status = params.get("review_status_1")
            document_id = params.get("document_id_1")
            framework_filter = params.get("framework_1")
            matching_findings = [
                f
                for f in self.findings.values()
                if f.org_id == org_id
                and (review_status is None or f.review_status == review_status)
                and (document_id is None or f.document_id == document_id)
                and (framework_filter is None or f.framework == framework_filter)
            ]
            matching_findings.sort(key=lambda f: f.created_at, reverse=True)
            return _FakeResult(matching_findings)  # type: ignore[arg-type]

        raise NotImplementedError(f"Unexpected query in stub: {sql}")


def _setup_env(
    monkeypatch,
    session: _InMemoryRiskSession,
) -> tuple[User, User, User, Document]:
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

    doc_id = uuid.uuid4()
    doc_a = Document(
        id=doc_id,
        org_id=org_a.id,
        uploaded_by=analyst_a.id,
        filename="Password_Policy.pdf",
        file_type="pdf",
        file_size_bytes=1024,
        sha256_hash="a" * 64,
        storage_path=f"{org_a.id}/{doc_id}.pdf",
        page_count=1,
        status="ready",
    )
    chunk_a = DocumentChunk(
        id=uuid.uuid4(),
        org_id=org_a.id,
        document_id=doc_id,
        chunk_index=0,
        page_number=1,
        section_heading="MFA",
        content="MFA is required unless an exception is granted.",
        char_count=48,
    )
    session.documents[doc_id] = doc_a
    session.chunks.append(chunk_a)

    async def override_get_db() -> AsyncGenerator[_InMemoryRiskSession, None]:
        yield session

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_risk_analyzer_service] = lambda: _FakeAnalyzerService()
    return analyst_a, viewer_a, admin_b, doc_a


def test_analyze_approve_reject_and_deterministic_scoring(monkeypatch) -> None:
    session = _InMemoryRiskSession()
    analyst_a, viewer_a, admin_b, doc_a = _setup_env(monkeypatch, session)
    try:
        analyst_token = _make_token(sub=analyst_a.id, email=analyst_a.email)
        viewer_token = _make_token(sub=viewer_a.id, email=viewer_a.email)
        admin_b_token = _make_token(sub=admin_b.id, email=admin_b.email)
        client = TestClient(app)

        # Viewer cannot trigger AI analysis.
        assert (
            client.post(
                f"/api/v1/risks/analyze/{doc_a.id}",
                headers={"Authorization": f"Bearer {viewer_token}"},
            ).status_code
            == 403
        )

        # Org B admin cannot analyze Org A's document.
        assert (
            client.post(
                f"/api/v1/risks/analyze/{doc_a.id}",
                headers={"Authorization": f"Bearer {admin_b_token}"},
            ).status_code
            == 404
        )

        # Analyst scans document with ISO 27001 lens -> stages 2 pending findings, 0 register entries yet.
        scan = client.post(
            f"/api/v1/risks/analyze/{doc_a.id}?framework=iso_27001",
            headers={"Authorization": f"Bearer {analyst_token}"},
        )
        assert scan.status_code == 201
        scan_body = scan.json()
        assert scan_body["framework"] == "iso_27001"
        assert scan_body["findings_created"] == 2
        assert len(session.register_entries) == 0
        assert session.audit_logs[-1].action == "document.risk_analyzed"

        first_finding_id = scan_body["findings"][0]["id"]
        second_finding_id = scan_body["findings"][1]["id"]
        assert scan_body["findings"][0]["framework"] == "iso_27001"
        assert scan_body["findings"][0]["framework_reference"] == "ISO 27001 A.8.5"
        assert scan_body["findings"][0]["suggested_inherent_score"] == 20
        assert scan_body["findings"][0]["suggested_inherent_rating"] == "critical"

        # Viewer can read findings but cannot approve/reject.
        assert (
            client.get(
                "/api/v1/risks/findings?review_status=pending",
                headers={"Authorization": f"Bearer {viewer_token}"},
            ).json()["total"]
            == 2
        )
        assert (
            client.post(
                f"/api/v1/risks/findings/{first_finding_id}/approve",
                json={"control_effectiveness": 3},
                headers={"Authorization": f"Bearer {viewer_token}"},
            ).status_code
            == 403
        )

        # Org B admin cannot approve or reject Org A's finding.
        assert (
            client.post(
                f"/api/v1/risks/findings/{first_finding_id}/approve",
                json={"control_effectiveness": 3},
                headers={"Authorization": f"Bearer {admin_b_token}"},
            ).status_code
            == 404
        )

        # Analyst approves finding 1 with control_effectiveness=4 -> L4*I5=20 (critical), residual 20*0.55=11 (high).
        approve = client.post(
            f"/api/v1/risks/findings/{first_finding_id}/approve",
            json={
                "existing_controls": "SSO enforced on core apps",
                "control_effectiveness": 4,
                "review_notes": "Confirmed gap with IAM team.",
            },
            headers={"Authorization": f"Bearer {analyst_token}"},
        )
        assert approve.status_code == 200
        approve_body = approve.json()
        assert approve_body["finding"]["review_status"] == "approved"
        assert approve_body["risk_entry"]["inherent_score"] == 20
        assert approve_body["risk_entry"]["inherent_rating"] == "critical"
        assert approve_body["risk_entry"]["residual_score"] == 11
        assert approve_body["risk_entry"]["residual_rating"] == "high"
        assert approve_body["risk_entry"]["framework"] == "iso_27001"
        assert approve_body["risk_entry"]["framework_reference"] == "ISO 27001 A.8.5"
        assert approve_body["risk_entry"]["status"] == "open"
        assert len(session.register_entries) == 1
        assert session.audit_logs[-1].action == "risk_finding.approved"

        # Double-approval is blocked with 409 Conflict.
        assert (
            client.post(
                f"/api/v1/risks/findings/{first_finding_id}/approve",
                json={"control_effectiveness": 1},
                headers={"Authorization": f"Bearer {analyst_token}"},
            ).status_code
            == 409
        )

        # Analyst rejects finding 2 -> rejected, does not enter register.
        reject = client.post(
            f"/api/v1/risks/findings/{second_finding_id}/reject",
            json={"review_notes": "Covered in separate Governance Charter."},
            headers={"Authorization": f"Bearer {analyst_token}"},
        )
        assert reject.status_code == 200
        assert reject.json()["review_status"] == "rejected"
        assert len(session.register_entries) == 1
        assert session.audit_logs[-1].action == "risk_finding.rejected"
    finally:
        app.dependency_overrides.clear()
        get_settings.cache_clear()
