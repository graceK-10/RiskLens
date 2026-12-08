from datetime import datetime

from pydantic import BaseModel


class RiskSummaryReportRequest(BaseModel):
    """Request options for generating an executive risk summary report."""

    include_closed: bool = False


class ReportCitationReference(BaseModel):
    """Deduplicated document reference supporting reported risks."""

    filename: str
    page_number: int | None = None
    section_heading: str | None = None


class RiskSummaryReportResponse(BaseModel):
    """Structured executive risk report paired with exportable Markdown."""

    organisation_name: str
    generated_at: datetime
    total_risks_included: int
    open_actions_count: int
    executive_summary: str
    key_findings: list[str]
    priority_recommendations: list[str]
    outstanding_actions_summary: str
    references: list[ReportCitationReference]
    markdown_report: str
