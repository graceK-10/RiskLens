"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  FileText,
  History,
  Loader2,
  Users,
} from "lucide-react";

import { AppNavbar } from "@/components/AppNavbar";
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
      <AppNavbar profile={profile} onSignOut={handleSignOut} />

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
                  Documents
                </span>
                <FileText className="h-4 w-4" />
              </div>
              <p className="mt-3 text-3xl font-bold text-slate-900">
                {summary?.document_count ?? 0}
              </p>
              <Link
                href="/documents"
                className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-900 hover:underline"
              >
                Open Document Vault
                <ArrowRight className="h-3 w-3" />
              </Link>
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
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
                Document Vault Active · Phase 2
              </h2>
              <p className="mt-2 text-sm text-slate-600">
                Upload PDF, DOCX, and TXT policies for page-level extraction and{" "}
                <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-xs">
                  pgvector
                </code>{" "}
                semantic indexing.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/documents"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
              >
                Open Document Vault
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link
                href="/assistant"
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white transition hover:bg-slate-800"
              >
                Open AI Assistant
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
