import csv
import io
import json
import time
import uuid
from collections.abc import AsyncGenerator
from datetime import UTC, datetime
from types import SimpleNamespace

import jwt
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.db.session import get_db
from app.main import app
from app.models.audit_log import AuditLog
from app.models.organisation import Organisation
from app.models.risk import RiskMitigationAction, RiskRegisterEntry
from app.models.user import User
from app.services.reporting import (
    ReportGeneratorService,
    export_risk_register_csv,
    get_report_generator_service,
)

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


class _FakeResult:
    def __init__(self, rows: list[object]) -> None:
        self._rows = rows

    def scalar_one_or_none(self) -> object:
        return self._rows[0] if self._rows else None

    def scalar_one(self) -> object:
        return self._rows[0]

    def scalars(self) -> "_FakeResult":
        return self

    def all(self) -> list[object]:
        return self._rows


class _InMemoryReportSession:
    def __init__(self) -> None:
        self.organisations: dict[uuid.UUID, Organisation] = {}
        self.users: dict[uuid.UUID, User] = {}
        self.risks: list[RiskRegisterEntry] = []
        self.actions: list[RiskMitigationAction] = []
        self.audit_logs: list[AuditLog] = []

    def add(self, obj: object) -> None:
        if isinstance(obj, AuditLog):
            if obj.id is None:
                obj.id = uuid.uuid4()
            self.audit_logs.append(obj)

    async def commit(self) -> None:
        return None

    async def execute(self, statement: object) -> _FakeResult:
        sql = str(statement)
        params = statement.compile().params  # type: ignore[attr-defined]
        if "FROM users" in sql:
            user = self.users.get(next(iter(params.values())))
            return _FakeResult([user] if user else [])
        if "FROM organisations" in sql:
            org = self.organisations.get(next(iter(params.values())))
            return _FakeResult([org] if org else [])
        if "FROM risk_register" in sql:
            org_id = params.get("org_id_1")
            rows = [r for r in self.risks if r.org_id == org_id]
            if "status !=" in sql:
                rows = [r for r in rows if r.status != "closed"]
            return _FakeResult(rows)  # type: ignore[arg-type]
        if "FROM risk_mitigation_actions" in sql:
            org_id = params.get("org_id_1")
            return _FakeResult([a for a in self.actions if a.org_id == org_id])  # type: ignore[arg-type]
        raise NotImplementedError(f"Unexpected query: {sql}")


def test_get_report_service_raises_503_without_api_key(monkeypatch) -> None:
    monkeypatch.setenv("GEMINI_API_KEY", "")
    get_settings.cache_clear()
    with pytest.raises(HTTPException) as exc_info:
        get_report_generator_service()
    assert exc_info.value.status_code == 503
    get_settings.cache_clear()


async def test_empty_register_returns_deterministic_report_without_calling_llm() -> None:
    service = ReportGeneratorService(api_key="test-key")

    class _FailModels:
        def generate_content(self, **_kwargs: object) -> object:
            raise AssertionError("LLM should not be called for empty register")

    service._client = SimpleNamespace(models=_FailModels())  # type: ignore[assignment]
    report = await service.generate_risk_summary(
        organisation_name="Acme Corp",
        risks=[],
        actions=[],
    )
    assert report.total_risks_included == 0
    assert "No approved risks" in report.executive_summary
    assert "Acme Corp" in report.markdown_report


def test_csv_export_neutralizes_formula_injection() -> None:
    org_id = uuid.uuid4()
    risk = RiskRegisterEntry(
        id=uuid.uuid4(),
        org_id=org_id,
        title="=CMD('calc')",
        description="Formula injection test.",
        category="access_control",
        framework="soc_2",
        framework_reference="=SOC2_REF",
        likelihood=4,
        impact=4,
        inherent_score=16,
        inherent_rating="high",
        existing_controls="+SUM(A1:A2)",
        control_effectiveness=2,
        residual_score=14,
        residual_rating="high",
        recommended_mitigation="@malicious",
        citations=[],
        status="open",
        created_at=datetime.now(UTC),
    )
    csv_text = export_risk_register_csv([risk])
    rows = list(csv.reader(io.StringIO(csv_text)))
    assert rows[1][1] == "'=CMD('calc')"
    assert rows[1][3] == "soc_2"
    assert rows[1][4] == "'=SOC2_REF"
    assert rows[1][13] == "'+SUM(A1:A2)"
    assert rows[1][14] == "'@malicious"


