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
  findings_created: number;
  findings: IdentifiedRiskItem[];
}

export interface ApproveFindingPayload {
  title?: string;
  description?: string;
  category?: string;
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
