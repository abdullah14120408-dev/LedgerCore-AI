"use client";

import { useEffect, useState } from "react";
import {
  getCalculations,
  getDocuments,
  getPlan,
  getProfile,
  getReports,
} from "../../lib/store";
import { getUsage } from "../../lib/usage";
import { getPlan as getPlanConfig } from "../../config/plans";

export default function AdminPage() {
  const [role, setRole] = useState("");
  const [calcCount, setCalcCount] = useState(0);
  const [docCount, setDocCount] = useState(0);
  const [reportCount, setReportCount] = useState(0);
  const [planId, setPlanId] = useState("FREE");
  const [aiUsed, setAiUsed] = useState(0);
  const [docsUsed, setDocsUsed] = useState(0);
  const [workflowsUsed, setWorkflowsUsed] = useState(0);

  useEffect(() => {
    setRole(getProfile().role);
    setCalcCount(getCalculations().length);
    setDocCount(getDocuments().length);
    setReportCount(getReports().length);
    setPlanId(getPlan());
    setAiUsed(getUsage("aiRequests"));
    setDocsUsed(getUsage("documents"));
    setWorkflowsUsed(getUsage("workflows"));
  }, []);

  const isAdmin = role === "Admin" || role === "Org Owner";
  const plan = getPlanConfig(planId);

  if (!isAdmin) {
    return (
      <div className="space-y-6">
        <header>
          <h1 className="text-3xl font-bold">Admin</h1>
        </header>
        <div className="rounded-2xl border border-slate-200 bg-white p-6">
          <p className="text-sm text-slate-600">
            Admin access requires Admin or Org Owner role. Your current role
            is <span className="font-semibold text-slate-900">{role || "—"}</span>.
          </p>
          <p className="mt-2 text-sm text-slate-600">
            Change your role in{" "}
            <a href="/settings" className="font-medium underline">
              Settings
            </a>{" "}
            if you are authorised to do so.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-bold">Admin</h1>
        <p className="mt-1 text-slate-600">
          Organisation overview for {role} — counts only, no personal data.
        </p>
      </header>

      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          { label: "Saved calculations", value: calcCount },
          { label: "Documents", value: docCount },
          { label: "Reports", value: reportCount },
          { label: "AI requests this month", value: aiUsed },
        ].map((s) => (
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
            AI requests: {aiUsed} / {plan.limits.aiRequestsPerMonth} (
            {plan.name} plan)
          </li>
          <li>
            Documents: {docsUsed} / {plan.limits.documentsPerMonth}
          </li>
          <li>
            Workflows: {workflowsUsed} / {plan.limits.workflowsPerMonth}
          </li>
        </ul>
      </section>

      <p className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
        Privacy note: user documents are never listed here. This page shows
        aggregate counts only — document contents and names stay private to
        their owner.
      </p>
    </div>
  );
}
