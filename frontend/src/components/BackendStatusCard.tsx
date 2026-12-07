"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Loader2, RefreshCw, ServerCrash } from "lucide-react";

import { API_BASE_URL, fetchApiHealth } from "@/lib/api";
import type { HealthResponse } from "@/types/api";

type ConnectionState = "checking" | "connected" | "disconnected";

export function BackendStatusCard() {
  const [state, setState] = useState<ConnectionState>("checking");
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const runHealthCheck = useCallback(async () => {
    try {
      const data = await fetchApiHealth();
      setHealth(data);
      setErrorMessage(null);
      setState("connected");
    } catch (error) {
      setHealth(null);
      setState("disconnected");
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Unable to reach the FastAPI backend."
      );
    }
  }, []);

  const handleRecheck = () => {
    setState("checking");
    setErrorMessage(null);
    void runHealthCheck();
  };

  useEffect(() => {
    let active = true;

    fetchApiHealth()
      .then((data) => {
        if (!active) return;
        setHealth(data);
        setErrorMessage(null);
        setState("connected");
      })
      .catch((error: unknown) => {
        if (!active) return;
        setHealth(null);
        setState("disconnected");
        setErrorMessage(
          error instanceof Error
            ? error.message
            : "Unable to reach the FastAPI backend."
        );
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            API Connectivity
          </p>
          <h2 className="mt-1 text-lg font-semibold text-slate-900">
            FastAPI Backend Status
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Endpoint:{" "}
            <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-800">
              {API_BASE_URL}/api/v1/health
            </code>
          </p>
        </div>

        <div className="flex items-center gap-3">
          {state === "checking" && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-700 ring-1 ring-inset ring-amber-600/20">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Checking...
            </span>
          )}
          {state === "connected" && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Connected
            </span>
          )}
          {state === "disconnected" && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-1 text-xs font-medium text-rose-700 ring-1 ring-inset ring-rose-600/20">
              <ServerCrash className="h-3.5 w-3.5" />
              Disconnected
            </span>
          )}

          <button
            type="button"
            onClick={handleRecheck}
            disabled={state === "checking"}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Re-check
          </button>
        </div>
      </div>

      {state === "connected" && health && (
        <dl className="mt-5 grid grid-cols-1 gap-4 border-t border-slate-100 pt-5 sm:grid-cols-3">
          <div>
            <dt className="text-xs font-medium text-slate-500">Service</dt>
            <dd className="mt-1 text-sm font-semibold text-slate-900">
              {health.service}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500">Environment</dt>
            <dd className="mt-1 text-sm font-semibold text-slate-900">
              {health.environment}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500">Health</dt>
            <dd className="mt-1 font-mono text-sm font-semibold text-emerald-700">
              {health.status}
            </dd>
          </div>
        </dl>
      )}

      {state === "disconnected" && (
        <div className="mt-5 rounded-lg border border-rose-200 bg-rose-50/70 p-4 text-sm text-rose-900">
          <p className="font-medium">
            Could not connect to FastAPI ({errorMessage})
          </p>
          <p className="mt-1 text-xs text-rose-800">
            Start the backend server from{" "}
            <code className="rounded bg-rose-100 px-1 py-0.5 font-mono">
              c:\RiskLensAI\backend
            </code>{" "}
            using:{" "}
            <code className="rounded bg-rose-100 px-1 py-0.5 font-mono">
              .\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host
              127.0.0.1 --port 8000
            </code>
          </p>
        </div>
      )}
    </section>
  );
}
