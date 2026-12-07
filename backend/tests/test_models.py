from app.db.base import Base
from app.models import AuditLog, Organisation, User  # noqa: F401


def test_core_tables_registered_in_metadata() -> None:
    expected_tables = {"organisations", "users", "audit_logs"}
    assert expected_tables.issubset(set(Base.metadata.tables.keys()))


def test_users_table_has_org_fk_and_role_constraint() -> None:
    users_table = Base.metadata.tables["users"]
    fk_targets = {fk.column.table.name for fk in users_table.foreign_keys}
    assert "organisations" in fk_targets
    check_names = {c.name for c in users_table.constraints if hasattr(c, "sqltext")}
    assert "ck_users_valid_user_role" in check_names


def test_audit_logs_table_has_org_and_actor_fks() -> None:
    audit_table = Base.metadata.tables["audit_logs"]
    fk_targets = {fk.column.table.name for fk in audit_table.foreign_keys}
    assert {"organisations", "users"}.issubset(fk_targets)
