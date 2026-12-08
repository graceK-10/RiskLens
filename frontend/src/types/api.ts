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

export interface DocumentItem {
  id: string;
  org_id: string;
  uploaded_by: string | null;
  filename: string;
  file_type: "pdf" | "docx" | "txt" | string;
  file_size_bytes: number;
  sha256_hash: string;
  page_count: number | null;
  chunk_count: number;
  status: string;
  created_at: string;
}

export interface DocumentChunkItem {
  id: string;
  chunk_index: number;
  page_number: number | null;
  section_heading: string | null;
  content: string;
  char_count: number;
}

export interface DocumentDetail extends DocumentItem {
  chunks: DocumentChunkItem[];
}

export interface DocumentListResponse {
  items: DocumentItem[];
  total: number;
}

export interface RetrievedChunk {
  chunk_id: string;
  document_id: string;
  filename: string;
  chunk_index: number;
  page_number: number | null;
  section_heading: string | null;
  content: string;
  similarity: number;
}

export interface DocumentSearchResponse {
  query: string;
  results: RetrievedChunk[];
}

export interface CitationItem {
  document_id: string;
  filename: string;
  chunk_id: string;
  page_number: number | null;
  section_heading: string | null;
  similarity: number;
  excerpt: string;
}

export interface ConversationMessage {
  id: string;
  role: "user" | "assistant" | string;
  content: string;
  citations: CitationItem[];
  created_at: string;
}

export interface AskQuestionPayload {
  question: string;
  conversation_id?: string;
  document_ids?: string[];
  top_k?: number;
}

export interface AskQuestionResponse {
  conversation_id: string;
  title: string;
  found_in_documents: boolean;
  user_message: ConversationMessage;
  assistant_message: ConversationMessage;
}

export interface ConversationSummary {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface ConversationListResponse {
  items: ConversationSummary[];
  total: number;
}

export interface ConversationDetail {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  messages: ConversationMessage[];
}

export type ComplianceFramework =
  | "general_grc"
  | "iso_27001"
  | "nist_csf"
  | "soc_2";

export interface RiskCitation {
  document_id: string;
  filename: string;
  chunk_id: string;
  page_number: number | null;
  section_heading: string | null;
  excerpt: string;
}

export interface IdentifiedRiskItem {
  id: string;
  org_id: string;
  document_id: string;
  created_by: string | null;
  title: string;
  description: string;
  category: string;
  framework: string;
  framework_reference: string | null;
  finding_type:
    | "missing_requirement"
    | "unclear_documentation"
    | "inferred_risk"
    | string;
  suggested_likelihood: number;
  suggested_impact: number;
  suggested_inherent_score: number;
  suggested_inherent_rating: string;
  suggested_mitigation: string | null;
  reasoning: string;
  citations: RiskCitation[];
  review_status: "pending" | "approved" | "rejected" | string;
  review_notes: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
}

export interface IdentifiedRiskListResponse {
  items: IdentifiedRiskItem[];
  total: number;
}

export interface AnalyzeDocumentResponse {
  document_id: string;
  filename: string;
  framework: string;
  findings_created: number;
  findings: IdentifiedRiskItem[];
}

export interface ApproveFindingPayload {
  title?: string;
  description?: string;
  category?: string;
  framework?: ComplianceFramework;
  framework_reference?: string;
  likelihood?: number;
  impact?: number;
  existing_controls?: string;
  control_effectiveness: number;
  recommended_mitigation?: string;
  review_notes?: string;
}

export interface RiskRegisterItem {
  id: string;
  org_id: string;
  source_finding_id: string | null;
  document_id: string | null;
  title: string;
  description: string;
  category: string;
  framework: string;
  framework_reference: string | null;
  likelihood: number;
  impact: number;
  inherent_score: number;
  inherent_rating: string;
  existing_controls: string | null;
  control_effectiveness: number;
  residual_score: number;
  residual_rating: string;
  recommended_mitigation: string | null;
  citations: RiskCitation[];
  status: string;
  owner_id: string | null;
  approved_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ApproveFindingResponse {
  finding: IdentifiedRiskItem;
  risk_entry: RiskRegisterItem;
}

export interface RiskRegisterListResponse {
  items: RiskRegisterItem[];
  total: number;
}

export interface RiskRegisterCreatePayload {
  title: string;
  description: string;
  category: string;
  framework?: ComplianceFramework;
  framework_reference?: string;
  likelihood: number;
  impact: number;
  existing_controls?: string;
  control_effectiveness: number;
  recommended_mitigation?: string;
  document_id?: string;
}

export interface RiskRegisterUpdatePayload {
  title?: string;
  description?: string;
  category?: string;
  framework?: ComplianceFramework;
  framework_reference?: string;
  likelihood?: number;
  impact?: number;
  existing_controls?: string;
  control_effectiveness?: number;
  recommended_mitigation?: string;
  status?: string;
}

export interface MitigationActionItem {
  id: string;
  org_id: string;
  risk_id: string;
  title: string;
  description: string | null;
  owner_id: string | null;
  due_date: string | null;
  status: "todo" | "in_progress" | "done" | string;
  completed_at: string | null;
  created_at: string;
}

export interface MitigationActionListResponse {
  items: MitigationActionItem[];
  total: number;
}

export interface MitigationActionCreatePayload {
  title: string;
  description?: string;
  due_date?: string;
}

export interface MitigationActionUpdatePayload {
  title?: string;
  description?: string;
  due_date?: string;
  status?: "todo" | "in_progress" | "done";
}

export interface SeverityBreakdown {
  critical: number;
  high: number;
  medium: number;
  low: number;
}

export interface DashboardAnalytics {
  org_id: string;
  organisation_name: string;
  total_risks: number;
  open_risks: number;
  pending_reviews: number;
  document_count: number;
  member_count: number;
  open_mitigation_actions: number;
  overdue_mitigation_actions: number;
  audit_event_count: number;
  severity_breakdown: SeverityBreakdown;
}

export interface AuditLogItem {
  id: string;
  org_id: string;
  actor_id: string | null;
  actor_email: string | null;
  action: string;
  resource_type: string;
  resource_id: string | null;
  details: Record<string, unknown>;
  ip_address: string | null;
  created_at: string;
}

export interface AuditLogListResponse {
  items: AuditLogItem[];
  total: number;
}

export interface ReportCitationReference {
  filename: string;
  page_number: number | null;
  section_heading: string | null;
}

export interface RiskSummaryReport {
  organisation_name: string;
  generated_at: string;
  total_risks_included: number;
  open_actions_count: number;
  executive_summary: string;
  key_findings: string[];
  priority_recommendations: string[];
  outstanding_actions_summary: string;
  references: ReportCitationReference[];
  markdown_report: string;
}
