import time
import uuid
from collections.abc import AsyncGenerator
from datetime import UTC, datetime, timedelta

import jwt
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.db.session import get_db
from app.main import app
from app.models.audit_log import AuditLog
from app.models.organisation import Organisation
from app.models.risk import IdentifiedRisk, RiskMitigationAction, RiskRegisterEntry
from app.models.user import User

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
        if not self._rows:
            raise AssertionError("Expected scalar_one() row")
        return self._rows[0]

    def scalars(self) -> "_FakeResult":
        return self

    def all(self) -> list[object]:
        return self._rows


class _InMemoryPhase5Session:
    def __init__(self) -> None:
        self.organisations: dict[uuid.UUID, Organisation] = {}
        self.users: dict[uuid.UUID, User] = {}
        self.findings: dict[uuid.UUID, IdentifiedRisk] = {}
        self.register_entries: dict[uuid.UUID, RiskRegisterEntry] = {}
        self.actions: dict[uuid.UUID, RiskMitigationAction] = {}
        self.audit_logs: list[AuditLog] = []
        self.pending: list[object] = []

    def add(self, obj: object) -> None:
        self.pending.append(obj)

    async def flush(self) -> None:
        now = datetime.now(UTC)
        for obj in self.pending:
            if isinstance(obj, RiskRegisterEntry):
                if obj.id is None:
                    obj.id = uuid.uuid4()
                if obj.created_at is None:
                    obj.created_at = now
                if obj.updated_at is None:
                    obj.updated_at = now
                self.register_entries[obj.id] = obj
            elif isinstance(obj, RiskMitigationAction):
                if obj.id is None:
                    obj.id = uuid.uuid4()
                if obj.created_at is None:
                    obj.created_at = now
                self.actions[obj.id] = obj
            elif isinstance(obj, AuditLog):
                if obj.id is None:
                    obj.id = uuid.uuid4()
                if obj.created_at is None:
                    obj.created_at = now
                self.audit_logs.append(obj)
        self.pending.clear()

    async def commit(self) -> None:
        await self.flush()

    async def refresh(self, _obj: object) -> None:
        return None

    async def delete(self, obj: object) -> None:
        if isinstance(obj, RiskMitigationAction):
            self.actions.pop(obj.id, None)

    async def scalar(self, statement: object) -> int:
        sql = str(statement)
        params = statement.compile().params  # type: ignore[attr-defined]
        org_id = params.get("org_id_1")
        if "FROM identified_risks" in sql:
            return sum(
                1
                for f in self.findings.values()
                if f.org_id == org_id and f.review_status == "pending"
            )
        if "FROM documents" in sql:
            return 2
        if "FROM users" in sql:
            return sum(1 for u in self.users.values() if u.org_id == org_id)
        if "FROM audit_logs" in sql:
            return sum(1 for log in self.audit_logs if log.org_id == org_id)
        raise NotImplementedError(f"Unexpected scalar query: {sql}")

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
            if "risk_register.id =" in sql:
                risk_id, org_id = list(params.values())
                entry = self.register_entries.get(risk_id)
                if entry and entry.org_id == org_id:
                    return _FakeResult([entry])
                return _FakeResult([])
            org_id = params.get("org_id_1")
            status_filter = params.get("status_1")
            cat_filter = params.get("category_1")
            rating_filter = params.get("residual_rating_1")
            framework_filter = params.get("framework_1")
            rows = [
                e
                for e in self.register_entries.values()
                if e.org_id == org_id
                and (status_filter is None or e.status == status_filter)
                and (cat_filter is None or e.category == cat_filter)
                and (rating_filter is None or e.residual_rating == rating_filter)
                and (framework_filter is None or e.framework == framework_filter)
            ]
            rows.sort(key=lambda e: (e.residual_score, e.created_at), reverse=True)
            return _FakeResult(rows)  # type: ignore[arg-type]

        if "FROM risk_mitigation_actions" in sql:
            if "risk_mitigation_actions.id =" in sql:
                action_id, risk_id, org_id = list(params.values())
                action = self.actions.get(action_id)
                if action and action.risk_id == risk_id and action.org_id == org_id:
                    return _FakeResult([action])
                return _FakeResult([])
            if "risk_mitigation_actions.risk_id =" in sql:
                risk_id, org_id = list(params.values())
                matching = [
                    a for a in self.actions.values() if a.risk_id == risk_id and a.org_id == org_id
                ]
                matching.sort(key=lambda a: a.created_at)
                return _FakeResult(matching)  # type: ignore[arg-type]
            org_id = params.get("org_id_1")
            matching = [a for a in self.actions.values() if a.org_id == org_id]
            return _FakeResult(matching)  # type: ignore[arg-type]

        if "FROM audit_logs" in sql:
            org_id = params.get("org_id_1")
            action_filter = params.get("action_1")
            resource_filter = params.get("resource_type_1")
            logs = [
                log
                for log in self.audit_logs
                if log.org_id == org_id
                and (action_filter is None or log.action == action_filter)
                and (resource_filter is None or log.resource_type == resource_filter)
            ]
            logs.sort(key=lambda entry: entry.created_at, reverse=True)
            paired = [
                (log, self.users[log.actor_id].email if log.actor_id in self.users else None)
                for log in logs
            ]
            return _FakeResult(paired)  # type: ignore[arg-type]

        raise NotImplementedError(f"Unexpected query in stub: {sql}")


