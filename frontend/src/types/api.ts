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
