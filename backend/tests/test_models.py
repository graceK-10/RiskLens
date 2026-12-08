from app.db.base import Base
from app.models import (  # noqa: F401
    AuditLog,
    Conversation,
    ConversationMessage,
    Document,
    DocumentChunk,
    DocumentEmbedding,
    IdentifiedRisk,
    Organisation,
    RiskMitigationAction,
    RiskRegisterEntry,
    User,
)


def test_core_tables_registered_in_metadata() -> None:
    expected_tables = {
        "organisations",
        "users",
        "audit_logs",
        "documents",
        "document_chunks",
        "document_embeddings",
        "conversations",
        "conversation_messages",
        "identified_risks",
        "risk_register",
        "risk_mitigation_actions",
    }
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


def test_document_tables_have_expected_fks() -> None:
    docs_fks = {fk.column.table.name for fk in Base.metadata.tables["documents"].foreign_keys}
    assert {"organisations", "users"}.issubset(docs_fks)

    chunks_fks = {
        fk.column.table.name for fk in Base.metadata.tables["document_chunks"].foreign_keys
    }
    assert {"organisations", "documents"}.issubset(chunks_fks)

    emb_fks = {
        fk.column.table.name for fk in Base.metadata.tables["document_embeddings"].foreign_keys
    }
    assert {"organisations", "document_chunks"}.issubset(emb_fks)

    conv_fks = {
        fk.column.table.name for fk in Base.metadata.tables["conversations"].foreign_keys
    }
    assert {"organisations", "users"}.issubset(conv_fks)

    msg_fks = {
        fk.column.table.name for fk in Base.metadata.tables["conversation_messages"].foreign_keys
    }
    assert {"organisations", "conversations"}.issubset(msg_fks)

    identified_fks = {
        fk.column.table.name for fk in Base.metadata.tables["identified_risks"].foreign_keys
    }
    assert {"organisations", "documents", "users"}.issubset(identified_fks)

    register_fks = {
        fk.column.table.name for fk in Base.metadata.tables["risk_register"].foreign_keys
    }
    assert {"organisations", "identified_risks", "documents", "users"}.issubset(register_fks)

    action_fks = {
        fk.column.table.name for fk in Base.metadata.tables["risk_mitigation_actions"].foreign_keys
    }
    assert {"organisations", "risk_register", "users"}.issubset(action_fks)
