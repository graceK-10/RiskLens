"""Add compliance framework mapping columns to risk tables.

Revision ID: 0006_compliance_framework_mapping
Revises: 0005_phase5_mitigation_actions
Create Date: 2026-12-08

"""
from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0006_compliance_framework_mapping"
down_revision: str | Sequence[str] | None = "0005_phase5_mitigation_actions"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Add framework and framework_reference columns to identified_risks and risk_register."""
    op.add_column(
        "identified_risks",
        sa.Column(
            "framework",
            sa.String(length=32),
            nullable=False,
            server_default="general_grc",
        ),
    )
    op.add_column(
        "identified_risks",
        sa.Column("framework_reference", sa.String(length=128), nullable=True),
    )
    op.create_check_constraint(
        op.f("ck_identified_risks_valid_identified_risk_framework"),
        "identified_risks",
        "framework IN ('general_grc', 'iso_27001', 'nist_csf', 'soc_2')",
    )

    op.add_column(
        "risk_register",
        sa.Column(
            "framework",
            sa.String(length=32),
            nullable=False,
            server_default="general_grc",
        ),
    )
    op.add_column(
        "risk_register",
        sa.Column("framework_reference", sa.String(length=128), nullable=True),
    )
    op.create_check_constraint(
        op.f("ck_risk_register_valid_register_risk_framework"),
        "risk_register",
        "framework IN ('general_grc', 'iso_27001', 'nist_csf', 'soc_2')",
    )


def downgrade() -> None:
    """Remove framework and framework_reference columns from risk tables."""
    op.drop_constraint(
        op.f("ck_risk_register_valid_register_risk_framework"),
        "risk_register",
        type_="check",
    )
    op.drop_column("risk_register", "framework_reference")
    op.drop_column("risk_register", "framework")

    op.drop_constraint(
        op.f("ck_identified_risks_valid_identified_risk_framework"),
        "identified_risks",
        type_="check",
    )
    op.drop_column("identified_risks", "framework_reference")
    op.drop_column("identified_risks", "framework")
