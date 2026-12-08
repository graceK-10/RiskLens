import type {
  AnalyzeDocumentResponse,
  ApproveFindingPayload,
  ApproveFindingResponse,
  AskQuestionPayload,
  AskQuestionResponse,
  AuditLogListResponse,
  ComplianceFramework,
  ConversationDetail,
  ConversationListResponse,
  DashboardAnalytics,
  DocumentDetail,
  DocumentItem,
  DocumentListResponse,
  DocumentSearchResponse,
  HealthResponse,
  IdentifiedRiskItem,
  IdentifiedRiskListResponse,
  MitigationActionCreatePayload,
  MitigationActionItem,
  MitigationActionListResponse,
  MitigationActionUpdatePayload,
  OnboardPayload,
  OrgDashboardSummary,
  RiskRegisterCreatePayload,
  RiskRegisterItem,
  RiskRegisterListResponse,
  RiskRegisterUpdatePayload,
  RiskSummaryReport,
  UserProfile,
} from "@/types/api";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8000";

export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

async function parseErrorDetail(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { detail?: string };
    if (typeof body.detail === "string" && body.detail.trim()) {
      return body.detail;
    }
  } catch {
    // Ignore non-JSON error bodies and fall back to status text.
  }
  return `Request failed with HTTP ${response.status}`;
}

export async function fetchApiHealth(): Promise<HealthResponse> {
  const response = await fetch(`${API_BASE_URL}/api/v1/health`, {
    method: "GET",
    cache: "no-store",
  });

  if (!response.ok) {
    throw new ApiError(response.status, await parseErrorDetail(response));
  }

  return (await response.json()) as HealthResponse;
}

export async function fetchMyProfile(accessToken: string): Promise<UserProfile> {
  const response = await fetch(`${API_BASE_URL}/api/v1/auth/me`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    cache: "no-store",
  });

  if (!response.ok) {
    throw new ApiError(response.status, await parseErrorDetail(response));
  }

  return (await response.json()) as UserProfile;
}

export async function onboardOrganisation(
  accessToken: string,
  payload: OnboardPayload
): Promise<UserProfile> {
  const response = await fetch(`${API_BASE_URL}/api/v1/auth/onboard`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(payload),
    cache: "no-store",
  });

  if (!response.ok) {
    throw new ApiError(response.status, await parseErrorDetail(response));
  }

  return (await response.json()) as UserProfile;
}

export async function fetchOrgSummary(
  accessToken: string
): Promise<OrgDashboardSummary> {
  const response = await fetch(`${API_BASE_URL}/api/v1/auth/org/summary`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    cache: "no-store",
  });

  if (!response.ok) {
    throw new ApiError(response.status, await parseErrorDetail(response));
  }

  return (await response.json()) as OrgDashboardSummary;
}

export async function fetchDocuments(
  accessToken: string,
  query?: string
): Promise<DocumentListResponse> {
  const url = new URL(`${API_BASE_URL}/api/v1/documents`);
  if (query && query.trim()) {
    url.searchParams.set("q", query.trim());
  }

  const response = await fetch(url.toString(), {
    method: "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    cache: "no-store",
  });

  if (!response.ok) {
    throw new ApiError(response.status, await parseErrorDetail(response));
  }

  return (await response.json()) as DocumentListResponse;
}

export async function uploadDocument(
  accessToken: string,
  file: File
): Promise<DocumentItem> {
  const formData = new FormData();
  formData.append("file", file);

  const response = await fetch(`${API_BASE_URL}/api/v1/documents`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    body: formData,
    cache: "no-store",
  });

  if (!response.ok) {
    throw new ApiError(response.status, await parseErrorDetail(response));
  }

  return (await response.json()) as DocumentItem;
}

export async function fetchDocumentDetail(
  accessToken: string,
  documentId: string
): Promise<DocumentDetail> {
  const response = await fetch(`${API_BASE_URL}/api/v1/documents/${documentId}`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    cache: "no-store",
  });

  if (!response.ok) {
    throw new ApiError(response.status, await parseErrorDetail(response));
  }

  return (await response.json()) as DocumentDetail;
}

export async function deleteDocument(
  accessToken: string,
  documentId: string
): Promise<void> {
  const response = await fetch(`${API_BASE_URL}/api/v1/documents/${documentId}`, {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    cache: "no-store",
  });

  if (!response.ok) {
    throw new ApiError(response.status, await parseErrorDetail(response));
  }
}

export async function searchDocumentsSemantic(
  accessToken: string,
  query: string,
  topK = 5
): Promise<DocumentSearchResponse> {
  const response = await fetch(`${API_BASE_URL}/api/v1/documents/search`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ query, top_k: topK }),
    cache: "no-store",
  });

  if (!response.ok) {
    throw new ApiError(response.status, await parseErrorDetail(response));
  }

  return (await response.json()) as DocumentSearchResponse;
}