def _setup_env(monkeypatch, session: _InMemoryPhase5Session) -> tuple[User, User, User]:
    monkeypatch.setenv("SUPABASE_JWT_SECRET", TEST_JWT_SECRET)
    get_settings.cache_clear()

    org_a = Organisation(id=uuid.uuid4(), name="Org Alpha")
    org_b = Organisation(id=uuid.uuid4(), name="Org Beta")
    session.organisations = {org_a.id: org_a, org_b.id: org_b}

    analyst_a = User(id=uuid.uuid4(), org_id=org_a.id, email="analyst@alpha.test", role="analyst")
    viewer_a = User(id=uuid.uuid4(), org_id=org_a.id, email="viewer@alpha.test", role="viewer")
    admin_b = User(id=uuid.uuid4(), org_id=org_b.id, email="admin@beta.test", role="admin")
    session.users = {
        analyst_a.id: analyst_a,
        viewer_a.id: viewer_a,
        admin_b.id: admin_b,
    }

    async def override_get_db() -> AsyncGenerator[_InMemoryPhase5Session, None]:
        yield session

    app.dependency_overrides[get_db] = override_get_db
    return analyst_a, viewer_a, admin_b


def test_register_crud_mitigation_analytics_and_audit(monkeypatch) -> None:
    session = _InMemoryPhase5Session()
    analyst_a, viewer_a, admin_b = _setup_env(monkeypatch, session)
    try:
        analyst_token = _make_token(sub=analyst_a.id, email=analyst_a.email)
        viewer_token = _make_token(sub=viewer_a.id, email=viewer_a.email)
        admin_b_token = _make_token(sub=admin_b.id, email=admin_b.email)
        client = TestClient(app)

        # Viewer cannot manually create a risk.
        assert (
            client.post(
                "/api/v1/risks/register",
                json={
                    "title": "Unencrypted backup",
                    "description": "Backups are stored without AES-256 encryption.",
                    "category": "data_protection",
                    "likelihood": 4,
                    "impact": 5,
                },
                headers={"Authorization": f"Bearer {viewer_token}"},
            ).status_code
            == 403
        )

        # Analyst creates a risk -> deterministic inherent=20 (critical), residual=17 (critical).
        created = client.post(
            "/api/v1/risks/register",
            json={
                "title": "Unencrypted backup storage",
                "description": "Nightly database backups lack customer-managed KMS encryption.",
                "category": "data_protection",
                "framework": "nist_csf",
                "framework_reference": "NIST CSF PR.DS-01",
                "likelihood": 4,
                "impact": 5,
                "existing_controls": "Restricted IAM access",
                "control_effectiveness": 2,
                "recommended_mitigation": "Enable KMS encryption on backup bucket.",
            },
            headers={"Authorization": f"Bearer {analyst_token}"},
        )
        assert created.status_code == 201
        risk = created.json()
        risk_id = risk["id"]
        assert risk["framework"] == "nist_csf"
        assert risk["framework_reference"] == "NIST CSF PR.DS-01"
        assert risk["inherent_score"] == 20
        assert risk["inherent_rating"] == "critical"
        assert risk["residual_score"] == 17
        assert risk["residual_rating"] == "critical"

        # Framework filter returns matching entries.
        nist_list = client.get(
            "/api/v1/risks/register?framework=nist_csf",
            headers={"Authorization": f"Bearer {viewer_token}"},
        )
        assert nist_list.status_code == 200
        assert nist_list.json()["total"] == 1
        soc_list = client.get(
            "/api/v1/risks/register?framework=soc_2",
            headers={"Authorization": f"Bearer {viewer_token}"},
        )
        assert soc_list.status_code == 200
        assert soc_list.json()["total"] == 0

        # Update control_effectiveness=5 -> residual recalculates to 20*0.40 = 8 (medium).
        updated = client.patch(
            f"/api/v1/risks/register/{risk_id}",
            json={"control_effectiveness": 5, "status": "in_progress"},
            headers={"Authorization": f"Bearer {analyst_token}"},
        )
        assert updated.status_code == 200
        assert updated.json()["residual_score"] == 8
        assert updated.json()["residual_rating"] == "medium"
        assert updated.json()["status"] == "in_progress"

        # Org B admin cannot access or update Org A's risk.
        assert (
            client.patch(
                f"/api/v1/risks/register/{risk_id}",
                json={"status": "closed"},
                headers={"Authorization": f"Bearer {admin_b_token}"},
            ).status_code
            == 404
        )
        assert (
            client.get(
                f"/api/v1/risks/register/{risk_id}/actions",
                headers={"Authorization": f"Bearer {admin_b_token}"},
            ).status_code
            == 404
        )

        # Add an overdue action and a completed action.
        yesterday = (datetime.now(UTC).date() - timedelta(days=1)).isoformat()
        action_1 = client.post(
            f"/api/v1/risks/register/{risk_id}/actions",
            json={"title": "Enable bucket KMS encryption", "due_date": yesterday},
            headers={"Authorization": f"Bearer {analyst_token}"},
        )
        assert action_1.status_code == 201
        action_1_id = action_1.json()["id"]

        action_2 = client.post(
            f"/api/v1/risks/register/{risk_id}/actions",
            json={"title": "Verify backup restore test"},
            headers={"Authorization": f"Bearer {analyst_token}"},
        )
        assert action_2.status_code == 201
        action_2_id = action_2.json()["id"]

        # Mark action 2 done -> sets completed_at.
        done_resp = client.patch(
            f"/api/v1/risks/register/{risk_id}/actions/{action_2_id}",
            json={"status": "done"},
            headers={"Authorization": f"Bearer {analyst_token}"},
        )
        assert done_resp.status_code == 200
        assert done_resp.json()["completed_at"] is not None

        # Dashboard analytics reflects medium risk, 1 open action, 1 overdue action.
        analytics_resp = client.get(
            "/api/v1/analytics/dashboard",
            headers={"Authorization": f"Bearer {viewer_token}"},
        )
        assert analytics_resp.status_code == 200
        analytics = analytics_resp.json()
        assert analytics["total_risks"] == 1
        assert analytics["open_risks"] == 1
        assert analytics["open_mitigation_actions"] == 1
        assert analytics["overdue_mitigation_actions"] == 1
        assert analytics["severity_breakdown"]["medium"] == 1

        # Delete action 1.
        assert (
            client.delete(
                f"/api/v1/risks/register/{risk_id}/actions/{action_1_id}",
                headers={"Authorization": f"Bearer {analyst_token}"},
            ).status_code
            == 204
        )

        # Audit logs return org A events with actor email, and org B sees 0.
        audit_a = client.get(
            "/api/v1/audit",
            headers={"Authorization": f"Bearer {viewer_token}"},
        )
        assert audit_a.status_code == 200
        assert audit_a.json()["total"] == 6
        assert audit_a.json()["items"][0]["actor_email"] == analyst_a.email

        audit_b = client.get(
            "/api/v1/audit",
            headers={"Authorization": f"Bearer {admin_b_token}"},
        )
        assert audit_b.status_code == 200
        assert audit_b.json()["total"] == 0
    finally:
        app.dependency_overrides.clear()
        get_settings.cache_clear()
