import time
import uuid
from collections.abc import AsyncGenerator
from typing import Annotated

import jwt
from fastapi import Depends
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.core.security import require_roles
from app.db.session import get_db
from app.main import app
from app.models.audit_log import AuditLog
from app.models.organisation import Organisation
from app.models.user import User

TEST_JWT_SECRET = "test-secret-key-with-at-least-32-bytes-length"


def _make_token(
    *,
    sub: str,
    email: str = "analyst@acme.test",
    secret: str = TEST_JWT_SECRET,
    exp_offset_seconds: int = 3600,
) -> str:
    now = int(time.time())
    payload = {
        "sub": sub,
        "email": email,
        "aud": "authenticated",
        "role": "authenticated",
        "iat": now,
        "exp": now + exp_offset_seconds,
    }
    return jwt.encode(payload, secret, algorithm="HS256")


class _FakeResult:
    def __init__(self, value: object) -> None:
        self._value = value

    def scalar_one_or_none(self) -> object:
        return self._value

    def scalar_one(self) -> object:
        if self._value is None:
            raise AssertionError("Expected scalar_one() result, got None")
        return self._value


class _InMemorySession:
    """Minimal async session stub storing Organisation, User, and AuditLog records."""

    def __init__(self) -> None:
        self.organisations: dict[uuid.UUID, Organisation] = {}
        self.users: dict[uuid.UUID, User] = {}
        self.audit_logs: list[AuditLog] = []
        self.pending: list[object] = []

    def add(self, obj: object) -> None:
        self.pending.append(obj)

    async def flush(self) -> None:
        for obj in self.pending:
            if isinstance(obj, Organisation):
                if obj.id is None:
                    obj.id = uuid.uuid4()
                self.organisations[obj.id] = obj
            elif isinstance(obj, User):
                self.users[obj.id] = obj
            elif isinstance(obj, AuditLog):
                if obj.id is None:
                    obj.id = uuid.uuid4()
                self.audit_logs.append(obj)
        self.pending.clear()

    async def commit(self) -> None:
        await self.flush()

    async def execute(self, statement: object) -> _FakeResult:
        sql = str(statement)
        params = statement.compile().params  # type: ignore[attr-defined]
        if "FROM users" in sql:
            target_id = next(iter(params.values()))
            return _FakeResult(self.users.get(target_id))
        if "FROM organisations" in sql:
            target_id = next(iter(params.values()))
            return _FakeResult(self.organisations.get(target_id))
        raise NotImplementedError(f"Unexpected query in stub: {sql}")

    async def scalar(self, statement: object) -> int:
        sql = str(statement)
        params = statement.compile().params  # type: ignore[attr-defined]
        org_id = next(iter(params.values()))
        if "FROM users" in sql:
            return sum(1 for u in self.users.values() if u.org_id == org_id)
        if "FROM audit_logs" in sql:
            return sum(1 for log in self.audit_logs if log.org_id == org_id)
        if "FROM documents" in sql:
            return 0
        if "FROM risk_register" in sql:
            return 0
        raise NotImplementedError(f"Unexpected scalar query in stub: {sql}")


def _setup_auth_env(monkeypatch, session: _InMemorySession) -> None:
    monkeypatch.setenv("SUPABASE_JWT_SECRET", TEST_JWT_SECRET)
    get_settings.cache_clear()

    async def override_get_db() -> AsyncGenerator[_InMemorySession, None]:
        yield session

    app.dependency_overrides[get_db] = override_get_db


def test_missing_auth_header_returns_401(monkeypatch) -> None:
    session = _InMemorySession()
    _setup_auth_env(monkeypatch, session)
    try:
        client = TestClient(app)
        response = client.get("/api/v1/auth/me")
        assert response.status_code == 401
    finally:
        app.dependency_overrides.clear()
        get_settings.cache_clear()


def test_invalid_signature_jwt_returns_401(monkeypatch) -> None:
    session = _InMemorySession()
    _setup_auth_env(monkeypatch, session)
    try:
        bad_token = _make_token(sub=str(uuid.uuid4()), secret="wrong-secret-key-for-testing-only-32b")
        client = TestClient(app)
        response = client.get(
            "/api/v1/auth/me",
            headers={"Authorization": f"Bearer {bad_token}"},
        )
        assert response.status_code == 401
    finally:
        app.dependency_overrides.clear()
        get_settings.cache_clear()


def test_expired_jwt_returns_401(monkeypatch) -> None:
    session = _InMemorySession()
    _setup_auth_env(monkeypatch, session)
    try:
        expired_token = _make_token(sub=str(uuid.uuid4()), exp_offset_seconds=-60)
        client = TestClient(app)
        response = client.get(
            "/api/v1/auth/me",
            headers={"Authorization": f"Bearer {expired_token}"},
        )
        assert response.status_code == 401
        assert "expired" in response.json()["detail"].lower()
    finally:
        app.dependency_overrides.clear()
        get_settings.cache_clear()


