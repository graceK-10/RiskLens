"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, History, Loader2, RefreshCw } from "lucide-react";

import { AppNavbar } from "@/components/AppNavbar";
import { ApiError, fetchAuditLogs, fetchMyProfile } from "@/lib/api";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import type { AuditLogItem, UserProfile } from "@/types/api";

const RESOURCE_TYPES = [
  "organisation",
  "document",
  "conversation",
  "identified_risk",
  "risk_register",
  "risk_mitigation_action",
  "risk_report",
] as const;

export default function AuditTrailPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [resourceFilter, setResourceFilter] = useState<string>("");
  const [refreshing, setRefreshing] = useState(false);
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
          const [userProfile, auditList] = await Promise.all([
            fetchMyProfile(session.access_token),
            fetchAuditLogs(session.access_token, { limit: 100 }),
          ]);
          if (!active) return;
          setAccessToken(session.access_token);
          setProfile(userProfile);
          setLogs(auditList.items);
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
            error instanceof Error ? error.message : "Failed to load Audit Trail."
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

  const loadLogs = async (nextResource: string) => {
    if (!accessToken) return;
    setResourceFilter(nextResource);
    setRefreshing(true);
    setErrorMessage(null);
    try {
      const list = await fetchAuditLogs(accessToken, {
        resource_type: nextResource || undefined,
        limit: 100,
      });
      setLogs(list.items);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Failed to load audit logs."
      );
    } finally {
      setRefreshing(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="flex items-center gap-2 text-sm text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading Audit Trail...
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
              Audit Trail
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Append-only security and governance log for{" "}
              {profile?.organisation_name}.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={resourceFilter}
              onChange={(e) => void loadLogs(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
            >
              <option value="">All Resource Types</option>
              {RESOURCE_TYPES.map((rt) => (
                <option key={rt} value={rt}>
                  {rt}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void loadLogs(resourceFilter)}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
              />
              Refresh
            </button>
          </div>
        </div>

        {errorMessage && (
          <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span>{errorMessage}</span>
          </div>
        )}

        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          {logs.length === 0 ? (
            <div className="py-10 text-center">
              <History className="mx-auto h-8 w-8 text-slate-400" />
              <p className="mt-2 text-sm font-medium text-slate-700">
                No audit events matching filter
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="py-3 pr-4">Timestamp</th>
                    <th className="py-3 pr-4">Actor</th>
                    <th className="py-3 pr-4">Action</th>
                    <th className="py-3 pr-4">Resource</th>
                    <th className="py-3">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {logs.map((entry) => (
                    <tr key={entry.id} className="align-top hover:bg-slate-50/70">
                      <td className="whitespace-nowrap py-3 pr-4 text-slate-500">
                        {new Date(entry.created_at).toLocaleString()}
                      </td>
                      <td className="py-3 pr-4 font-medium text-slate-800">
                        {entry.actor_email || "System"}
                      </td>
                      <td className="py-3 pr-4">
                        <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-800">
                          {entry.action}
                        </span>
                      </td>
                      <td className="py-3 pr-4 text-slate-600">
                        {entry.resource_type}
                      </td>
                      <td className="py-3 font-mono text-[11px] text-slate-600">
                        {Object.keys(entry.details).length > 0
                          ? JSON.stringify(entry.details)
                          : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
