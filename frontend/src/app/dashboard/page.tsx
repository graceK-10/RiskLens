"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  Building2,
  FileText,
  History,
  Loader2,
  LogOut,
  ShieldCheck,
  Users,
} from "lucide-react";

import { BackendStatusCard } from "@/components/BackendStatusCard";
import { ApiError, fetchMyProfile, fetchOrgSummary } from "@/lib/api";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import type { OrgDashboardSummary, UserProfile } from "@/types/api";

export default function DashboardPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [summary, setSummary] = useState<OrgDashboardSummary | null>(null);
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
          const [userProfile, orgSummary] = await Promise.all([
            fetchMyProfile(session.access_token),
            fetchOrgSummary(session.access_token),
          ]);
          if (!active) return;
          setProfile(userProfile);
          setSummary(orgSummary);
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
              : "Failed to load dashboard data."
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

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 text-white">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-bold tracking-tight text-slate-900">
                  RiskLens
                </span>
                {profile && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                    <Building2 className="h-3 w-3" />
                    {profile.organisation_name}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500">
                Governance, Risk &amp; Compliance Console
              </p>
            </div>
          </div>

          {profile && (
            <div className="flex items-center gap-3">
              <div className="text-right">
                <p className="text-xs font-medium text-slate-900">
                  {profile.full_name || profile.email}
                </p>
                <p className="text-[11px] text-slate-500">{profile.email}</p>
              </div>
              <span className="rounded-full bg-slate-900 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-white">
                {profile.role}
              </span>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-8 px-6 py-8">
        {errorMessage && (
          <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span>{errorMessage}</span>
          </div>
        )}

        <section>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Organisation Overview
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Tenant-isolated metrics scoped strictly to your authenticated
            organisation.
          </p>

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-xs font-semibold uppercase tracking-wider">
                  Open Risks
                </span>
                <AlertTriangle className="h-4 w-4" />
              </div>
              <p className="mt-3 text-3xl font-bold text-slate-900">
                {summary?.open_risk_count ?? 0}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Populated in Phase 4–5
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
                {summary?.document_count ?? 0}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Populated in Phase 2
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-xs font-semibold uppercase tracking-wider">
                  Team Members
                </span>
                <Users className="h-4 w-4" />
              </div>
              <p className="mt-3 text-3xl font-bold text-slate-900">
                {summary?.member_count ?? 0}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Active users in organisation
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-xs font-semibold uppercase tracking-wider">
                  Audit Events
                </span>
                <History className="h-4 w-4" />
              </div>
              <p className="mt-3 text-3xl font-bold text-slate-900">
                {summary?.audit_event_count ?? 0}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Recorded in append-only log
              </p>
            </div>
          </div>
        </section>

        <BackendStatusCard />

        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
            Next Milestone: Phase 2 — Document Management
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            Your authentication, RBAC role enforcement, organisation isolation,
            and audit log foundation are active. Next, we will build secure PDF,
            DOCX, and TXT uploads with page-level text extraction and{" "}
            <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-xs">
              pgvector
            </code>{" "}
            embeddings.
          </p>
        </section>
      </main>
    </div>
  );
}
