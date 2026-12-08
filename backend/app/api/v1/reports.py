from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.rate_limit import rate_limit
from app.core.security import get_current_user
from app.db.session import get_db
from app.models.organisation import Organisation
from app.models.risk import RiskMitigationAction, RiskRegisterEntry
from app.models.user import User
from app.schemas.reports import RiskSummaryReportRequest, RiskSummaryReportResponse
from app.services.audit import record_audit_log
from app.services.reporting import (
    ReportGeneratorService,
    export_risk_register_csv,
    get_report_generator_service,
)

router = APIRouter()


@router.post(
    "/risk-summary",
    response_model=RiskSummaryReportResponse,
    dependencies=[Depends(rate_limit(max_requests=15, window_seconds=60, scope="report_summary"))],
)
async def generate_risk_summary_report(
    payload: RiskSummaryReportRequest,
    request: Request,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    reporter: Annotated[ReportGeneratorService, Depends(get_report_generator_service)],
) -> RiskSummaryReportResponse:
    """Generate an AI-assisted executive risk summary grounded in the risk register."""
    organisation = (
        await db.execute(
            select(Organisation).where(Organisation.id == current_user.org_id)
        )
    ).scalar_one()

    stmt = select(RiskRegisterEntry).where(
        RiskRegisterEntry.org_id == current_user.org_id
    )
    if not payload.include_closed:
        stmt = stmt.where(RiskRegisterEntry.status != "closed")
    stmt = stmt.order_by(
        RiskRegisterEntry.residual_score.desc(),
        RiskRegisterEntry.created_at.desc(),
    )
    risks = list((await db.execute(stmt)).scalars().all())

    actions = list(
        (
            await db.execute(
                select(RiskMitigationAction).where(
                    RiskMitigationAction.org_id == current_user.org_id
                )
            )
        )
        .scalars()
        .all()
    )

    report = await reporter.generate_risk_summary(
        organisation_name=organisation.name,
        risks=risks,
        actions=actions,
    )

    client_ip = request.client.host if request.client else None
    await record_audit_log(
        db,
        org_id=current_user.org_id,
        actor_id=current_user.id,
        action="report.generated",
        resource_type="risk_report",
        details={
            "total_risks_included": report.total_risks_included,
            "include_closed": payload.include_closed,
        },
        ip_address=client_ip,
    )
    await db.commit()
    return report


@router.get("/risk-register.csv")
async def download_risk_register_csv(
    request: Request,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Response:
    """Export the organisation's risk register as a downloadable CSV file."""
    risks = list(
        (
            await db.execute(
                select(RiskRegisterEntry)
                .where(RiskRegisterEntry.org_id == current_user.org_id)
                .order_by(
                    RiskRegisterEntry.residual_score.desc(),
                    RiskRegisterEntry.created_at.desc(),
                )
            )
        )
        .scalars()
        .all()
    )

    csv_content = export_risk_register_csv(risks)

    client_ip = request.client.host if request.client else None
    await record_audit_log(
        db,
        org_id=current_user.org_id,
        actor_id=current_user.id,
        action="report.exported_csv",
        resource_type="risk_register",
        details={"exported_count": len(risks)},
        ip_address=client_ip,
    )
    await db.commit()

    return Response(
        content=csv_content,
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": 'attachment; filename="risklens-risk-register.csv"'
        },
    )
