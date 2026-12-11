"use client";

import { useEffect, useState } from "react";
import {
  getActivity,
  getCalculations,
  getDocuments,
  getPlan,
  getReports,
  type ActivityItem,
  type DocRecord,
  type ReportRecord,
  type SavedCalculation,
} from "../lib/store";
import { getUsage } from "../lib/usage";
import { supabase } from "../lib/supabase";
import { getPlan as getPlanConfig } from "../config/plans";

function formatDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}

type AuthState = "loading" | "signed-out" | "signed-in" | "demo";

const WORKSPACES = [
  {
    href: "/finance",
    title: "Finance",
    desc: "10 tools — EMI, NPV / IRR, loans, forecasting and investment analysis.",
  },
  {
    href: "/accounting",
    title: "Accounting",
    desc: "8 tools — depreciation, journals, reconciliation, statements and tax.",
  },
  {
    href: "/economics",
    title: "Economics",
    desc: "5 tools — elasticity, GDP, inflation and market analysis.",
  },
];

function LandingScreen() {
  return (
    <div className="flex min-h-[70vh] flex-col items-center justify-center text-center">
      <h1 className="text-4xl font-bold text-slate-900">LedgerCore AI</h1>
      <p className="mt-3 max-w-md text-slate-600">
        Finance, accounting and economics tools for professionals. Sign in to
        continue, or create an account to get started.
      </p>
      <div className="mt-8 flex flex-col gap-4 sm:flex-row">
        <a
          href="/auth/login"
          className="rounded-2xl bg-slate-900 px-10 py-4 text-lg font-semibold text-white hover:bg-slate-700"
        >
          Sign in
        </a>
        <a
          href="/auth/register"
          className="rounded-2xl border-2 border-slate-900 bg-white px-10 py-4 text-lg font-semibold text-slate-900 hover:bg-slate-100"
        >
          Sign up
        </a>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const [authState, setAuthState] = useState<AuthState>(
    supabase ? "loading" : "demo",
  );

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    void supabase.auth.getSession().then(({ data }) => {
      if (!cancelled) {
        setAuthState(data.session ? "signed-in" : "signed-out");
      }
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setAuthState(session ? "signed-in" : "signed-out");
    });
    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, []);

  const [calculations, setCalculations] = useState<SavedCalculation[]>([]);
  const [documents, setDocuments] = useState<DocRecord[]>([]);
  const [reports, setReports] = useState<ReportRecord[]>([]);
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [aiUsed, setAiUsed] = useState(0);
  const [docsUsed, setDocsUsed] = useState(0);
  const [workflowsUsed, setWorkflowsUsed] = useState(0);
  const [planId, setPlanId] = useState("FREE");

  useEffect(() => {
    setCalculations(getCalculations());
    setDocuments(getDocuments());
    setReports(getReports());
    setActivity(getActivity());
    setAiUsed(getUsage("aiRequests"));
    setDocsUsed(getUsage("documents"));
    setWorkflowsUsed(getUsage("workflows"));
    setPlanId(getPlan());
  }, []);

  if (authState === "loading") {
    return (
      <div className="flex min-h-[70vh] items-center justify-center">
        <p className="text-slate-500">Loading…</p>
      </div>
    );
  }

  if (authState === "signed-out") {
    return <LandingScreen />;
  }

  const plan = getPlanConfig(planId);
  const stats = [
    { label: "Saved calculations", value: calculations.length },
    { label: "Documents", value: documents.length },
    { label: "Reports", value: reports.length },
    { label: "Activity entries", value: activity.length },
  ];

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-3xl font-bold">Workspace</h1>
        <p className="mt-1 text-slate-600">
          Everything here is computed from your real saved data — nothing is
          made up. Current plan:{" "}
          <span className="font-semibold text-slate-900">{plan.name}</span>
        </p>
      </header>

      <section className="grid gap-6 md:grid-cols-3">
        {WORKSPACES.map((w) => (
          <a
            key={w.href}
            href={w.href}
            className="rounded-3xl border-2 border-slate-200 bg-white p-10 text-center shadow-sm transition hover:border-slate-900 hover:shadow-md"
          >
            <span className="block text-3xl font-bold text-slate-900">
              {w.title}
            </span>
            <span className="mt-3 block text-sm leading-relaxed text-slate-600">
              {w.desc}
            </span>
            <span className="mt-5 inline-block rounded-full bg-slate-900 px-5 py-2 text-sm font-semibold text-white">
              Open {w.title}
            </span>
          </a>
        ))}
      </section>

      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {stats.map((s) => (
          <div
            key={s.label}
            className="rounded-2xl border border-slate-200 bg-white p-5"
          >
            <p className="text-3xl font-bold">{s.value}</p>
            <p className="mt-1 text-sm text-slate-500">{s.label}</p>
          </div>
        ))}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="font-semibold">Usage this month</h2>
        <ul className="mt-3 space-y-2 text-sm text-slate-600">
          <li>
            AI requests: {aiUsed} / {plan.limits.aiRequestsPerMonth}
          </li>
          <li>
            Documents: {docsUsed} / {plan.limits.documentsPerMonth}
          </li>
          <li>
            Workflows: {workflowsUsed} / {plan.limits.workflowsPerMonth}
          </li>
        </ul>
        <p className="mt-3 text-xs text-slate-400">
          Limits come from your {plan.name} plan. See{" "}
          <a href="/billing" className="text-slate-700 underline">
            Subscription and Billing
          </a>{" "}
          to change plans.
        </p>
      </section>

      <section className="grid gap-6 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="font-semibold">Recent tools</h2>
          {calculations.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">
              No calculations saved yet. Run a tool in one of the workspaces
              and it will appear here.
            </p>
          ) : (
            <ul className="mt-3 space-y-2 text-sm">
              {calculations.slice(0, 5).map((c) => (
                <li key={c.id} className="border-b border-slate-100 pb-2">
                  <span className="font-medium">{c.title}</span>
                  <span className="text-slate-500"> — {c.tool}</span>
                  <span className="block text-xs text-slate-400">
                    {formatDate(c.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="font-semibold">Recent documents</h2>
          {documents.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">
              No documents uploaded yet. Add one from{" "}
              <a href="/documents" className="underline">
                My Documents
              </a>
              .
            </p>
          ) : (
            <ul className="mt-3 space-y-2 text-sm">
              {documents.slice(0, 5).map((d) => (
                <li key={d.id} className="border-b border-slate-100 pb-2">
                  <span className="font-medium">{d.name}</span>
                  <span className="text-slate-500">
                    {" "}
                    — {d.type} · {d.status}
                  </span>
                  <span className="block text-xs text-slate-400">
                    {formatDate(d.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="font-semibold">Recent activity</h2>
        {activity.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">
            No activity yet. Your actions will be listed here as you use the
            app.
          </p>
        ) : (
          <ul className="mt-3 space-y-2 text-sm">
            {activity.slice(0, 8).map((a) => (
              <li key={a.id} className="border-b border-slate-100 pb-2">
                {a.text}
                <span className="block text-xs text-slate-400">
                  {formatDate(a.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
        <a
          href="/activity"
          className="mt-4 inline-block text-sm font-medium text-slate-700 underline"
        >
          View full activity history
        </a>
      </section>

      {reports.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="font-semibold">Recent reports</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {reports.slice(0, 5).map((r) => (
              <li key={r.id} className="border-b border-slate-100 pb-2">
                <span className="font-medium">{r.title}</span>
                <span className="text-slate-500"> — {r.kind}</span>
                <span className="block text-xs text-slate-400">
                  {formatDate(r.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
