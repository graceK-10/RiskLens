from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import get_current_user
from app.db.session import get_db
from app.models.audit_log import AuditLog
from app.models.user import User
from app.schemas.audit import AuditLogItemResponse, AuditLogListResponse

router = APIRouter()


@router.get("", response_model=AuditLogListResponse)
async def list_audit_logs(
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    action: Annotated[str | None, Query(max_length=100)] = None,
    resource_type: Annotated[str | None, Query(max_length=100)] = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
) -> AuditLogListResponse:
    """List append-only audit trail events scoped strictly to the user's organisation."""
    stmt = (
        select(AuditLog, User.email.label("actor_email"))
        .outerjoin(User, User.id == AuditLog.actor_id)
        .where(AuditLog.org_id == current_user.org_id)
    )
    if action and action.strip():
        stmt = stmt.where(AuditLog.action == action.strip())
    if resource_type and resource_type.strip():
        stmt = stmt.where(AuditLog.resource_type == resource_type.strip())

    stmt = stmt.order_by(AuditLog.created_at.desc()).limit(limit)
    rows = (await db.execute(stmt)).all()

    items = [
        AuditLogItemResponse(
            id=log.id,
            org_id=log.org_id,
            actor_id=log.actor_id,
            actor_email=actor_email,
            action=log.action,
            resource_type=log.resource_type,
            resource_id=log.resource_id,
            details=log.details or {},
            ip_address=log.ip_address,
            created_at=log.created_at,
        )
        for log, actor_email in rows
    ]
    return AuditLogListResponse(items=items, total=len(items))
