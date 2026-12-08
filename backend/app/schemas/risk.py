from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

RiskCategory = Literal[
    "access_control",
    "data_protection",
    "incident_response",
    "third_party_risk",
    "business_continuity",
    "governance_compliance",
    "other",
]


class RiskCitationResponse(BaseModel):
    """Verified document citation supporting a risk finding or register entry."""

    document_id: UUID
    filename: str
    chunk_id: UUID
    page_number: int | None = None
    section_heading: str | None = None
    excerpt: str


class IdentifiedRiskResponse(BaseModel):
    """AI-identified risk finding awaiting or after human review."""

    id: UUID
    org_id: UUID
    document_id: UUID
    created_by: UUID | None
    title: str
    description: str
    category: str
    finding_type: str
    suggested_likelihood: int
    suggested_impact: int
    suggested_inherent_score: int
    suggested_inherent_rating: str
    suggested_mitigation: str | None
    reasoning: str
    citations: list[RiskCitationResponse]
    review_status: str
    review_notes: str | None
    reviewed_by: UUID | None
    reviewed_at: datetime | None
    created_at: datetime


class IdentifiedRiskListResponse(BaseModel):
    """List wrapper for AI-identified risk findings."""

    items: list[IdentifiedRiskResponse]
    total: int


class AnalyzeDocumentResponse(BaseModel):
    """Response returned after scanning a document for risk findings."""

    document_id: UUID
    filename: str
    findings_created: int
    findings: list[IdentifiedRiskResponse]


class ApproveFindingRequest(BaseModel):
    """Human review payload to approve and score a finding into the risk register."""

    title: str | None = Field(default=None, min_length=3, max_length=255)
    description: str | None = Field(default=None, min_length=10)
    category: RiskCategory | None = None
    likelihood: int | None = Field(default=None, ge=1, le=5)
    impact: int | None = Field(default=None, ge=1, le=5)
    existing_controls: str | None = Field(default=None, max_length=4000)
    control_effectiveness: int = Field(default=1, ge=1, le=5)
    recommended_mitigation: str | None = Field(default=None, max_length=4000)
    review_notes: str | None = Field(default=None, max_length=2000)


class RejectFindingRequest(BaseModel):
    """Human review payload to reject an AI-identified risk finding."""

    review_notes: str | None = Field(default=None, max_length=2000)


class RiskRegisterResponse(BaseModel):
    """Official human-approved risk register record."""

    id: UUID
    org_id: UUID
    source_finding_id: UUID | None
    document_id: UUID | None
    title: str
    description: str
    category: str
    likelihood: int
    impact: int
    inherent_score: int
    inherent_rating: str
    existing_controls: str | None
    control_effectiveness: int
    residual_score: int
    residual_rating: str
    recommended_mitigation: str | None
    citations: list[RiskCitationResponse]
    status: str
    owner_id: UUID | None
    approved_by: UUID | None
    created_at: datetime
    updated_at: datetime


class ApproveFindingResponse(BaseModel):
    """Combined response returning both updated finding and promoted register entry."""

    finding: IdentifiedRiskResponse
    risk_entry: RiskRegisterResponse