def test_reports_endpoints_auth_markdown_and_org_isolation(monkeypatch) -> None:
    monkeypatch.setenv("SUPABASE_JWT_SECRET", TEST_JWT_SECRET)
    get_settings.cache_clear()

    session = _InMemoryReportSession()
    org_a = Organisation(id=uuid.uuid4(), name="Org Alpha")
    org_b = Organisation(id=uuid.uuid4(), name="Org Beta")
    session.organisations = {org_a.id: org_a, org_b.id: org_b}

    user_a = User(id=uuid.uuid4(), org_id=org_a.id, email="viewer@alpha.test", role="viewer")
    user_b = User(id=uuid.uuid4(), org_id=org_b.id, email="admin@beta.test", role="admin")
    session.users = {user_a.id: user_a, user_b.id: user_b}

    risk_a = RiskRegisterEntry(
        id=uuid.uuid4(),
        org_id=org_a.id,
        title="Weak MFA enforcement",
        description="Legacy VPN permits single-factor fallback.",
        category="access_control",
        framework="iso_27001",
        framework_reference="ISO 27001 A.8.5",
        likelihood=4,
        impact=5,
        inherent_score=20,
        inherent_rating="critical",
        existing_controls="Password complexity enforced",
        control_effectiveness=2,
        residual_score=17,
        residual_rating="critical",
        recommended_mitigation="Require phishing-resistant MFA on VPN.",
        citations=[
            {"filename": "Password_Policy.pdf", "page_number": 1, "section_heading": "MFA"}
        ],
        status="open",
        created_at=datetime.now(UTC),
    )
    session.risks.append(risk_a)

    fake_service = ReportGeneratorService(api_key="test-key")

    class _FakeModels:
        def generate_content(self, **_kwargs: object) -> object:
            return SimpleNamespace(
                text=json.dumps(
                    {
                        "executive_summary": "One critical access control risk requires action.",
                        "key_findings": ["Weak MFA enforcement (Residual 17 CRITICAL)."],
                        "priority_recommendations": ["Mandate MFA across VPN endpoints."],
                        "outstanding_actions_summary": "0 open mitigation actions.",
                    }
                )
            )

    fake_service._client = SimpleNamespace(models=_FakeModels())  # type: ignore[assignment]

    async def override_get_db() -> AsyncGenerator[_InMemoryReportSession, None]:
        yield session

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_report_generator_service] = lambda: fake_service

    try:
        client = TestClient(app)
        assert client.post("/api/v1/reports/risk-summary", json={}).status_code == 401
        assert client.get("/api/v1/reports/risk-register.csv").status_code == 401

        token_a = _make_token(sub=user_a.id, email=user_a.email)
        token_b = _make_token(sub=user_b.id, email=user_b.email)

        report_resp = client.post(
            "/api/v1/reports/risk-summary",
            json={"include_closed": False},
            headers={"Authorization": f"Bearer {token_a}"},
        )
        assert report_resp.status_code == 200
        body = report_resp.json()
        assert body["total_risks_included"] == 1
        assert body["references"][0]["filename"] == "Password_Policy.pdf"
        assert "Weak MFA enforcement" in body["markdown_report"]
        assert "iso_27001 (ISO 27001 A.8.5)" in body["markdown_report"]
        assert "17 (CRITICAL)" in body["markdown_report"]

        csv_a = client.get(
            "/api/v1/reports/risk-register.csv",
            headers={"Authorization": f"Bearer {token_a}"},
        )
        assert csv_a.status_code == 200
        assert "Weak MFA enforcement" in csv_a.text

        # Org B sees 0 rows in CSV.
        csv_b = client.get(
            "/api/v1/reports/risk-register.csv",
            headers={"Authorization": f"Bearer {token_b}"},
        )
        assert csv_b.status_code == 200
        assert "Weak MFA enforcement" not in csv_b.text
        assert session.audit_logs[0].action == "report.generated"
        assert session.audit_logs[1].action == "report.exported_csv"
    finally:
        app.dependency_overrides.clear()
        get_settings.cache_clear()
