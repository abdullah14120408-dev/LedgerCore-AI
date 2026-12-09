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
import { getPlan as getPlanConfig } from "../config/plans";

function formatDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}

export default function DashboardPage() {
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
        <h1 className="text-3xl font-bold">Dashboard</h1>
        <p className="mt-1 text-slate-600">
          Everything here is computed from your real saved data — nothing is
          made up. Current plan:{" "}
          <span className="font-semibold text-slate-900">{plan.name}</span>
        </p>
      </header>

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

      <section className="grid gap-6 md:grid-cols-3">
        <a
          href="/finance"
          className="rounded-2xl border border-slate-200 bg-white p-6 hover:border-slate-400"
        >
          <h2 className="font-semibold">Finance Workspace</h2>
          <p className="mt-1 text-sm text-slate-600">
            EMI, NPV / IRR, loans and investment tools.
          </p>
        </a>
        <a
          href="/accounting"
          className="rounded-2xl border border-slate-200 bg-white p-6 hover:border-slate-400"
        >
          <h2 className="font-semibold">Accounting Workspace</h2>
          <p className="mt-1 text-sm text-slate-600">
            Depreciation, journals, trial balance and statements.
          </p>
        </a>
        <a
          href="/economics"
          className="rounded-2xl border border-slate-200 bg-white p-6 hover:border-slate-400"
        >
          <h2 className="font-semibold">Economics Workspace</h2>
          <p className="mt-1 text-sm text-slate-600">
            Elasticity, GDP, inflation and market analysis.
          </p>
        </a>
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
