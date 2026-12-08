from uuid import UUID

from pydantic import BaseModel


class SeverityBreakdown(BaseModel):
    """Counts of active risks grouped by residual severity rating."""

    critical: int = 0
    high: int = 0
    medium: int = 0
    low: int = 0


class DashboardAnalyticsResponse(BaseModel):
    """Organisation-scoped GRC analytics summary for the dashboard."""

    org_id: UUID
    organisation_name: str
    total_risks: int
    open_risks: int
    pending_reviews: int
    document_count: int
    member_count: int
    open_mitigation_actions: int
    overdue_mitigation_actions: int
    audit_event_count: int
    severity_breakdown: SeverityBreakdown
