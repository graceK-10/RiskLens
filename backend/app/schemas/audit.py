from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel


class AuditLogItemResponse(BaseModel):
    """Audit trail event with resolved actor email."""

    id: UUID
    org_id: UUID
    actor_id: UUID | None
    actor_email: str | None
    action: str
    resource_type: str
    resource_id: str | None
    details: dict[str, Any]
    ip_address: str | None
    created_at: datetime


class AuditLogListResponse(BaseModel):
    """List wrapper for organisation audit logs."""

    items: list[AuditLogItemResponse]
    total: int
