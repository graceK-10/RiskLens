import Link from "next/link";
import {
  ClipboardCheck,
  FileText,
  History,
  MessageSquareText,
  ShieldCheck,
} from "lucide-react";

import { BackendStatusCard } from "@/components/BackendStatusCard";

const upcomingModules = [
  {
    name: "Document Vault",
    phase: "Phase 2",
    description:
      "Securely upload PDF, DOCX, and TXT policies with page-level extraction and pgvector indexing.",
    icon: FileText,
  },
  {
    name: "AI Document Assistant",
    phase: "Phase 3",
    description:
      "Ask questions grounded in organisational policies with traceable document and page citations.",
    icon: MessageSquareText,
  },
  {
    name: "Risk Register & Scoring",
    phase: "Phase 4–5",
    description:
      "Deterministic backend inherent/residual risk scoring with mandatory human review and approval.",
    icon: ClipboardCheck,
  },
  {
    name: "Audit Trail",
    phase: "Phase 5",
    description:
      "Append-only log tracking document access, AI findings, human approvals, and risk changes.",
    icon: History,
  },
];

export default function HomePage() {
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 text-white">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <span className="text-base font-bold tracking-tight text-slate-900">
                RiskLens
              </span>
              <span className="ml-2 text-xs font-medium text-slate-500">
                GRC Intelligence
              </span>
            </div>
          </div>

          <nav className="flex items-center gap-3">
            <span className="hidden rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700 sm:inline-block">
              Phase 1 · Foundation
            </span>
            <Link
              href="/login"
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Sign In
            </Link>
            <Link
              href="/dashboard"
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-slate-800"
            >
              Dashboard
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-8 px-6 py-10">
        <section className="space-y-3">
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">
            AI-Powered Risk Intelligence &amp; Governance
          </h1>
          <p className="max-w-3xl text-base leading-relaxed text-slate-600">
            RiskLens helps organisations analyse cybersecurity and compliance
            documentation using grounded Retrieval-Augmented Generation,
            deterministic backend risk scoring, and human-in-the-loop review
            workflows.
          </p>
        </section>

        <BackendStatusCard />

        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
              Platform Roadmap
            </h2>
            <span className="text-xs text-slate-500">
              Phase 1 Auth &amp; Database active — Phase 2 up next
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {upcomingModules.map((module) => {
              const Icon = module.icon;
              return (
                <div
                  key={module.name}
                  className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                        <Icon className="h-4 w-4" />
                      </div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        {module.name}
                      </h3>
                    </div>
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                      {module.phase}
                    </span>
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-slate-600">
                    {module.description}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}
