import type {
  AnalyzeDocumentResponse,
  ApproveFindingPayload,
  ApproveFindingResponse,
  AskQuestionPayload,
  AskQuestionResponse,
  ConversationDetail,
  ConversationListResponse,
  DocumentDetail,
  DocumentItem,
  DocumentListResponse,
  DocumentSearchResponse,
  HealthResponse,
  IdentifiedRiskItem,
  IdentifiedRiskListResponse,
  OnboardPayload,
  OrgDashboardSummary,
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
  documentId: string
): Promise<AnalyzeDocumentResponse> {
  const response = await fetch(
    `${API_BASE_URL}/api/v1/risks/analyze/${documentId}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      cache: "no-store",
    }
  );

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