def test_non_onboarded_user_gets_403_on_me(monkeypatch) -> None:
    session = _InMemorySession()
    _setup_auth_env(monkeypatch, session)
    try:
        token = _make_token(sub=str(uuid.uuid4()))
        client = TestClient(app)
        response = client.get(
            "/api/v1/auth/me",
            headers={"Authorization": f"Bearer {token}"},
        )
        assert response.status_code == 403
        assert response.json()["detail"] == "User onboarding required."
    finally:
        app.dependency_overrides.clear()
        get_settings.cache_clear()


def test_onboard_creates_org_admin_and_audit_log(monkeypatch) -> None:
    session = _InMemorySession()
    _setup_auth_env(monkeypatch, session)
    user_id = uuid.uuid4()
    try:
        token = _make_token(sub=str(user_id), email="grace@acme.test")
        client = TestClient(app)

        onboard_resp = client.post(
            "/api/v1/auth/onboard",
            json={
                "organisation_name": "Acme FinTech",
                "industry": "Financial Services",
                "full_name": "Grace Kipa",
            },
            headers={"Authorization": f"Bearer {token}"},
        )
        assert onboard_resp.status_code == 201
        data = onboard_resp.json()
        assert data["role"] == "admin"
        assert data["organisation_name"] == "Acme FinTech"
        assert data["email"] == "grace@acme.test"
        assert len(session.audit_logs) == 1
        assert session.audit_logs[0].action == "organisation.onboarded"

        me_resp = client.get(
            "/api/v1/auth/me",
            headers={"Authorization": f"Bearer {token}"},
        )
        assert me_resp.status_code == 200
        assert me_resp.json()["org_id"] == data["org_id"]
    finally:
        app.dependency_overrides.clear()
        get_settings.cache_clear()


def test_org_summary_is_scoped_to_current_org(monkeypatch) -> None:
    session = _InMemorySession()
    org_a = Organisation(id=uuid.uuid4(), name="Org Alpha")
    org_b = Organisation(id=uuid.uuid4(), name="Org Beta")
    session.organisations[org_a.id] = org_a
    session.organisations[org_b.id] = org_b

    user_a = User(id=uuid.uuid4(), org_id=org_a.id, email="a@alpha.test", role="admin")
    user_b1 = User(id=uuid.uuid4(), org_id=org_b.id, email="b1@beta.test", role="admin")
    user_b2 = User(id=uuid.uuid4(), org_id=org_b.id, email="b2@beta.test", role="analyst")
    session.users[user_a.id] = user_a
    session.users[user_b1.id] = user_b1
    session.users[user_b2.id] = user_b2
    session.audit_logs.append(
        AuditLog(
            id=uuid.uuid4(),
            org_id=org_b.id,
            actor_id=user_b1.id,
            action="other.org.event",
            resource_type="organisation",
        )
    )

    _setup_auth_env(monkeypatch, session)
    try:
        token_a = _make_token(sub=str(user_a.id), email=user_a.email)
        client = TestClient(app)
        resp = client.get(
            "/api/v1/auth/org/summary",
            headers={"Authorization": f"Bearer {token_a}"},
        )
        assert resp.status_code == 200
        summary = resp.json()
        assert summary["organisation_name"] == "Org Alpha"
        assert summary["member_count"] == 1
        assert summary["audit_event_count"] == 0
    finally:
        app.dependency_overrides.clear()
        get_settings.cache_clear()


def test_rbac_guard_blocks_viewer_and_allows_admin(monkeypatch) -> None:
    session = _InMemorySession()
    org = Organisation(id=uuid.uuid4(), name="RBAC Org")
    session.organisations[org.id] = org
    viewer = User(id=uuid.uuid4(), org_id=org.id, email="viewer@rbac.test", role="viewer")
    admin = User(id=uuid.uuid4(), org_id=org.id, email="admin@rbac.test", role="admin")
    session.users[viewer.id] = viewer
    session.users[admin.id] = admin

    @app.get("/api/v1/_test/admin-only")
    async def _admin_only(
        user: Annotated[User, Depends(require_roles("admin"))],
    ) -> dict[str, str]:
        return {"ok": user.role}

    _setup_auth_env(monkeypatch, session)
    try:
        client = TestClient(app)
        viewer_token = _make_token(sub=str(viewer.id), email=viewer.email)
        admin_token = _make_token(sub=str(admin.id), email=admin.email)

        viewer_resp = client.get(
            "/api/v1/_test/admin-only",
            headers={"Authorization": f"Bearer {viewer_token}"},
        )
        assert viewer_resp.status_code == 403

        admin_resp = client.get(
            "/api/v1/_test/admin-only",
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert admin_resp.status_code == 200
        assert admin_resp.json() == {"ok": "admin"}
    finally:
        app.dependency_overrides.clear()
        get_settings.cache_clear()
        app.router.routes = [
            r for r in app.router.routes if getattr(r, "path", None) != "/api/v1/_test/admin-only"
        ]
