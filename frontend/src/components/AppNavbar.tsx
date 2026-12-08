"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Building2, LogOut, ShieldCheck } from "lucide-react";

import type { UserProfile } from "@/types/api";

interface AppNavbarProps {
  profile: UserProfile | null;
  onSignOut: () => Promise<void> | void;
}

const navItems = [
  { href: "/dashboard", label: "Overview" },
  { href: "/documents", label: "Documents" },
  { href: "/assistant", label: "AI Assistant" },
  { href: "/risks/review", label: "Risk Review" },
  { href: "/risks", label: "Risk Register" },
  { href: "/reports", label: "Reports" },
  { href: "/audit", label: "Audit Trail" },
];

export function AppNavbar({ profile, onSignOut }: AppNavbarProps) {
  const pathname = usePathname();

  return (
    <header className="border-b border-slate-200 bg-white print:hidden">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-4">
        <div className="flex flex-wrap items-center gap-6">
          <Link href="/dashboard" className="flex items-center gap-3">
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
          </Link>

          <nav className="flex flex-wrap items-center gap-1">
            {navItems.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? "bg-slate-900 text-white"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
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
              onClick={() => void onSignOut()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
