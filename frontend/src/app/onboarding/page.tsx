"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Building2, Loader2, LogOut, ShieldCheck } from "lucide-react";

import { ApiError, fetchMyProfile, onboardOrganisation } from "@/lib/api";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";

export default function OnboardingPage() {
  const router = useRouter();

  const [checking, setChecking] = useState(true);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string>("");
  const [organisationName, setOrganisationName] = useState("");
  const [industry, setIndustry] = useState("");
  const [fullName, setFullName] = useState("");
  const [submitting, setSubmitting] = useState(false);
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
          await fetchMyProfile(session.access_token);
          if (active) {
            router.replace("/dashboard");
          }
        } catch (error) {
          if (!active) return;
          if (error instanceof ApiError && error.status === 403) {
            setAccessToken(session.access_token);
            setUserEmail(session.user.email ?? "");
            setChecking(false);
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
              : "Unable to verify onboarding status."
          );
          setAccessToken(session.access_token);
          setUserEmail(session.user.email ?? "");
          setChecking(false);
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

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!accessToken) return;

    setSubmitting(true);
    setErrorMessage(null);

    try {
      await onboardOrganisation(accessToken, {
        organisation_name: organisationName.trim(),
        industry: industry.trim() || undefined,
        full_name: fullName.trim() || undefined,
      });
      router.push("/dashboard");
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Failed to create organisation."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    await getSupabaseClient().auth.signOut();
    router.replace("/login");
  };

  if (checking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="flex items-center gap-2 text-sm text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin" />
          Checking account status...
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-12">
      <div className="w-full max-w-lg space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 text-white">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <span className="text-lg font-bold text-slate-900">RiskLens</span>
          </div>

          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-semibold text-slate-900">
                Set Up Your Organisation
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                Signed in as{" "}
                <span className="font-medium text-slate-900">{userEmail}</span>.
                Create your isolated RiskLens workspace to continue.
              </p>
            </div>
          </div>

          {errorMessage && (
            <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <span>{errorMessage}</span>
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="organisationName"
                className="block text-sm font-medium text-slate-700"
              >
                Organisation Name *
              </label>
              <input
                id="organisationName"
                type="text"
                required
                minLength={2}
                maxLength={255}
                value={organisationName}
                onChange={(e) => setOrganisationName(e.target.value)}
                placeholder="e.g. Acme Financial Services"
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="industry"
                className="block text-sm font-medium text-slate-700"
              >
                Industry (Optional)
              </label>
              <input
                id="industry"
                type="text"
                maxLength={120}
                value={industry}
                onChange={(e) => setIndustry(e.target.value)}
                placeholder="e.g. FinTech, Banking, Healthcare"
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="fullName"
                className="block text-sm font-medium text-slate-700"
              >
                Your Full Name (Optional)
              </label>
              <input
                id="fullName"
                type="text"
                maxLength={255}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Grace Kipa"
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              Create Organisation &amp; Enter Dashboard
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
