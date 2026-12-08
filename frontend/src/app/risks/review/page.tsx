"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileSearch,
  Loader2,
  ShieldAlert,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";

import { AppNavbar } from "@/components/AppNavbar";
import {
  ApiError,
  analyzeDocumentRisks,
  approveRiskFinding,
  fetchDocuments,
  fetchIdentifiedRisks,
  fetchMyProfile,
  rejectRiskFinding,
} from "@/lib/api";
import {
  COMPLIANCE_FRAMEWORKS,
  formatFrameworkLabel,
  formatLabel,
  previewRiskScores,
  ratingBadgeClasses,
} from "@/lib/riskScoring";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import type {
  ComplianceFramework,
  DocumentItem,
  IdentifiedRiskItem,
  UserProfile,
} from "@/types/api";

type StatusFilter = "pending" | "approved" | "rejected" | "all";

interface ReviewDraft {
  likelihood: number;
  impact: number;
  controlEffectiveness: number;
  frameworkReference: string;
  existingControls: string;
  recommendedMitigation: string;
  reviewNotes: string;
}

const FINDING_TYPE_STYLES: Record<string, string> = {
  missing_requirement: "bg-rose-50 text-rose-700 ring-1 ring-rose-600/20",
  unclear_documentation:
    "bg-amber-50 text-amber-800 ring-1 ring-amber-600/20",
  inferred_risk: "bg-sky-50 text-sky-800 ring-1 ring-sky-600/20",
};

