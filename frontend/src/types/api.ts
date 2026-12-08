export interface HealthResponse {
  status: string;
  service: string;
  environment: string;
}

export interface UserProfile {
  id: string;
  email: string;
  full_name: string | null;
  role: "admin" | "analyst" | "viewer" | string;
  org_id: string;
  organisation_name: string;
  industry: string | null;
}

export interface OrgDashboardSummary {
  org_id: string;
  organisation_name: string;
  member_count: number;
  audit_event_count: number;
  document_count: number;
  open_risk_count: number;
}

export interface OnboardPayload {
  organisation_name: string;
  industry?: string;
  full_name?: string;
}
