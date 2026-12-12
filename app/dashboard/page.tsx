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
} from "../../lib/store";
import { getUsage } from "../../lib/usage";
import { getPlan as getPlanConfig } from "../../config/plans";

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
  const [guideDismissed, setGuideDismissed] = useState(true);

  useEffect(() => {
    setCalculations(getCalculations());
    setDocuments(getDocuments());
    setReports(getReports());
    setActivity(getActivity());
    setAiUsed(getUsage("aiRequests"));
    setDocsUsed(getUsage("documents"));
    setWorkflowsUsed(getUsage("workflows"));
    setPlanId(getPlan());
    try { setGuideDismissed(localStorage.getItem("lc.guideDismissed") === "1"); } catch { setGuideDismissed(false); }
  }, []);

  const plan = getPlanConfig(planId);
  const stats = [
    { label: "Saved calculations", value: calculations.length, bar: "border-t-2 border-t-[#1d4e79]" },
    { label: "Documents", value: documents.length, bar: "border-t-2 border-t-[#14532d]" },
    { label: "Reports", value: reports.length, bar: "border-t-2 border-t-[#4c1d95]" },
    { label: "Activity entries", value: activity.length, bar: "border-t-2 border-t-[#0a0a0f]" },
  ];

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-3xl font-extrabold text-[#0a0a0f] dark:text-slate-100">Dashboard</h1>
        <p className="mt-1 text-slate-600">
          Everything here is computed from your real saved data — nothing is
          made up. Current plan:{" "}
          <span className="font-semibold text-slate-900">{plan.name}</span>
        </p>
        <a
          href="/billing"
          className="mt-4 inline-block rounded-full bg-[#0a0a0f] px-5 py-2 text-sm font-semibold text-white shadow-md shadow-black/30 transition hover:-translate-y-px hover:bg-[#1c1c22]"
        >
          Subscription and Billing — view plans and upgrade
        </a>
      </header>

      {!guideDismissed && (
        <section className="rounded-2xl border border-[#0f6cbd]/30 bg-gradient-to-br from-[#0a0a0f] to-[#123a68] p-6 text-white shadow-lg">
          <div className="flex items-start justify-between gap-4">
            <h2 className="text-lg font-bold">Getting started with LedgerCore AI</h2>
            <button
              type="button"
              aria-label="Dismiss guide"
              className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold hover:bg-white/20 focus:outline-none focus:ring-2 focus:ring-white/60"
              onClick={() => { setGuideDismissed(true); try { localStorage.setItem("lc.guideDismissed", "1"); } catch { /* ignore */ } }}
            >
              Dismiss
            </button>
          </div>
          <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm text-slate-200">
            <li>Open a workspace — Finance, Accounting or Economics — and pick a tool.</li>
            <li>Upload your document (PDF, scanned PDF, image, Excel, Word or CSV), or press <strong>Try a sample</strong> to see it work instantly.</li>
            <li>Values fill in automatically. Check them, then run the tool.</li>
            <li>Press <strong>Save result</strong>, then export it as PDF, Excel or CSV — or print it.</li>
            <li>Everything you save is in <a href="/reports" className="font-semibold text-white underline">Reports &amp; Saved History</a>.</li>
          </ol>
          <div className="mt-4 flex flex-wrap gap-2">
            <a href="/finance" className="rounded-lg bg-[#1d4e79] px-5 py-2.5 text-sm font-bold text-white shadow-md shadow-black/30 ring-1 ring-white/30 transition hover:bg-[#25679e] focus:outline-none focus:ring-2 focus:ring-white">Open Finance</a>
            <a href="/accounting" className="rounded-lg bg-[#14532d] px-5 py-2.5 text-sm font-bold text-white shadow-md shadow-black/30 ring-1 ring-white/30 transition hover:bg-[#166534] focus:outline-none focus:ring-2 focus:ring-white">Open Accounting</a>
            <a href="/economics" className="rounded-lg bg-[#4c1d95] px-5 py-2.5 text-sm font-bold text-white shadow-md shadow-black/30 ring-1 ring-white/30 transition hover:bg-[#5b21b6] focus:outline-none focus:ring-2 focus:ring-white">Open Economics</a>
          </div>
        </section>
      )}

      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {stats.map((s) => (
          <div
            key={s.label}
            className={`rounded-2xl border border-slate-200/90 bg-white shadow-[0_4px_20px_rgba(10,10,15,0.08)] transition hover:-translate-y-0.5 hover:shadow-[0_10px_28px_rgba(10,10,15,0.12)] p-5 ${s.bar}`}
          >
            <p className="text-3xl font-bold tracking-tight tabular-nums text-[#0a0a0f] dark:text-slate-100">{s.value}</p>
            <p className="mt-1 text-sm font-medium text-slate-500">{s.label}</p>
          </div>
        ))}
      </section>

      <section className="rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_12px_rgba(11,31,58,0.07)] p-6">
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
        <div className="rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_12px_rgba(11,31,58,0.07)] p-6">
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
        <div className="rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_12px_rgba(11,31,58,0.07)] p-6">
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

      <section className="rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_12px_rgba(11,31,58,0.07)] p-6">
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
        <section className="rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_12px_rgba(11,31,58,0.07)] p-6">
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
