"use client";

import { useEffect, useState } from "react";
import { getPlan, logActivity, setPlan } from "../../lib/store";
import { getUsage } from "../../lib/usage";
import { getPlan as getPlanConfig, PLANS, type Plan } from "../../config/plans";

export default function BillingPage() {
  const [planId, setPlanId] = useState("FREE");
  const [aiUsed, setAiUsed] = useState(0);
  const [docsUsed, setDocsUsed] = useState(0);
  const [workflowsUsed, setWorkflowsUsed] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    setPlanId(getPlan());
    setAiUsed(getUsage("aiRequests"));
    setDocsUsed(getUsage("documents"));
    setWorkflowsUsed(getUsage("workflows"));
  }, []);

  const currentPlan = getPlanConfig(planId);
  const plans: Plan[] = Object.values(PLANS);

  function selectPlan(plan: Plan) {
    setPlan(plan.id);
    setPlanId(plan.id);
    logActivity(`Plan changed to ${plan.name} (local selection — no payment processed)`);
    setNotice(
      `Plan set to ${plan.name}. This is a local plan selection only — Stripe checkout is NOT wired up and no payment was processed.`
    );
  }

  function priceLabel(plan: Plan): string {
    return plan.priceMonthlyUsd === null
      ? "Contact sales"
      : plan.priceMonthlyUsd === 0
        ? "Free"
        : `$${plan.priceMonthlyUsd}/month`;
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-bold">Subscription and Billing</h1>
        <p className="mt-1 text-slate-600">
          Choose a plan below. Selecting a plan only records your choice
          locally — Stripe checkout is NOT wired up and no payment is
          processed.
        </p>
      </header>

      {notice && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          {notice}
        </p>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="font-semibold">Usage this month</h2>
        <ul className="mt-3 space-y-2 text-sm text-slate-600">
          <li>
            AI requests: {aiUsed} / {currentPlan.limits.aiRequestsPerMonth}
          </li>
          <li>
            Documents: {docsUsed} / {currentPlan.limits.documentsPerMonth}
          </li>
          <li>
            Workflows: {workflowsUsed} / {currentPlan.limits.workflowsPerMonth}
          </li>
          <li>
            Storage: {currentPlan.limits.storageMb} MB included · Team
            members: {currentPlan.limits.teamMembers} · Saved projects:{" "}
            {currentPlan.limits.savedProjects}
          </li>
        </ul>
      </section>

      <div className="grid gap-6 md:grid-cols-3">
        {plans.map((plan) => {
          const isCurrent = plan.id === planId;
          return (
            <div
              key={plan.id}
              className={`rounded-2xl border bg-white p-6 ${
                isCurrent
                  ? "border-slate-900 ring-2 ring-slate-900"
                  : "border-slate-200"
              }`}
            >
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold">{plan.name}</h2>
                {isCurrent && (
                  <span className="rounded-full bg-slate-900 px-3 py-1 text-xs font-semibold text-white">
                    Current plan
                  </span>
                )}
              </div>
              <p className="mt-1 text-2xl font-bold">{priceLabel(plan)}</p>
              <ul className="mt-4 space-y-1 text-sm text-slate-600">
                <li>AI requests: {plan.limits.aiRequestsPerMonth}/month</li>
                <li>Documents: {plan.limits.documentsPerMonth}/month</li>
                <li>Storage: {plan.limits.storageMb} MB</li>
                <li>Workflows: {plan.limits.workflowsPerMonth}/month</li>
                <li>Team members: {plan.limits.teamMembers}</li>
                <li>Saved projects: {plan.limits.savedProjects}</li>
                {plan.features.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() => selectPlan(plan)}
                disabled={isCurrent}
                className="mt-5 w-full rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"
              >
                {isCurrent ? "Current plan" : `Select ${plan.name}`}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
