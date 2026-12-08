"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Download,
  FileBarChart2,
  FileSpreadsheet,
  Loader2,
  Printer,
} from "lucide-react";

import { AppNavbar } from "@/components/AppNavbar";
import {
  ApiError,
  downloadRiskRegisterCsv,
  fetchMyProfile,
  generateRiskSummaryReport,
} from "@/lib/api";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import type { RiskSummaryReport, UserProfile } from "@/types/api";

export default function ReportsPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [includeClosed, setIncludeClosed] = useState(false);

  const [generating, setGenerating] = useState(false);
  const [downloadingCsv, setDownloadingCsv] = useState(false);
  const [report, setReport] = useState<RiskSummaryReport | null>(null);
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
          const userProfile = await fetchMyProfile(session.access_token);
          if (!active) return;
          setAccessToken(session.access_token);
          setProfile(userProfile);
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
            error instanceof Error ? error.message : "Failed to load Reports."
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

  const handleGenerate = async () => {
    if (!accessToken || generating) return;
    setGenerating(true);
    setErrorMessage(null);
    try {
      const result = await generateRiskSummaryReport(
        accessToken,
        includeClosed
      );
      setReport(result);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Failed to generate report."
      );
    } finally {
      setGenerating(false);
    }
  };

  const handleDownloadCsv = async () => {
    if (!accessToken || downloadingCsv) return;
    setDownloadingCsv(true);
    setErrorMessage(null);
    try {
      const csvText = await downloadRiskRegisterCsv(accessToken);
      const blob = new Blob([csvText], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "risklens-risk-register.csv";
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Failed to export CSV."
      );
    } finally {
      setDownloadingCsv(false);
    }
  };

  const handleDownloadMarkdown = () => {
    if (!report) return;
    const blob = new Blob([report.markdown_report], {
      type: "text/markdown;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "risklens-risk-report.md";
    link.click();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="flex items-center gap-2 text-sm text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading Reports...
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <AppNavbar profile={profile} onSignOut={handleSignOut} />

      <main className="mx-auto max-w-5xl space-y-6 px-6 py-8">
        <div className="flex flex-wrap items-center justify-between gap-4 print:hidden">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              GRC Reports &amp; Exports
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Generate executive risk assessment summaries grounded strictly in
              approved Risk Register records and export data.
            </p>
          </div>
        </div>

        {errorMessage && (
          <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900 print:hidden">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span>{errorMessage}</span>
          </div>
        )}

        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={includeClosed}
                onChange={(e) => setIncludeClosed(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300"
              />
              Include closed risks in executive summary
            </label>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => void handleDownloadCsv()}
                disabled={downloadingCsv}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                {downloadingCsv ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                )}
                Export Register CSV
              </button>

              <button
                type="button"
                onClick={() => void handleGenerate()}
                disabled={generating}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {generating ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FileBarChart2 className="h-3.5 w-3.5" />
                )}
                {generating
                  ? "Generating Summary..."
                  : "Generate Executive Report"}
              </button>
            </div>
          </div>
        </section>

        {report && (
          <article className="space-y-6 rounded-xl border border-slate-200 bg-white p-8 shadow-sm print:border-0 print:p-0 print:shadow-none">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <h2 className="text-xl font-bold text-slate-900">
                  Risk Assessment Summary — {report.organisation_name}
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Generated {new Date(report.generated_at).toLocaleString()} ·{" "}
                  {report.total_risks_included} risk(s) ·{" "}
                  {report.open_actions_count} open mitigation action(s)
                </p>
              </div>

              <div className="flex items-center gap-2 print:hidden">
                <button
                  type="button"
                  onClick={handleDownloadMarkdown}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download .md
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print / PDF
                </button>
              </div>
            </div>

            <section className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Executive Summary
              </h3>
              <p className="text-sm leading-relaxed text-slate-800">
                {report.executive_summary}
              </p>
            </section>

            {report.key_findings.length > 0 && (
              <section className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Key Findings
                </h3>
                <ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-700">
                  {report.key_findings.map((finding, idx) => (
                    <li key={idx}>{finding}</li>
                  ))}
                </ul>
              </section>
            )}

            {report.priority_recommendations.length > 0 && (
              <section className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Priority Recommendations
                </h3>
                <ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-700">
                  {report.priority_recommendations.map((rec, idx) => (
                    <li key={idx}>{rec}</li>
                  ))}
                </ul>
              </section>
            )}

            <section className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Outstanding Actions
              </h3>
              <p className="text-sm text-slate-700">
                {report.outstanding_actions_summary}
              </p>
            </section>

            {report.references.length > 0 && (
              <section className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Supporting Document References
                </h3>
                <ul className="space-y-1 text-xs text-slate-600">
                  {report.references.map((ref, idx) => (
                    <li key={idx}>
                      <span className="font-medium text-slate-900">
                        {ref.filename}
                      </span>
                      {ref.page_number !== null && ` · Page ${ref.page_number}`}
                      {ref.section_heading && ` · ${ref.section_heading}`}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </article>
        )}
      </main>
    </div>
  );
}
