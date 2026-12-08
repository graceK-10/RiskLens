from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.rate_limit import rate_limit
from app.core.security import AuthenticatedClaims, get_current_claims, get_current_user
from app.db.session import get_db
from app.models.audit_log import AuditLog
from app.models.document import Document
from app.models.organisation import Organisation
from app.models.risk import RiskRegisterEntry
from app.models.user import User
from app.schemas.auth import OnboardRequest, OrgDashboardSummary, UserProfileResponse
from app.services.audit import record_audit_log

router = APIRouter()


@router.post(
    "/onboard",
    response_model=UserProfileResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit(max_requests=10, window_seconds=60, scope="auth_onboard"))],
)
async def onboard_user(
    payload: OnboardRequest,
    request: Request,
    claims: Annotated[AuthenticatedClaims, Depends(get_current_claims)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> UserProfileResponse:
    """Create a new organisation and bind the authenticated Supabase user as admin."""
    existing_user = await db.execute(select(User).where(User.id == claims.sub))
    if existing_user.scalar_one_or_none() is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="User is already onboarded.",
        )

    organisation = Organisation(
        name=payload.organisation_name.strip(),
        industry=payload.industry.strip() if payload.industry else None,
    )
    db.add(organisation)
    await db.flush()

    user = User(
        id=claims.sub,
        org_id=organisation.id,
        email=claims.email,
        full_name=payload.full_name.strip() if payload.full_name else None,
        role="admin",
    )
    db.add(user)
    await db.flush()

    client_ip = request.client.host if request.client else None
    await record_audit_log(
        db,
        org_id=organisation.id,
        actor_id=user.id,
        action="organisation.onboarded",
        resource_type="organisation",
        resource_id=str(organisation.id),
        details={"organisation_name": organisation.name, "role": user.role},
        ip_address=client_ip,
    )
    await db.commit()

    return UserProfileResponse(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=user.role,
        org_id=organisation.id,
        organisation_name=organisation.name,
        industry=organisation.industry,
    )


@router.get("/me", response_model=UserProfileResponse)
async def get_my_profile(
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> UserProfileResponse:
    """Return the authenticated user's profile and organisation details."""
    result = await db.execute(
        select(Organisation).where(Organisation.id == current_user.org_id)
    )
    organisation = result.scalar_one()
    return UserProfileResponse(
        id=current_user.id,
        email=current_user.email,
        full_name=current_user.full_name,
        role=current_user.role,
        org_id=organisation.id,
        organisation_name=organisation.name,
        industry=organisation.industry,
    )


@router.get("/org/summary", response_model=OrgDashboardSummary)
async def get_org_summary(
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> OrgDashboardSummary:
    """Return organisation-scoped counts for the Phase 1 dashboard."""
    org_result = await db.execute(
        select(Organisation).where(Organisation.id == current_user.org_id)
    )
    organisation = org_result.scalar_one()

    member_count = await db.scalar(
        select(func.count()).select_from(User).where(User.org_id == current_user.org_id)
    )
    audit_event_count = await db.scalar(
        select(func.count())
        .select_from(AuditLog)
        .where(AuditLog.org_id == current_user.org_id)
    )
    document_count = await db.scalar(
        select(func.count())
        .select_from(Document)
        .where(Document.org_id == current_user.org_id)
    )
    open_risk_count = await db.scalar(
        select(func.count())
        .select_from(RiskRegisterEntry)
        .where(
            RiskRegisterEntry.org_id == current_user.org_id,
            RiskRegisterEntry.status.in_(("open", "in_progress")),
        )
    )

    return OrgDashboardSummary(
        org_id=organisation.id,
        organisation_name=organisation.name,
        member_count=int(member_count or 0),
        audit_event_count=int(audit_event_count or 0),
        document_count=int(document_count or 0),
        open_risk_count=int(open_risk_count or 0),
    )
