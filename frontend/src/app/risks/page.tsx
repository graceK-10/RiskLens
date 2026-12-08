"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Loader2,
  Plus,
  Trash2,
} from "lucide-react";

import { AppNavbar } from "@/components/AppNavbar";
import {
  ApiError,
  createMitigationAction,
  createRiskRegisterEntry,
  deleteMitigationAction,
  fetchMitigationActions,
  fetchMyProfile,
  fetchRiskRegister,
  updateMitigationAction,
  updateRiskRegisterEntry,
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
  MitigationActionItem,
  RiskRegisterItem,
  UserProfile,
} from "@/types/api";

const CATEGORIES = [
  "access_control",
  "data_protection",
  "incident_response",
  "third_party_risk",
  "business_continuity",
  "governance_compliance",
  "other",
] as const;

const RISK_STATUSES = [
  "open",
  "in_progress",
  "mitigated",
  "accepted",
  "closed",
] as const;

export default function RiskRegisterPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [risks, setRisks] = useState<RiskRegisterItem[]>([]);

  const [statusFilter, setStatusFilter] = useState<string>("");
  const [ratingFilter, setRatingFilter] = useState<string>("");
  const [frameworkFilter, setFrameworkFilter] = useState<string>("");

  const [showNewForm, setShowNewForm] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newCategory, setNewCategory] = useState<string>("access_control");
  const [newFramework, setNewFramework] =
    useState<ComplianceFramework>("general_grc");
  const [newFrameworkRef, setNewFrameworkRef] = useState("");
  const [newLikelihood, setNewLikelihood] = useState<number>(3);
  const [newImpact, setNewImpact] = useState<number>(4);
  const [newControls, setNewControls] = useState("");
  const [newEffectiveness, setNewEffectiveness] = useState<number>(2);
  const [newMitigation, setNewMitigation] = useState("");
  const [creating, setCreating] = useState(false);

  const [expandedRiskId, setExpandedRiskId] = useState<string | null>(null);
  const [actionsByRisk, setActionsByRisk] = useState<
    Record<string, MitigationActionItem[]>
  >({});
  const [loadingActionsId, setLoadingActionsId] = useState<string | null>(null);
  const [newActionTitle, setNewActionTitle] = useState("");
  const [newActionDue, setNewActionDue] = useState("");
  const [savingAction, setSavingAction] = useState(false);

  const [updatingRiskId, setUpdatingRiskId] = useState<string | null>(null);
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
          const [userProfile, registerList] = await Promise.all([
            fetchMyProfile(session.access_token),
            fetchRiskRegister(session.access_token),
          ]);
          if (!active) return;
          setAccessToken(session.access_token);
          setProfile(userProfile);
          setRisks(registerList.items);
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
              : "Failed to load Risk Register."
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

  const applyFilters = async (
    nextStatus: string,
    nextRating: string,
    nextFramework: string
  ) => {
    if (!accessToken) return;
    setStatusFilter(nextStatus);
    setRatingFilter(nextRating);
    setFrameworkFilter(nextFramework);
    setErrorMessage(null);
    try {
      const list = await fetchRiskRegister(accessToken, {
        status: nextStatus || undefined,
        residual_rating: nextRating || undefined,
        framework: nextFramework || undefined,
      });
      setRisks(list.items);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Failed to filter risks."
      );
    }
  };

  const handleCreateRisk = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!accessToken || creating) return;
    setCreating(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const created = await createRiskRegisterEntry(accessToken, {
        title: newTitle.trim(),
        description: newDescription.trim(),
        category: newCategory,
        framework: newFramework,
        framework_reference: newFrameworkRef.trim() || undefined,
        likelihood: newLikelihood,
        impact: newImpact,
        existing_controls: newControls.trim() || undefined,
        control_effectiveness: newEffectiveness,
        recommended_mitigation: newMitigation.trim() || undefined,
      });
      setRisks((prev) => [created, ...prev]);
      setShowNewForm(false);
      setNewTitle("");
      setNewDescription("");
      setNewFramework("general_grc");
      setNewFrameworkRef("");
      setNewControls("");
      setNewMitigation("");
      setSuccessMessage(
        `Registered "${created.title}" (Residual: ${created.residual_score} ${created.residual_rating.toUpperCase()}).`
      );
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Failed to create risk."
      );
    } finally {
      setCreating(false);
    }
  };

  const handleUpdateRisk = async (
    riskId: string,
    patch: { status?: string; control_effectiveness?: number }
  ) => {
    if (!accessToken) return;
    setUpdatingRiskId(riskId);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const updated = await updateRiskRegisterEntry(accessToken, riskId, patch);
      setRisks((prev) => prev.map((r) => (r.id === riskId ? updated : r)));
      setSuccessMessage(
        `Updated "${updated.title}" (Residual: ${updated.residual_score} ${updated.residual_rating.toUpperCase()}, Status: ${formatLabel(updated.status)}).`
      );
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Failed to update risk."
      );
    } finally {
      setUpdatingRiskId(null);
    }
  };

  const handleToggleActions = async (riskId: string) => {
    if (expandedRiskId === riskId) {
      setExpandedRiskId(null);
      return;
    }
    setExpandedRiskId(riskId);
    setNewActionTitle("");
    setNewActionDue("");
    if (!accessToken || actionsByRisk[riskId]) return;

    setLoadingActionsId(riskId);
    try {
      const res = await fetchMitigationActions(accessToken, riskId);
      setActionsByRisk((prev) => ({ ...prev, [riskId]: res.items }));
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Failed to load mitigation actions."
      );
    } finally {
      setLoadingActionsId(null);
    }
  };

  const handleAddAction = async (
    event: React.FormEvent<HTMLFormElement>,
    riskId: string
  ) => {
    event.preventDefault();
    if (!accessToken || savingAction || newActionTitle.trim().length < 3) return;
    setSavingAction(true);
    setErrorMessage(null);

    try {
      const created = await createMitigationAction(accessToken, riskId, {
        title: newActionTitle.trim(),
        due_date: newActionDue || undefined,
      });
      setActionsByRisk((prev) => ({
        ...prev,
        [riskId]: [...(prev[riskId] ?? []), created],
      }));
      setNewActionTitle("");
      setNewActionDue("");
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Failed to add mitigation action."
      );
    } finally {
      setSavingAction(false);
    }
  };

  const handleActionStatusChange = async (
    riskId: string,
    actionId: string,
    status: "todo" | "in_progress" | "done"
  ) => {
    if (!accessToken) return;
    try {
      const updated = await updateMitigationAction(
        accessToken,
        riskId,
        actionId,
        { status }
      );
      setActionsByRisk((prev) => ({
        ...prev,
        [riskId]: (prev[riskId] ?? []).map((a) =>
          a.id === actionId ? updated : a
        ),
      }));
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Failed to update mitigation action."
      );
    }
  };

  const handleDeleteAction = async (riskId: string, actionId: string) => {
    if (!accessToken) return;
    try {
      await deleteMitigationAction(accessToken, riskId, actionId);
      setActionsByRisk((prev) => ({
        ...prev,
        [riskId]: (prev[riskId] ?? []).filter((a) => a.id !== actionId),
      }));
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Failed to delete mitigation action."
      );
    }
  };

  const newPreview = previewRiskScores(
    newLikelihood,
    newImpact,
    newEffectiveness
  );

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="flex items-center gap-2 text-sm text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading Risk Register...
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <AppNavbar profile={profile} onSignOut={handleSignOut} />

      <main className="mx-auto max-w-6xl space-y-6 px-6 py-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Risk Register
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Centralised register of approved risks, deterministic scores, and
              mitigation progress.
            </p>
          </div>

          {canModify && (
            <button
              type="button"
              onClick={() => setShowNewForm((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
            >
              <Plus className="h-4 w-4" />
              {showNewForm ? "Cancel" : "New Risk"}
            </button>
          )}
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

        {canModify && showNewForm && (
          <form
            onSubmit={(e) => void handleCreateRisk(e)}
            className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
          >
            <h2 className="text-base font-semibold text-slate-900">
              Register New Risk
            </h2>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Risk Title *
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={255}
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Unencrypted backup storage"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Category *
                </label>
                <select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {formatLabel(cat)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Compliance Framework
                </label>
                <select
                  value={newFramework}
                  onChange={(e) =>
                    setNewFramework(e.target.value as ComplianceFramework)
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  {COMPLIANCE_FRAMEWORKS.map((fw) => (
                    <option key={fw.value} value={fw.value}>
                      {fw.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Control Reference (Optional)
                </label>
                <input
                  type="text"
                  maxLength={128}
                  value={newFrameworkRef}
                  onChange={(e) => setNewFrameworkRef(e.target.value)}
                  placeholder="e.g. ISO 27001 A.5.17 or SOC 2 CC6.1"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Description *
              </label>
              <textarea
                required
                minLength={10}
                rows={2}
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                placeholder="Describe the threat, vulnerability, and potential business impact..."
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Likelihood (1–5)
                </label>
                <select
                  value={newLikelihood}
                  onChange={(e) => setNewLikelihood(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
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
                  value={newImpact}
                  onChange={(e) => setNewImpact(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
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
                  Control Effectiveness (1–5)
                </label>
                <select
                  value={newEffectiveness}
                  onChange={(e) => setNewEffectiveness(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                >
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs">
              <span className="font-semibold text-slate-700">
                Score Preview:
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 font-semibold uppercase ${ratingBadgeClasses(
                  newPreview.inherentRating
                )}`}
              >
                Inherent: {newPreview.inherentScore} ({newPreview.inherentRating})
              </span>
              <span className="text-slate-400">&rarr;</span>
              <span
                className={`rounded-full px-2.5 py-0.5 font-semibold uppercase ${ratingBadgeClasses(
                  newPreview.residualRating
                )}`}
              >
                Residual: {newPreview.residualScore} ({newPreview.residualRating})
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Existing Controls (Optional)
                </label>
                <input
                  type="text"
                  value={newControls}
                  onChange={(e) => setNewControls(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Recommended Mitigation (Optional)
                </label>
                <input
                  type="text"
                  value={newMitigation}
                  onChange={(e) => setNewMitigation(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={creating}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {creating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Create Risk Record
            </button>
          </form>
        )}

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <select
            value={statusFilter}
            onChange={(e) =>
              void applyFilters(e.target.value, ratingFilter, frameworkFilter)
            }
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
          >
            <option value="">All Statuses</option>
            {RISK_STATUSES.map((s) => (
              <option key={s} value={s}>
                {formatLabel(s)}
              </option>
            ))}
          </select>

          <select
            value={ratingFilter}
            onChange={(e) =>
              void applyFilters(statusFilter, e.target.value, frameworkFilter)
            }
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
          >
            <option value="">All Residual Severities</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>

          <select
            aria-label="Filter by Compliance Framework"
            value={frameworkFilter}
            onChange={(e) =>
              void applyFilters(statusFilter, ratingFilter, e.target.value)
            }
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
          >
            <option value="">All Frameworks</option>
            {COMPLIANCE_FRAMEWORKS.map((fw) => (
              <option key={fw.value} value={fw.value}>
                {fw.label}
              </option>
            ))}
          </select>

          <span className="ml-auto text-xs text-slate-500">
            Showing {risks.length} risk(s)
          </span>
        </div>

        {risks.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-white py-12 text-center">
            <ClipboardList className="mx-auto h-8 w-8 text-slate-400" />
            <p className="mt-2 text-sm font-medium text-slate-700">
              No risks in register
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Approve findings in Risk Review or create a risk above.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {risks.map((risk) => {
              const actions = actionsByRisk[risk.id] ?? [];
              const isExpanded = expandedRiskId === risk.id;
              return (
                <article
                  key={risk.id}
                  className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                          {formatLabel(risk.category)}
                        </span>
                        <span className="rounded bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 ring-1 ring-inset ring-indigo-600/20">
                          {formatFrameworkLabel(risk.framework)}
                          {risk.framework_reference
                            ? ` · ${risk.framework_reference}`
                            : ""}
                        </span>
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                          L{risk.likelihood} &times; I{risk.impact} · Control{" "}
                          {risk.control_effectiveness}/5
                        </span>
                      </div>
                      <h2 className="text-base font-semibold text-slate-900">
                        {risk.title}
                      </h2>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase ${ratingBadgeClasses(
                          risk.inherent_rating
                        )}`}
                      >
                        Inherent: {risk.inherent_score} ({risk.inherent_rating})
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase ${ratingBadgeClasses(
                          risk.residual_rating
                        )}`}
                      >
                        Residual: {risk.residual_score} ({risk.residual_rating})
                      </span>
                    </div>
                  </div>

                  <p className="mt-3 text-sm leading-relaxed text-slate-700">
                    {risk.description}
                  </p>

                  <div className="mt-4 grid grid-cols-1 gap-4 rounded-lg border border-slate-100 bg-slate-50/70 p-4 text-xs sm:grid-cols-2">
                    <div>
                      <p className="font-semibold uppercase tracking-wider text-slate-500">
                        Existing Controls
                      </p>
                      <p className="mt-1 text-slate-700">
                        {risk.existing_controls || "None documented"}
                      </p>
                    </div>
                    <div>
                      <p className="font-semibold uppercase tracking-wider text-slate-500">
                        Recommended Mitigation
                      </p>
                      <p className="mt-1 text-slate-700">
                        {risk.recommended_mitigation || "—"}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-4">
                    <div className="flex flex-wrap items-center gap-3 text-xs">
                      <label className="flex items-center gap-1.5 text-slate-600">
                        Status:
                        <select
                          value={risk.status}
                          disabled={!canModify || updatingRiskId === risk.id}
                          onChange={(e) =>
                            void handleUpdateRisk(risk.id, {
                              status: e.target.value,
                            })
                          }
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-900 disabled:bg-slate-50"
                        >
                          {RISK_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {formatLabel(s)}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="flex items-center gap-1.5 text-slate-600">
                        Control Effectiveness:
                        <select
                          value={risk.control_effectiveness}
                          disabled={!canModify || updatingRiskId === risk.id}
                          onChange={(e) =>
                            void handleUpdateRisk(risk.id, {
                              control_effectiveness: Number(e.target.value),
                            })
                          }
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-900 disabled:bg-slate-50"
                        >
                          {[1, 2, 3, 4, 5].map((n) => (
                            <option key={n} value={n}>
                              {n}/5
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleToggleActions(risk.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      {isExpanded ? (
                        <>
                          <ChevronUp className="h-3.5 w-3.5" />
                          Hide Mitigation Actions
                        </>
                      ) : (
                        <>
                          <ChevronDown className="h-3.5 w-3.5" />
                          Mitigation Actions
                        </>
                      )}
                    </button>
                  </div>

                  {isExpanded && (
                    <div className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                        Mitigation Action Plan
                      </h3>

                      {loadingActionsId === risk.id ? (
                        <div className="flex items-center gap-2 text-xs text-slate-500">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Loading actions...
                        </div>
                      ) : actions.length === 0 ? (
                        <p className="text-xs text-slate-500">
                          No mitigation actions added yet.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {actions.map((action) => (
                            <div
                              key={action.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                            >
                              <div>
                                <p className="font-medium text-slate-900">
                                  {action.title}
                                </p>
                                {action.due_date && (
                                  <p className="text-[11px] text-slate-500">
                                    Due: {action.due_date}
                                  </p>
                                )}
                              </div>

                              <div className="flex items-center gap-2">
                                <select
                                  value={action.status}
                                  disabled={!canModify}
                                  onChange={(e) =>
                                    void handleActionStatusChange(
                                      risk.id,
                                      action.id,
                                      e.target.value as
                                        | "todo"
                                        | "in_progress"
                                        | "done"
                                    )
                                  }
                                  className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px]"
                                >
                                  <option value="todo">To Do</option>
                                  <option value="in_progress">
                                    In Progress
                                  </option>
                                  <option value="done">Done</option>
                                </select>
                                {canModify && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleDeleteAction(
                                        risk.id,
                                        action.id
                                      )
                                    }
                                    className="rounded p-1 text-slate-400 hover:text-rose-600"
                                    aria-label="Delete action"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {canModify && (
                        <form
                          onSubmit={(e) => void handleAddAction(e, risk.id)}
                          className="flex flex-wrap items-center gap-2 pt-1"
                        >
                          <input
                            type="text"
                            required
                            minLength={3}
                            value={newActionTitle}
                            onChange={(e) => setNewActionTitle(e.target.value)}
                            placeholder="Add mitigation action..."
                            className="min-w-[200px] flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                          />
                          <input
                            type="date"
                            value={newActionDue}
                            onChange={(e) => setNewActionDue(e.target.value)}
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                          />
                          <button
                            type="submit"
                            disabled={savingAction}
                            className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                          >
                            Add Action
                          </button>
                        </form>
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
