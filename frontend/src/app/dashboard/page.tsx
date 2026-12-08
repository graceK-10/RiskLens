"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckSquare,
  ClipboardCheck,
  FileBarChart2,
  FileText,
  History,
  Loader2,
  ShieldAlert,
} from "lucide-react";

import { AppNavbar } from "@/components/AppNavbar";
import { BackendStatusCard } from "@/components/BackendStatusCard";
import {
  ApiError,
  fetchDashboardAnalytics,
  fetchMyProfile,
} from "@/lib/api";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import type { DashboardAnalytics, UserProfile } from "@/types/api";

export default function DashboardPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [analytics, setAnalytics] = useState<DashboardAnalytics | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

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
          const [userProfile, dashboardAnalytics] = await Promise.all([
            fetchMyProfile(session.access_token),
            fetchDashboardAnalytics(session.access_token),
          ]);
          if (!active) return;
          setProfile(userProfile);
          setAnalytics(dashboardAnalytics);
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
              : "Failed to load dashboard analytics."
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

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="flex items-center gap-2 text-sm text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading RiskLens workspace...
        </div>
      </div>
    );
  }

  const sev = analytics?.severity_breakdown ?? {
    critical: 0,
    high: 0,
    medium: 0,
    low: 0,
  };
  const maxSeverityCount = Math.max(
    1,
    sev.critical,
    sev.high,
    sev.medium,
    sev.low
  );

  const severityRows = [
    { label: "Critical", count: sev.critical, bar: "bg-rose-600" },
    { label: "High", count: sev.high, bar: "bg-orange-500" },
    { label: "Medium", count: sev.medium, bar: "bg-amber-500" },
    { label: "Low", count: sev.low, bar: "bg-emerald-500" },
  ];

  return (
    <div className="min-h-screen bg-slate-50">
      <AppNavbar profile={profile} onSignOut={handleSignOut} />

      <main className="mx-auto max-w-6xl space-y-8 px-6 py-8">
        {errorMessage && (
          <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span>{errorMessage}</span>
          </div>
        )}

        <section>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                GRC Executive Overview
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                Real-time risk posture, mitigation tracking, and documentation
                metrics for {analytics?.organisation_name}.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/reports"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <FileBarChart2 className="h-3.5 w-3.5" />
                Generate Report
              </Link>
              <Link
                href="/audit"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <History className="h-3.5 w-3.5" />
                Audit Trail ({analytics?.audit_event_count ?? 0})
              </Link>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-xs font-semibold uppercase tracking-wider">
                  Open Risks
                </span>
                <AlertTriangle className="h-4 w-4" />
              </div>
              <p className="mt-3 text-3xl font-bold text-slate-900">
                {analytics?.open_risks ?? 0}
              </p>
              <Link
                href="/risks"
                className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-900 hover:underline"
              >
                {analytics?.total_risks ?? 0} total in register
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-xs font-semibold uppercase tracking-wider">
                  Pending AI Reviews
                </span>
                <ShieldAlert className="h-4 w-4" />
              </div>
              <p className="mt-3 text-3xl font-bold text-slate-900">
                {analytics?.pending_reviews ?? 0}
              </p>
              <Link
                href="/risks/review"
                className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-900 hover:underline"
              >
                Review AI Findings
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-xs font-semibold uppercase tracking-wider">
                  Open Mitigations
                </span>
                <CheckSquare className="h-4 w-4" />
              </div>
              <p className="mt-3 text-3xl font-bold text-slate-900">
                {analytics?.open_mitigation_actions ?? 0}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {analytics?.overdue_mitigation_actions ?? 0} overdue action(s)
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-xs font-semibold uppercase tracking-wider">
                  Documents
                </span>
                <FileText className="h-4 w-4" />
              </div>
              <p className="mt-3 text-3xl font-bold text-slate-900">
                {analytics?.document_count ?? 0}
              </p>
              <Link
                href="/documents"
                className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-900 hover:underline"
              >
                Open Document Vault
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
          </div>
        </section>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Residual Risk Severity Breakdown */}
          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Residual Risk Severity
                </h2>
                <p className="text-xs text-slate-500">
                  Active non-closed risks scored deterministically by backend.
                </p>
              </div>
              <Link
                href="/risks"
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-900 hover:underline"
              >
                <ClipboardCheck className="h-3.5 w-3.5" />
                Register
              </Link>
            </div>

            <div className="mt-5 space-y-3.5">
              {severityRows.map((row) => (
                <div key={row.label} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">
                      {row.label}
                    </span>
                    <span className="font-semibold text-slate-900">
                      {row.count}
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full ${row.bar} transition-all`}
                      style={{
                        width: `${Math.round((row.count / maxSeverityCount) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>

          <BackendStatusCard />
        </div>

        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
                Workflow Shortcuts
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Upload policies, query with grounded RAG, scan for gaps, manage
                the risk register, or export executive reports.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/documents"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
              >
                Document Vault
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link
                href="/assistant"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
              >
                AI Assistant
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link
                href="/risks"
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white transition hover:bg-slate-800"
              >
                Risk Register
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
