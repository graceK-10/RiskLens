from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import get_current_user
from app.db.session import get_db
from app.models.audit_log import AuditLog
from app.models.document import Document
from app.models.organisation import Organisation
from app.models.risk import IdentifiedRisk, RiskMitigationAction, RiskRegisterEntry
from app.models.user import User
from app.schemas.analytics import DashboardAnalyticsResponse, SeverityBreakdown

router = APIRouter()


@router.get("/dashboard", response_model=DashboardAnalyticsResponse)
async def get_dashboard_analytics(
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> DashboardAnalyticsResponse:
    """Return real-time organisation-scoped GRC analytics for the dashboard."""
    organisation = (
        await db.execute(
            select(Organisation).where(Organisation.id == current_user.org_id)
        )
    ).scalar_one()

    register_rows = (
        await db.execute(
            select(RiskRegisterEntry).where(
                RiskRegisterEntry.org_id == current_user.org_id
            )
        )
    ).scalars().all()

    total_risks = len(register_rows)
    open_risks = sum(1 for r in register_rows if r.status in ("open", "in_progress"))
    active_risks = [r for r in register_rows if r.status != "closed"]
    severity = SeverityBreakdown(
        critical=sum(1 for r in active_risks if r.residual_rating == "critical"),
        high=sum(1 for r in active_risks if r.residual_rating == "high"),
        medium=sum(1 for r in active_risks if r.residual_rating == "medium"),
        low=sum(1 for r in active_risks if r.residual_rating == "low"),
    )

    pending_reviews = int(
        await db.scalar(
            select(func.count())
            .select_from(IdentifiedRisk)
            .where(
                IdentifiedRisk.org_id == current_user.org_id,
                IdentifiedRisk.review_status == "pending",
            )
        )
        or 0
    )

    document_count = int(
        await db.scalar(
            select(func.count())
            .select_from(Document)
            .where(Document.org_id == current_user.org_id)
        )
        or 0
    )

    member_count = int(
        await db.scalar(
            select(func.count())
            .select_from(User)
            .where(User.org_id == current_user.org_id)
        )
        or 0
    )

    audit_event_count = int(
        await db.scalar(
            select(func.count())
            .select_from(AuditLog)
            .where(AuditLog.org_id == current_user.org_id)
        )
        or 0
    )

    action_rows = (
        await db.execute(
            select(RiskMitigationAction).where(
                RiskMitigationAction.org_id == current_user.org_id
            )
        )
    ).scalars().all()

    today = datetime.now(UTC).date()
    open_mitigation_actions = sum(1 for a in action_rows if a.status != "done")
    overdue_mitigation_actions = sum(
        1
        for a in action_rows
        if a.status != "done" and a.due_date is not None and a.due_date < today
    )

    return DashboardAnalyticsResponse(
        org_id=organisation.id,
        organisation_name=organisation.name,
        total_risks=total_risks,
        open_risks=open_risks,
        pending_reviews=pending_reviews,
        document_count=document_count,
        member_count=member_count,
        open_mitigation_actions=open_mitigation_actions,
        overdue_mitigation_actions=overdue_mitigation_actions,
        audit_event_count=audit_event_count,
        severity_breakdown=severity,
    )
