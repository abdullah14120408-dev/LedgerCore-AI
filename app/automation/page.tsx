"use client";

import { useState } from "react";
import { logActivity } from "../../lib/store";
import { checkUsage, incrementUsage } from "../../lib/usage";

type WorkflowStatus = "idle" | "running" | "awaiting-approval" | "done";
type WorkflowDef = {
  id: string;
  name: string;
  description: string;
  steps: string[];
  finalStep: string;
};

const WORKFLOWS: WorkflowDef[] = [
  {
    id: "document-kpi-report",
    name: "Document → Extraction → KPI → Report",
    description:
      "Extract figures from a document, calculate KPIs, then generate a report.",
    steps: ["Extract figures from document", "Calculate KPIs"],
    finalStep: "Generate report",
  },
  {
    id: "invoice-validation-review",
    name: "Invoice → Extraction → Validation → Review",
    description:
      "Extract invoice lines, validate totals, then prepare a review pack.",
    steps: ["Extract invoice lines", "Validate totals"],
    finalStep: "Prepare review pack",
  },
];

type LogEntry = { id: string; workflow: string; text: string; time: string };

const delay = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

export default function AutomationPage() {
  const [status, setStatus] = useState<Record<string, WorkflowStatus>>({});
  const [completedSteps, setCompletedSteps] = useState<Record<string, number>>(
    {}
  );
  const [log, setLog] = useState<LogEntry[]>([]);
  const [error, setError] = useState<string | null>(null);

  function addLog(workflow: string, text: string) {
    const entry: LogEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      workflow,
      text,
      time: new Date().toISOString(),
    };
    setLog((prev) => [entry, ...prev]);
  }

  async function runWorkflow(wf: WorkflowDef) {
    setError(null);
    const check = checkUsage("workflows");
    if (!check.allowed) {
      setError(
        `Workflow limit reached for your ${check.plan} plan (${check.used}/${check.limit} this month). Upgrade on the Billing page to run more.`
      );
      return;
    }
    incrementUsage("workflows");
    setStatus((prev) => ({ ...prev, [wf.id]: "running" }));
    setCompletedSteps((prev) => ({ ...prev, [wf.id]: 0 }));
    addLog(wf.name, "Workflow started.");
    logActivity(`Workflow started: ${wf.name}`);
    for (let i = 0; i < wf.steps.length; i++) {
      await delay(700);
      setCompletedSteps((prev) => ({ ...prev, [wf.id]: i + 1 }));
      addLog(wf.name, `Step done: ${wf.steps[i]}.`);
    }
    // Human approval is required before the final consequential step.
    setStatus((prev) => ({ ...prev, [wf.id]: "awaiting-approval" }));
    addLog(
      wf.name,
      `Awaiting human approval before the final step: ${wf.finalStep}.`
    );
  }

  async function approveWorkflow(wf: WorkflowDef) {
    setStatus((prev) => ({ ...prev, [wf.id]: "running" }));
    addLog(wf.name, `Approved by user. Running final step: ${wf.finalStep}.`);
    await delay(700);
    setCompletedSteps((prev) => ({
      ...prev,
      [wf.id]: wf.steps.length + 1,
    }));
    setStatus((prev) => ({ ...prev, [wf.id]: "done" }));
    addLog(wf.name, `Final step done: ${wf.finalStep}. Workflow complete.`);
    logActivity(`Workflow completed: ${wf.name}`);
  }

  function statusLabel(s: WorkflowStatus | undefined): string {
    switch (s) {
      case "running":
        return "Running";
      case "awaiting-approval":
        return "Needs approval";
      case "done":
        return "Done";
      default:
        return "Idle";
    }
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-bold">Automation Center</h1>
        <p className="mt-1 text-slate-600">
          Run predefined workflows. Every run counts against your monthly
          workflow limit, and the final step always waits for your approval —
          nothing consequential runs on its own.
        </p>
      </header>

      {error && (
        <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </p>
      )}

      <div className="grid gap-6 md:grid-cols-2">
        {WORKFLOWS.map((wf) => {
          const s = status[wf.id] ?? "idle";
          const done = completedSteps[wf.id] ?? 0;
          const allSteps = [...wf.steps, wf.finalStep];
          return (
            <div
              key={wf.id}
              className="rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_12px_rgba(11,31,58,0.07)] p-6"
            >
              <div className="flex items-start justify-between gap-3">
                <h2 className="font-semibold">{wf.name}</h2>
                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
                  {statusLabel(s)}
                </span>
              </div>
              <p className="mt-1 text-sm text-slate-600">{wf.description}</p>
              <ol className="mt-4 space-y-2 text-sm">
                {allSteps.map((step, i) => (
                  <li key={step} className="flex items-center gap-2">
                    <span
                      className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-xs font-bold ${
                        i < done
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {i + 1}
                    </span>
                    <span className={i < done ? "text-slate-900" : "text-slate-500"}>
                      {step}
                      {i === allSteps.length - 1 && " (requires approval)"}
                    </span>
                  </li>
                ))}
              </ol>
              <div className="mt-5 flex gap-2">
                <button
                  type="button"
                  onClick={() => void runWorkflow(wf)}
                  disabled={s === "running" || s === "awaiting-approval"}
                  className="rounded-xl bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"
                >
                  Run
                </button>
                {s === "awaiting-approval" && (
                  <button
                    type="button"
                    onClick={() => void approveWorkflow(wf)}
                    className="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white"
                  >
                    Approve final step
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <section className="rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_12px_rgba(11,31,58,0.07)] p-6">
        <h2 className="font-semibold">Workflow execution log</h2>
        {log.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">
            No workflow runs yet. Run a workflow above and each step will be
            logged here.
          </p>
        ) : (
          <ul className="mt-3 space-y-2 text-sm">
            {log.map((entry) => (
              <li key={entry.id} className="border-b border-slate-100 pb-2">
                <span className="font-medium">{entry.workflow}</span> —{" "}
                {entry.text}
                <span className="block text-xs text-slate-400">
                  {new Date(entry.time).toLocaleString()}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
