"""Create Phase 5 risk_mitigation_actions table with RLS.

Revision ID: 0005_phase5_mitigation_actions
Revises: 0004_phase4_risk_tables
Create Date: 2026-12-08

"""
from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0005_phase5_mitigation_actions"
down_revision: str | Sequence[str] | None = "0004_phase4_risk_tables"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Create risk_mitigation_actions table and enable RLS."""
    op.create_table(
        "risk_mitigation_actions",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("org_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("risk_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("owner_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("due_date", sa.Date(), nullable=True),
        sa.Column("status", sa.String(length=24), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "status IN ('todo', 'in_progress', 'done')",
            name=op.f("ck_risk_mitigation_actions_valid_mitigation_status"),
        ),
        sa.ForeignKeyConstraint(
            ["org_id"],
            ["organisations.id"],
            name=op.f("fk_risk_mitigation_actions_org_id_organisations"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["owner_id"],
            ["users.id"],
            name=op.f("fk_risk_mitigation_actions_owner_id_users"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["risk_id"],
            ["risk_register.id"],
            name=op.f("fk_risk_mitigation_actions_risk_id_risk_register"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_risk_mitigation_actions")),
    )
    op.create_index(
        op.f("ix_risk_mitigation_actions_org_id"),
        "risk_mitigation_actions",
        ["org_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_risk_mitigation_actions_risk_id"),
        "risk_mitigation_actions",
        ["risk_id"],
        unique=False,
    )
    op.create_index(
        "ix_risk_mitigation_actions_org_status",
        "risk_mitigation_actions",
        ["org_id", "status", "due_date"],
        unique=False,
    )

    op.execute("ALTER TABLE risk_mitigation_actions ENABLE ROW LEVEL SECURITY;")


def downgrade() -> None:
    """Drop risk_mitigation_actions table."""
    op.drop_index("ix_risk_mitigation_actions_org_status", table_name="risk_mitigation_actions")
    op.drop_index(op.f("ix_risk_mitigation_actions_risk_id"), table_name="risk_mitigation_actions")
    op.drop_index(op.f("ix_risk_mitigation_actions_org_id"), table_name="risk_mitigation_actions")
    op.drop_table("risk_mitigation_actions")