export default function RiskReviewPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [findings, setFindings] = useState<IdentifiedRiskItem[]>([]);

  const [selectedDocId, setSelectedDocId] = useState<string>("");
  const [selectedFramework, setSelectedFramework] =
    useState<ComplianceFramework>("general_grc");
  const [scanning, setScanning] = useState(false);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("pending");

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, ReviewDraft>>({});
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isSupabaseConfigured()) {
      router.replace("/login");
      return;
    }

    let active = true;

    getSupabaseClient()
      .auth.getSession()
      .then(async ({ data }) => {
        if (!active) return;
        const session = data.session;
        if (!session) {
          router.replace("/login");
          return;
        }

        try {
          const [userProfile, docList, riskList] = await Promise.all([
            fetchMyProfile(session.access_token),
            fetchDocuments(session.access_token),
            fetchIdentifiedRisks(session.access_token),
          ]);
          if (!active) return;
          setAccessToken(session.access_token);
          setProfile(userProfile);
          setDocuments(docList.items);
          setSelectedDocId(docList.items[0]?.id ?? "");
          setFindings(riskList.items);
          setLoading(false);
        } catch (error) {
          if (!active) return;
          if (error instanceof ApiError && error.status === 403) {
            router.replace("/onboarding");
            return;
          }
          if (error instanceof ApiError && error.status === 401) {
            await getSupabaseClient().auth.signOut();
            router.replace("/login");
            return;
          }
          setErrorMessage(
            error instanceof Error
              ? error.message
              : "Failed to load Risk Review Queue."
          );
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) {
          router.replace("/login");
        }
      });

    return () => {
      active = false;
    };
  }, [router]);

  const handleSignOut = async () => {
    await getSupabaseClient().auth.signOut();
    router.replace("/login");
  };

  const canModify = profile?.role === "admin" || profile?.role === "analyst";

  const handleAnalyzeDocument = async () => {
    if (!accessToken || !selectedDocId || scanning) return;
    setScanning(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const response = await analyzeDocumentRisks(
        accessToken,
        selectedDocId,
        selectedFramework
      );
      setFindings((prev) => [...response.findings, ...prev]);
      setStatusFilter("pending");
      setSuccessMessage(
        `Scanned "${response.filename}" under ${formatFrameworkLabel(response.framework)} and staged ${response.findings_created} finding(s) for human review.`
      );
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "AI risk scan failed."
      );
    } finally {
      setScanning(false);
    }
  };

  const toggleReviewDrawer = (finding: IdentifiedRiskItem) => {
    if (expandedId === finding.id) {
      setExpandedId(null);
      return;
    }
    setDrafts((prev) => {
      if (prev[finding.id]) return prev;
      return {
        ...prev,
        [finding.id]: {
          likelihood: finding.suggested_likelihood,
          impact: finding.suggested_impact,
          controlEffectiveness: 1,
          frameworkReference: finding.framework_reference ?? "",
          existingControls: "",
          recommendedMitigation: finding.suggested_mitigation ?? "",
          reviewNotes: "",
        },
      };
    });
    setExpandedId(finding.id);
  };

  const updateDraft = (
    findingId: string,
    patch: Partial<ReviewDraft>
  ) => {
    setDrafts((prev) => ({
      ...prev,
      [findingId]: {
        ...prev[findingId],
        ...patch,
      },
    }));
  };

  const handleApprove = async (finding: IdentifiedRiskItem) => {
    if (!accessToken || submittingId) return;
    const draft = drafts[finding.id];
    if (!draft) return;

    setSubmittingId(finding.id);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const result = await approveRiskFinding(accessToken, finding.id, {
        likelihood: draft.likelihood,
        impact: draft.impact,
        control_effectiveness: draft.controlEffectiveness,
        framework_reference: draft.frameworkReference.trim() || undefined,
        existing_controls: draft.existingControls.trim() || undefined,
        recommended_mitigation:
          draft.recommendedMitigation.trim() || undefined,
        review_notes: draft.reviewNotes.trim() || undefined,
      });
      setFindings((prev) =>
        prev.map((item) => (item.id === finding.id ? result.finding : item))
      );
      setExpandedId(null);
      setSuccessMessage(
        `Approved "${result.risk_entry.title}" into the Risk Register (Inherent: ${result.risk_entry.inherent_score} ${result.risk_entry.inherent_rating.toUpperCase()} · Residual: ${result.risk_entry.residual_score} ${result.risk_entry.residual_rating.toUpperCase()}).`
      );
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Failed to approve finding."
      );
    } finally {
      setSubmittingId(null);
    }
  };

  const handleReject = async (finding: IdentifiedRiskItem) => {
    if (!accessToken || submittingId) return;
    const draft = drafts[finding.id];

    setSubmittingId(finding.id);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const updated = await rejectRiskFinding(
        accessToken,
        finding.id,
        draft?.reviewNotes.trim()
      );
      setFindings((prev) =>
        prev.map((item) => (item.id === finding.id ? updated : item))
      );
      setExpandedId(null);
      setSuccessMessage(`Rejected "${updated.title}".`);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Failed to reject finding."
      );
    } finally {
      setSubmittingId(null);
    }
  };

  const counts = {
    pending: findings.filter((f) => f.review_status === "pending").length,
    approved: findings.filter((f) => f.review_status === "approved").length,
    rejected: findings.filter((f) => f.review_status === "rejected").length,
    all: findings.length,
  };

  const visibleFindings =
    statusFilter === "all"
      ? findings
      : findings.filter((f) => f.review_status === statusFilter);

  const docNameById = new Map(documents.map((d) => [d.id, d.filename]));

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="flex items-center gap-2 text-sm text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading Risk Review Queue...
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <AppNavbar profile={profile} onSignOut={handleSignOut} />

      <main className="mx-auto max-w-6xl space-y-8 px-6 py-8">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            AI Risk Review Queue
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Identify potential control gaps and unclear requirements in uploaded
            documents. Human review and deterministic scoring are required before
            any finding enters the official Risk Register.
          </p>
        </div>

        {errorMessage && (
          <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span>{errorMessage}</span>
          </div>
        )}

        {successMessage && (
          <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <span>{successMessage}</span>
          </div>
        )}

        {/* Scan Document Panel */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-2">
            <FileSearch className="h-5 w-5 text-slate-700" />
            <h2 className="text-base font-semibold text-slate-900">
              Scan Document for Risks
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            AI distinguishes explicitly missing requirements, unclear
            documentation, and inferred risks — never auto-declaring
            non-compliance or bypassing human approval.
          </p>

          {canModify ? (
            documents.length === 0 ? (
              <p className="mt-4 text-xs text-slate-600">
                No documents available to scan.{" "}
                <Link
                  href="/documents"
                  className="font-medium text-slate-900 underline"
                >
                  Upload a document in Document Vault
                </Link>{" "}
                first.
              </p>
            ) : (
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <select
                  value={selectedDocId}
                  onChange={(e) => setSelectedDocId(e.target.value)}
                  disabled={scanning}
                  className="min-w-[260px] flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
                >
                  {documents.map((doc) => (
                    <option key={doc.id} value={doc.id}>
                      {doc.filename} ({doc.chunk_count} chunks)
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Compliance Framework"
                  value={selectedFramework}
                  onChange={(e) =>
                    setSelectedFramework(e.target.value as ComplianceFramework)
                  }
                  disabled={scanning}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
                >
                  {COMPLIANCE_FRAMEWORKS.map((fw) => (
                    <option key={fw.value} value={fw.value}>
                      {fw.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => void handleAnalyzeDocument()}
                  disabled={!selectedDocId || scanning}
                  className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {scanning ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ShieldAlert className="h-3.5 w-3.5" />
                  )}
                  {scanning ? "Analysing Document..." : "Run AI Risk Scan"}
                </button>
              </div>
            )
          ) : (
            <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
              Your role is{" "}
              <span className="font-semibold uppercase">{profile?.role}</span>.
              Viewers can inspect staged findings, while admins and analysts can
              run AI scans and approve or reject risks.
            </div>
          )}
        </section>

        {/* Filter Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1 shadow-2xs">
            {(["pending", "approved", "rejected", "all"] as StatusFilter[]).map(
              (tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusFilter(tab)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition ${
                    statusFilter === tab
                      ? "bg-slate-900 text-white"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {tab} ({counts[tab]})
                </button>
              )
            )}
          </div>
        </div>

        {/* Findings List */}
        {visibleFindings.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-white py-12 text-center">
            <ShieldAlert className="mx-auto h-8 w-8 text-slate-400" />
            <p className="mt-2 text-sm font-medium text-slate-700">
              No {statusFilter === "all" ? "" : statusFilter} findings found
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Select a document above and run an AI Risk Scan to stage findings
              for review.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {visibleFindings.map((finding) => {
              const isExpanded = expandedId === finding.id;
              const draft = drafts[finding.id];
              const preview = draft
                ? previewRiskScores(
                    draft.likelihood,
                    draft.impact,
                    draft.controlEffectiveness
                  )
                : null;

              return (
                <article
                  key={finding.id}
                  className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            FINDING_TYPE_STYLES[finding.finding_type] ??
                            "bg-slate-100 text-slate-700"
                          }`}
                        >
                          {formatLabel(finding.finding_type)}
                        </span>
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                          {formatLabel(finding.category)}
                        </span>
                        <span className="rounded bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 ring-1 ring-inset ring-indigo-600/20">
                          {formatFrameworkLabel(finding.framework)}
                          {finding.framework_reference
                            ? ` · ${finding.framework_reference}`
                            : ""}
                        </span>
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                          {docNameById.get(finding.document_id) ?? "Document"}
                        </span>
                      </div>

                      <h3 className="text-base font-semibold text-slate-900">
                        {finding.title}
                      </h3>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase ${ratingBadgeClasses(
                          finding.suggested_inherent_rating
                        )}`}
                      >
                        Suggested: {finding.suggested_inherent_score} (
                        {finding.suggested_inherent_rating})
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase ${
                          finding.review_status === "approved"
                            ? "bg-emerald-50 text-emerald-700"
                            : finding.review_status === "rejected"
                              ? "bg-slate-200 text-slate-700"
                              : "bg-amber-50 text-amber-800"
                        }`}
                      >
                        {finding.review_status}
                      </span>
                    </div>
                  </div>

                  <p className="mt-3 text-sm leading-relaxed text-slate-700">
                    {finding.description}
                  </p>

                  <div className="mt-4 grid grid-cols-1 gap-4 rounded-lg border border-slate-100 bg-slate-50/70 p-4 text-xs sm:grid-cols-2">
                    <div>
                      <p className="font-semibold uppercase tracking-wider text-slate-500">
                        AI Reasoning
                      </p>
                      <p className="mt-1 leading-relaxed text-slate-700">
                        {finding.reasoning}
                      </p>
                    </div>
                    <div>
                      <p className="font-semibold uppercase tracking-wider text-slate-500">
                        Suggested Mitigation
                      </p>
                      <p className="mt-1 leading-relaxed text-slate-700">
                        {finding.suggested_mitigation || "—"}
                      </p>
                    </div>
                  </div>

                  {finding.citations.length > 0 && (
                    <div className="mt-4 space-y-1.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        Document Citations ({finding.citations.length})
                      </p>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {finding.citations.map((cite) => (
                          <div
                            key={cite.chunk_id}
                            className="rounded-lg border border-slate-200 bg-slate-50/50 p-3 text-xs"
                          >
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-semibold text-slate-900">
                                {cite.filename}
                              </span>
                              {cite.page_number !== null && (
                                <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-slate-700">
                                  Page {cite.page_number}
                                </span>
                              )}
                              {cite.section_heading && (
                                <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-slate-700">
                                  {cite.section_heading}
                                </span>
                              )}
                            </div>
                            <p className="mt-1 line-clamp-2 text-[11px] text-slate-600">
                              {cite.excerpt}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {finding.review_notes && (
                    <p className="mt-3 text-xs text-slate-600">
                      <span className="font-semibold">Review notes:</span>{" "}
                      {finding.review_notes}
                    </p>
                  )}

                  {canModify && finding.review_status === "pending" && (
                    <div className="mt-4 border-t border-slate-100 pt-4">
                      <button
                        type="button"
                        onClick={() => toggleReviewDrawer(finding)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        {isExpanded ? (
                          <>
                            <ChevronUp className="h-3.5 w-3.5" />
                            Hide Review Form
                          </>
                        ) : (
                          <>
                            <ChevronDown className="h-3.5 w-3.5" />
                            Review &amp; Decide
                          </>
                        )}
                      </button>

                      {isExpanded && draft && preview && (
                        <div className="mt-4 space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
                          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                            <div>
                              <label className="block text-xs font-medium text-slate-700">
                                Likelihood (1–5)
                              </label>
                              <select
                                value={draft.likelihood}
                                onChange={(e) =>
                                  updateDraft(finding.id, {
                                    likelihood: Number(e.target.value),
                                  })
                                }
                                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                              >
                                {[1, 2, 3, 4, 5].map((n) => (
                                  <option key={n} value={n}>
                                    {n}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div>
                              <label className="block text-xs font-medium text-slate-700">
                                Impact (1–5)
                              </label>
                              <select
                                value={draft.impact}
                                onChange={(e) =>
                                  updateDraft(finding.id, {
                                    impact: Number(e.target.value),
                                  })
                                }
                                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                              >
                                {[1, 2, 3, 4, 5].map((n) => (
                                  <option key={n} value={n}>
                                    {n}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div>
                              <label className="block text-xs font-medium text-slate-700">
                                Control Effectiveness (1=None, 5=Strong)
                              </label>
                              <select
                                value={draft.controlEffectiveness}
                                onChange={(e) =>
                                  updateDraft(finding.id, {
                                    controlEffectiveness: Number(e.target.value),
                                  })
                                }
                                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                              >
                                {[1, 2, 3, 4, 5].map((n) => (
                                  <option key={n} value={n}>
                                    {n}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs">
                            <span className="font-semibold text-slate-700">
                              Deterministic Score Preview:
                            </span>
                            <span
                              className={`rounded-full px-2.5 py-0.5 font-semibold uppercase ${ratingBadgeClasses(
                                preview.inherentRating
                              )}`}
                            >
                              Inherent: {preview.inherentScore} (
                              {preview.inherentRating})
                            </span>
                            <span className="text-slate-400">&rarr;</span>
                            <span
                              className={`rounded-full px-2.5 py-0.5 font-semibold uppercase ${ratingBadgeClasses(
                                preview.residualRating
                              )}`}
                            >
                              Residual: {preview.residualScore} (
                              {preview.residualRating})
                            </span>
                          </div>

                          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <div>
                              <label className="block text-xs font-medium text-slate-700">
                                Existing Controls (Optional)
                              </label>
                              <textarea
                                rows={2}
                                value={draft.existingControls}
                                onChange={(e) =>
                                  updateDraft(finding.id, {
                                    existingControls: e.target.value,
                                  })
                                }
                                placeholder="e.g. MFA enforced on VPN and cloud SSO"
                                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-slate-700">
                                Recommended Mitigation
                              </label>
                              <textarea
                                rows={2}
                                value={draft.recommendedMitigation}
                                onChange={(e) =>
                                  updateDraft(finding.id, {
                                    recommendedMitigation: e.target.value,
                                  })
                                }
                                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <div>
                              <label className="block text-xs font-medium text-slate-700">
                                Control Reference (Optional)
                              </label>
                              <input
                                type="text"
                                maxLength={128}
                                value={draft.frameworkReference}
                                onChange={(e) =>
                                  updateDraft(finding.id, {
                                    frameworkReference: e.target.value,
                                  })
                                }
                                placeholder="e.g. ISO 27001 A.8.5 or NIST CSF PR.AA-01"
                                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-slate-700">
                                Review Notes (Optional)
                              </label>
                              <input
                                type="text"
                                value={draft.reviewNotes}
                                onChange={(e) =>
                                  updateDraft(finding.id, {
                                    reviewNotes: e.target.value,
                                  })
                                }
                                placeholder="Rationale for approval or rejection..."
                                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                              />
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-3">
                            <button
                              type="button"
                              onClick={() => void handleApprove(finding)}
                              disabled={submittingId === finding.id}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                            >
                              {submittingId === finding.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <ThumbsUp className="h-3.5 w-3.5" />
                              )}
                              Approve to Risk Register
                            </button>

                            <button
                              type="button"
                              onClick={() => void handleReject(finding)}
                              disabled={submittingId === finding.id}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-4 py-2 text-xs font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                            >
                              <ThumbsDown className="h-3.5 w-3.5" />
                              Reject Finding
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
