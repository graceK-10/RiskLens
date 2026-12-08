import uuid
from datetime import date, datetime
from typing import TYPE_CHECKING, Any

from sqlalchemy import (
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base

if TYPE_CHECKING:
    from app.models.organisation import Organisation


class IdentifiedRisk(Base):
    """Staging table for AI-identified risk findings awaiting human review."""

    __tablename__ = "identified_risks"
    __table_args__ = (
        CheckConstraint(
            "category IN ('access_control', 'data_protection', 'incident_response', "
            "'third_party_risk', 'business_continuity', 'governance_compliance', 'other')",
            name="valid_identified_risk_category",
        ),
        CheckConstraint(
            "finding_type IN ('missing_requirement', 'unclear_documentation', 'inferred_risk')",
            name="valid_finding_type",
        ),
        CheckConstraint(
            "suggested_likelihood BETWEEN 1 AND 5",
            name="valid_suggested_likelihood",
        ),
        CheckConstraint(
            "suggested_impact BETWEEN 1 AND 5",
            name="valid_suggested_impact",
        ),
        CheckConstraint(
            "review_status IN ('pending', 'approved', 'rejected')",
            name="valid_review_status",
        ),
        CheckConstraint(
            "framework IN ('general_grc', 'iso_27001', 'nist_csf', 'soc_2')",
            name="valid_identified_risk_framework",
        ),
        Index("ix_identified_risks_org_status", "org_id", "review_status", "created_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    org_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("organisations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    document_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("documents.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    category: Mapped[str] = mapped_column(String(64), nullable=False)
    framework: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        default="general_grc",
        server_default="general_grc",
    )
    framework_reference: Mapped[str | None] = mapped_column(String(128), nullable=True)
    finding_type: Mapped[str] = mapped_column(String(32), nullable=False)
    suggested_likelihood: Mapped[int] = mapped_column(Integer, nullable=False)
    suggested_impact: Mapped[int] = mapped_column(Integer, nullable=False)
    suggested_mitigation: Mapped[str | None] = mapped_column(Text, nullable=True)
    reasoning: Mapped[str] = mapped_column(Text, nullable=False)
    citations: Mapped[list[dict[str, Any]]] = mapped_column(
        JSONB,
        nullable=False,
        server_default=text("'[]'::jsonb"),
    )
    review_status: Mapped[str] = mapped_column(String(24), nullable=False, default="pending")
    review_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    reviewed_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    organisation: Mapped["Organisation"] = relationship()


class RiskRegisterEntry(Base):
    """Official human-approved risk register record with deterministic scoring."""

    __tablename__ = "risk_register"
    __table_args__ = (
        CheckConstraint(
            "category IN ('access_control', 'data_protection', 'incident_response', "
            "'third_party_risk', 'business_continuity', 'governance_compliance', 'other')",
            name="valid_register_risk_category",
        ),
        CheckConstraint("likelihood BETWEEN 1 AND 5", name="valid_register_likelihood"),
        CheckConstraint("impact BETWEEN 1 AND 5", name="valid_register_impact"),
        CheckConstraint("inherent_score BETWEEN 1 AND 25", name="valid_inherent_score"),
        CheckConstraint(
            "inherent_rating IN ('low', 'medium', 'high', 'critical')",
            name="valid_inherent_rating",
        ),
        CheckConstraint(
            "control_effectiveness BETWEEN 1 AND 5",
            name="valid_control_effectiveness",
        ),
        CheckConstraint("residual_score BETWEEN 1 AND 25", name="valid_residual_score"),
        CheckConstraint(
            "residual_rating IN ('low', 'medium', 'high', 'critical')",
            name="valid_residual_rating",
        ),
        CheckConstraint(
            "status IN ('open', 'in_progress', 'mitigated', 'accepted', 'closed')",
            name="valid_register_status",
        ),
        CheckConstraint(
            "framework IN ('general_grc', 'iso_27001', 'nist_csf', 'soc_2')",
            name="valid_register_risk_framework",
        ),
        Index("ix_risk_register_org_status", "org_id", "status", "residual_score"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    org_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("organisations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    source_finding_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("identified_risks.id", ondelete="SET NULL"),
        nullable=True,
        unique=True,
    )
    document_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("documents.id", ondelete="SET NULL"),
        nullable=True,
    )
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    category: Mapped[str] = mapped_column(String(64), nullable=False)
    framework: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        default="general_grc",
        server_default="general_grc",
    )
    framework_reference: Mapped[str | None] = mapped_column(String(128), nullable=True)
    likelihood: Mapped[int] = mapped_column(Integer, nullable=False)
    impact: Mapped[int] = mapped_column(Integer, nullable=False)
    inherent_score: Mapped[int] = mapped_column(Integer, nullable=False)
    inherent_rating: Mapped[str] = mapped_column(String(16), nullable=False)
    existing_controls: Mapped[str | None] = mapped_column(Text, nullable=True)
    control_effectiveness: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    residual_score: Mapped[int] = mapped_column(Integer, nullable=False)
    residual_rating: Mapped[str] = mapped_column(String(16), nullable=False)
    recommended_mitigation: Mapped[str | None] = mapped_column(Text, nullable=True)
    citations: Mapped[list[dict[str, Any]]] = mapped_column(
        JSONB,
        nullable=False,
        server_default=text("'[]'::jsonb"),
    )
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="open")
    owner_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    approved_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    organisation: Mapped["Organisation"] = relationship()


class RiskMitigationAction(Base):
    """Action item tracking mitigation progress for a registered risk."""

    __tablename__ = "risk_mitigation_actions"
    __table_args__ = (
        CheckConstraint(
            "status IN ('todo', 'in_progress', 'done')",
            name="valid_mitigation_status",
        ),
        Index("ix_risk_mitigation_actions_org_status", "org_id", "status", "due_date"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    org_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("organisations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    risk_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("risk_register.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    owner_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    due_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="todo")
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    organisation: Mapped["Organisation"] = relationship()