export async function askAssistant(
  accessToken: string,
  payload: AskQuestionPayload
): Promise<AskQuestionResponse> {
  const response = await fetch(`${API_BASE_URL}/api/v1/assistant/ask`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(payload),
    cache: "no-store",
  });

  if (!response.ok) {
    throw new ApiError(response.status, await parseErrorDetail(response));
  }

  return (await response.json()) as AskQuestionResponse;
}

export async function fetchConversations(
  accessToken: string
): Promise<ConversationListResponse> {
  const response = await fetch(`${API_BASE_URL}/api/v1/assistant/conversations`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    cache: "no-store",
  });

  if (!response.ok) {
    throw new ApiError(response.status, await parseErrorDetail(response));
  }

  return (await response.json()) as ConversationListResponse;
}

export async function fetchConversationDetail(
  accessToken: string,
  conversationId: string
): Promise<ConversationDetail> {
  const response = await fetch(
    `${API_BASE_URL}/api/v1/assistant/conversations/${conversationId}`,
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      cache: "no-store",
    }
  );

  if (!response.ok) {
    throw new ApiError(response.status, await parseErrorDetail(response));
  }

  return (await response.json()) as ConversationDetail;
}

export async function deleteConversation(
  accessToken: string,
  conversationId: string
): Promise<void> {
  const response = await fetch(
    `${API_BASE_URL}/api/v1/assistant/conversations/${conversationId}`,
    {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      cache: "no-store",
    }
  );

  if (!response.ok) {
    throw new ApiError(response.status, await parseErrorDetail(response));
  }
}

export async function analyzeDocumentRisks(
  accessToken: string,
  documentId: string,
  framework: ComplianceFramework = "general_grc"
): Promise<AnalyzeDocumentResponse> {
  const url = new URL(`${API_BASE_URL}/api/v1/risks/analyze/${documentId}`);
  url.searchParams.set("framework", framework);

  const response = await fetch(url.toString(), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    cache: "no-store",
  });

  if (!response.ok) {
    throw new ApiError(response.status, await parseErrorDetail(response));
  }

  return (await response.json()) as AnalyzeDocumentResponse;
}

export async function fetchIdentifiedRisks(
  accessToken: string,
  reviewStatus?: "pending" | "approved" | "rejected"
): Promise<IdentifiedRiskListResponse> {
  const url = new URL(`${API_BASE_URL}/api/v1/risks/findings`);
  if (reviewStatus) {
    url.searchParams.set("review_status", reviewStatus);
  }

  const response = await fetch(url.toString(), {
    method: "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    cache: "no-store",
  });

  if (!response.ok) {
    throw new ApiError(response.status, await parseErrorDetail(response));
  }

  return (await response.json()) as IdentifiedRiskListResponse;
}

export async function approveRiskFinding(
  accessToken: string,
  findingId: string,
  payload: ApproveFindingPayload
): Promise<ApproveFindingResponse> {
  const response = await fetch(
    `${API_BASE_URL}/api/v1/risks/findings/${findingId}/approve`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(payload),
      cache: "no-store",
    }
  );

  if (!response.ok) {
    throw new ApiError(response.status, await parseErrorDetail(response));
  }

  return (await response.json()) as ApproveFindingResponse;
}

export async function rejectRiskFinding(
  accessToken: string,
  findingId: string,
  reviewNotes?: string
): Promise<IdentifiedRiskItem> {
  const response = await fetch(
    `${API_BASE_URL}/api/v1/risks/findings/${findingId}/reject`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ review_notes: reviewNotes || undefined }),
      cache: "no-store",
    }
  );

  if (!response.ok) {
    throw new ApiError(response.status, await parseErrorDetail(response));
  }

  return (await response.json()) as IdentifiedRiskItem;
}

export async function fetchRiskRegister(
  accessToken: string,
  filters?: {
    status?: string;
    category?: string;
    residual_rating?: string;
    framework?: string;
  }
): Promise<RiskRegisterListResponse> {
  const url = new URL(`${API_BASE_URL}/api/v1/risks/register`);
  if (filters?.status) url.searchParams.set("status", filters.status);
  if (filters?.category) url.searchParams.set("category", filters.category);
  if (filters?.residual_rating) {
    url.searchParams.set("residual_rating", filters.residual_rating);
  }
  if (filters?.framework) url.searchParams.set("framework", filters.framework);

  const response = await fetch(url.toString(), {
    method: "GET",
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });
  if (!response.ok) {
    throw new ApiError(response.status, await parseErrorDetail(response));
  }
  return (await response.json()) as RiskRegisterListResponse;
}

