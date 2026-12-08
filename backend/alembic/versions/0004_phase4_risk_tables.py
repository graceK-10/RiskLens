"""Create Phase 4 identified_risks and risk_register tables with RLS.

Revision ID: 0004_phase4_risk_tables
Revises: 0003_phase3_conversations
Create Date: 2026-12-08

"""
from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0004_phase4_risk_tables"
down_revision: str | Sequence[str] | None = "0003_phase3_conversations"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Create identified_risks and risk_register tables and enable RLS."""
    op.create_table(
        "identified_risks",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("org_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("document_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("created_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("category", sa.String(length=64), nullable=False),
        sa.Column("finding_type", sa.String(length=32), nullable=False),
        sa.Column("suggested_likelihood", sa.Integer(), nullable=False),
        sa.Column("suggested_impact", sa.Integer(), nullable=False),
        sa.Column("suggested_mitigation", sa.Text(), nullable=True),
        sa.Column("reasoning", sa.Text(), nullable=False),
        sa.Column(
            "citations",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'[]'::jsonb"),
            nullable=False,
        ),
        sa.Column("review_status", sa.String(length=24), nullable=False),
        sa.Column("review_notes", sa.Text(), nullable=True),
        sa.Column("reviewed_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "category IN ('access_control', 'data_protection', 'incident_response', "
            "'third_party_risk', 'business_continuity', 'governance_compliance', 'other')",
            name=op.f("ck_identified_risks_valid_identified_risk_category"),
        ),
        sa.CheckConstraint(
            "finding_type IN ('missing_requirement', 'unclear_documentation', 'inferred_risk')",
            name=op.f("ck_identified_risks_valid_finding_type"),
        ),
        sa.CheckConstraint(
            "suggested_likelihood BETWEEN 1 AND 5",
            name=op.f("ck_identified_risks_valid_suggested_likelihood"),
        ),
        sa.CheckConstraint(
            "suggested_impact BETWEEN 1 AND 5",
            name=op.f("ck_identified_risks_valid_suggested_impact"),
        ),
        sa.CheckConstraint(
            "review_status IN ('pending', 'approved', 'rejected')",
            name=op.f("ck_identified_risks_valid_review_status"),
        ),
        sa.ForeignKeyConstraint(
            ["created_by"],
            ["users.id"],
            name=op.f("fk_identified_risks_created_by_users"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["document_id"],
            ["documents.id"],
            name=op.f("fk_identified_risks_document_id_documents"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["org_id"],
            ["organisations.id"],
            name=op.f("fk_identified_risks_org_id_organisations"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["reviewed_by"],
            ["users.id"],
            name=op.f("fk_identified_risks_reviewed_by_users"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_identified_risks")),
    )
    op.create_index(
        op.f("ix_identified_risks_document_id"),
        "identified_risks",
        ["document_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_identified_risks_org_id"),
        "identified_risks",
        ["org_id"],
        unique=False,
    )
    op.create_index(
        "ix_identified_risks_org_status",
        "identified_risks",
        ["org_id", "review_status", "created_at"],
        unique=False,
    )

    op.create_table(
        "risk_register",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("org_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("source_finding_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("document_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("category", sa.String(length=64), nullable=False),
        sa.Column("likelihood", sa.Integer(), nullable=False),
        sa.Column("impact", sa.Integer(), nullable=False),
        sa.Column("inherent_score", sa.Integer(), nullable=False),
        sa.Column("inherent_rating", sa.String(length=16), nullable=False),
        sa.Column("existing_controls", sa.Text(), nullable=True),
        sa.Column("control_effectiveness", sa.Integer(), nullable=False),
        sa.Column("residual_score", sa.Integer(), nullable=False),
        sa.Column("residual_rating", sa.String(length=16), nullable=False),
        sa.Column("recommended_mitigation", sa.Text(), nullable=True),
        sa.Column(
            "citations",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'[]'::jsonb"),
            nullable=False,
        ),
        sa.Column("status", sa.String(length=24), nullable=False),
        sa.Column("owner_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("approved_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "category IN ('access_control', 'data_protection', 'incident_response', "
            "'third_party_risk', 'business_continuity', 'governance_compliance', 'other')",
            name=op.f("ck_risk_register_valid_register_risk_category"),
        ),
        sa.CheckConstraint(
            "likelihood BETWEEN 1 AND 5",
            name=op.f("ck_risk_register_valid_register_likelihood"),
        ),
        sa.CheckConstraint(
            "impact BETWEEN 1 AND 5",
            name=op.f("ck_risk_register_valid_register_impact"),
        ),
        sa.CheckConstraint(
            "inherent_score BETWEEN 1 AND 25",
            name=op.f("ck_risk_register_valid_inherent_score"),
        ),
        sa.CheckConstraint(
            "inherent_rating IN ('low', 'medium', 'high', 'critical')",
            name=op.f("ck_risk_register_valid_inherent_rating"),
        ),
        sa.CheckConstraint(
            "control_effectiveness BETWEEN 1 AND 5",
            name=op.f("ck_risk_register_valid_control_effectiveness"),
        ),
        sa.CheckConstraint(
            "residual_score BETWEEN 1 AND 25",
            name=op.f("ck_risk_register_valid_residual_score"),
        ),
        sa.CheckConstraint(
            "residual_rating IN ('low', 'medium', 'high', 'critical')",
            name=op.f("ck_risk_register_valid_residual_rating"),
        ),
        sa.CheckConstraint(
            "status IN ('open', 'in_progress', 'mitigated', 'accepted', 'closed')",
            name=op.f("ck_risk_register_valid_register_status"),
        ),
        sa.ForeignKeyConstraint(
            ["approved_by"],
            ["users.id"],
            name=op.f("fk_risk_register_approved_by_users"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["document_id"],
            ["documents.id"],
            name=op.f("fk_risk_register_document_id_documents"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["org_id"],
            ["organisations.id"],
            name=op.f("fk_risk_register_org_id_organisations"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["owner_id"],
            ["users.id"],
            name=op.f("fk_risk_register_owner_id_users"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["source_finding_id"],
            ["identified_risks.id"],
            name=op.f("fk_risk_register_source_finding_id_identified_risks"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_risk_register")),
        sa.UniqueConstraint("source_finding_id", name=op.f("uq_risk_register_source_finding_id")),
    )
    op.create_index(op.f("ix_risk_register_org_id"), "risk_register", ["org_id"], unique=False)
    op.create_index(
        "ix_risk_register_org_status",
        "risk_register",
        ["org_id", "status", "residual_score"],
        unique=False,
    )

    op.execute("ALTER TABLE identified_risks ENABLE ROW LEVEL SECURITY;")
    op.execute("ALTER TABLE risk_register ENABLE ROW LEVEL SECURITY;")


def downgrade() -> None:
    """Drop Phase 4 risk tables."""
    op.drop_index("ix_risk_register_org_status", table_name="risk_register")
    op.drop_index(op.f("ix_risk_register_org_id"), table_name="risk_register")
    op.drop_table("risk_register")

    op.drop_index("ix_identified_risks_org_status", table_name="identified_risks")
    op.drop_index(op.f("ix_identified_risks_org_id"), table_name="identified_risks")
    op.drop_index(op.f("ix_identified_risks_document_id"), table_name="identified_risks")
    op.drop_table("identified_risks")
