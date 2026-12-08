from uuid import UUID

from pydantic import BaseModel, Field


class OnboardRequest(BaseModel):
    """Payload for onboarding a newly registered user into a new organisation."""

    organisation_name: str = Field(min_length=2, max_length=255)
    industry: str | None = Field(default=None, max_length=120)
    full_name: str | None = Field(default=None, max_length=255)


class UserProfileResponse(BaseModel):
    """Authenticated user and organisation profile."""

    id: UUID
    email: str
    full_name: str | None
    role: str
    org_id: UUID
    organisation_name: str
    industry: str | None


class OrgDashboardSummary(BaseModel):
    """Organisation-scoped dashboard counts for Phase 1."""

    org_id: UUID
    organisation_name: str
    member_count: int
    audit_event_count: int
    document_count: int = 0
    open_risk_count: int = 0