export async function createRiskRegisterEntry(
  accessToken: string,
  payload: RiskRegisterCreatePayload
): Promise<RiskRegisterItem> {
  const response = await fetch(`${API_BASE_URL}/api/v1/risks/register`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(payload),
    cache: "no-store",
  });
  if (!response.ok) {
    throw new ApiError(response.status, await parseErrorDetail(response));
  }
  return (await response.json()) as RiskRegisterItem;
}

export async function updateRiskRegisterEntry(
  accessToken: string,
  riskId: string,
  payload: RiskRegisterUpdatePayload
): Promise<RiskRegisterItem> {
  const response = await fetch(
    `${API_BASE_URL}/api/v1/risks/register/${riskId}`,
    {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(payload),
      cache: "no-store",
    }
  );
  if (!response.ok) {
    throw new ApiError(response.status, await parseErrorDetail(response));
  }
  return (await response.json()) as RiskRegisterItem;
}

export async function fetchMitigationActions(
  accessToken: string,
  riskId: string
): Promise<MitigationActionListResponse> {
  const response = await fetch(
    `${API_BASE_URL}/api/v1/risks/register/${riskId}/actions`,
    {
      method: "GET",
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    }
  );
  if (!response.ok) {
    throw new ApiError(response.status, await parseErrorDetail(response));
  }
  return (await response.json()) as MitigationActionListResponse;
}

export async function createMitigationAction(
  accessToken: string,
  riskId: string,
  payload: MitigationActionCreatePayload
): Promise<MitigationActionItem> {
  const response = await fetch(
    `${API_BASE_URL}/api/v1/risks/register/${riskId}/actions`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(payload),
      cache: "no-store",
    }
  );
  if (!response.ok) {
    throw new ApiError(response.status, await parseErrorDetail(response));
  }
  return (await response.json()) as MitigationActionItem;
}

export async function updateMitigationAction(
  accessToken: string,
  riskId: string,
  actionId: string,
  payload: MitigationActionUpdatePayload
): Promise<MitigationActionItem> {
  const response = await fetch(
    `${API_BASE_URL}/api/v1/risks/register/${riskId}/actions/${actionId}`,
    {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(payload),
      cache: "no-store",
    }
  );
  if (!response.ok) {
    throw new ApiError(response.status, await parseErrorDetail(response));
  }
  return (await response.json()) as MitigationActionItem;
}

export async function deleteMitigationAction(
  accessToken: string,
  riskId: string,
  actionId: string
): Promise<void> {
  const response = await fetch(
    `${API_BASE_URL}/api/v1/risks/register/${riskId}/actions/${actionId}`,
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    }
  );
  if (!response.ok) {
    throw new ApiError(response.status, await parseErrorDetail(response));
  }
}

export async function fetchDashboardAnalytics(
  accessToken: string
): Promise<DashboardAnalytics> {
  const response = await fetch(`${API_BASE_URL}/api/v1/analytics/dashboard`, {
    method: "GET",
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });
  if (!response.ok) {
    throw new ApiError(response.status, await parseErrorDetail(response));
  }
  return (await response.json()) as DashboardAnalytics;
}

export async function fetchAuditLogs(
  accessToken: string,
  filters?: { action?: string; resource_type?: string; limit?: number }
): Promise<AuditLogListResponse> {
  const url = new URL(`${API_BASE_URL}/api/v1/audit`);
  if (filters?.action) url.searchParams.set("action", filters.action);
  if (filters?.resource_type) {
    url.searchParams.set("resource_type", filters.resource_type);
  }
  if (filters?.limit) url.searchParams.set("limit", String(filters.limit));

  const response = await fetch(url.toString(), {
    method: "GET",
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });
  if (!response.ok) {
    throw new ApiError(response.status, await parseErrorDetail(response));
  }
  return (await response.json()) as AuditLogListResponse;
}

export async function generateRiskSummaryReport(
  accessToken: string,
  includeClosed = false
): Promise<RiskSummaryReport> {
  const response = await fetch(`${API_BASE_URL}/api/v1/reports/risk-summary`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ include_closed: includeClosed }),
    cache: "no-store",
  });
  if (!response.ok) {
    throw new ApiError(response.status, await parseErrorDetail(response));
  }
  return (await response.json()) as RiskSummaryReport;
}

export async function downloadRiskRegisterCsv(
  accessToken: string
): Promise<string> {
  const response = await fetch(
    `${API_BASE_URL}/api/v1/reports/risk-register.csv`,
    {
      method: "GET",
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    }
  );
  if (!response.ok) {
    throw new ApiError(response.status, await parseErrorDetail(response));
  }
  return await response.text();
}
