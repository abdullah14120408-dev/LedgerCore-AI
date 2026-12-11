"use client";

// Post-login subscription plan selection phase. Every login path
// (email/password, register with immediate session, Google OAuth via
// /auth/callback) lands here first, like a popup page: the user picks
// Free or a paid plan before entering the software. Free/skip goes
// straight to the Workspace home; paid plans start the same Paddle
// checkout as the billing page (shared usePaddleCheckout hook), and
// the plan is unlocked only by the Paddle webhook. Users are never
// trapped: "Continue with Free for now" is always available.
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { PLANS, type Plan } from "../../config/plans";
import { getPlan, logActivity, setPlan } from "../../lib/store";
import { usePaddleCheckout } from "../../components/use-paddle-checkout";

export default function ChoosePlanPage() {
  const router = useRouter();
  const [planId, setPlanId] = useState("FREE");
  const { notice, busy, paddleReady, checkoutPaddle } = usePaddleCheckout();

  useEffect(() => {
    setPlanId(getPlan());
    // Server plan (webhook-recorded subscription) wins over the local
    // value, same read as the billing page: /api/usage plan name is
    // e.g. "Pro"/"Business"/"Free".
    fetch("/api/usage")
      .then((r) => r.json())
      .then(
        (data: {
          source?: string;
          usage?: Record<string, { plan?: string } | null>;
        }) => {
          if (data.source !== "supabase" || !data.usage) return;
          const name = (data.usage.aiRequests?.plan ?? "").toLowerCase();
          const serverPlanId =
            name === "pro"
              ? "PRO"
              : name === "business"
                ? "BUSINESS"
                : name === "free"
                  ? "FREE"
                  : null;
          if (serverPlanId) {
            setPlanId(serverPlanId);
            setPlan(serverPlanId);
          }
        }
      )
      .catch(() => {
        // Keep the local plan label; selection below still works.
      });
  }, []);

  const plans: Plan[] = Object.values(PLANS);

  function continueFree() {
    if (planId === "FREE") {
      setPlan("FREE");
      logActivity("Plan selected at login: Free (no payment processed)");
    }
    router.push("/");
  }

  function selectPlan(plan: Plan) {
    if (plan.id === planId) {
      // Already on this plan — just enter the software.
      router.push("/");
      return;
    }
    if (plan.id === "FREE") {
      continueFree();
      return;
    }
    void checkoutPaddle(plan.id);
  }

  function priceLabel(plan: Plan): string {
    return plan.priceMonthlyUsd === null
      ? "Contact sales"
      : plan.priceMonthlyUsd === 0
        ? "Free"
        : `$${plan.priceMonthlyUsd}/month`;
  }

  return (
    <div className="mx-auto flex min-h-[70vh] w-full max-w-5xl flex-col items-center justify-center py-8">
      <header className="text-center">
        <h1 className="text-3xl font-bold">Choose your plan</h1>
        <p className="mx-auto mt-2 max-w-2xl text-slate-600">
          Select Free to start right away, or subscribe to Pro or Business
          for higher limits. Paid plans are charged through Paddle; you
          can change your plan any time from Subscription and Billing.
        </p>
      </header>

      {notice && (
        <p className="mt-6 w-full rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          {notice}
        </p>
      )}

      <div className="mt-8 grid w-full gap-6 md:grid-cols-3">
        {plans.map((plan) => {
          const isCurrent = plan.id === planId;
          return (
            <div
              key={plan.id}
              className={`rounded-2xl border bg-white p-6 shadow-sm ${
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
                disabled={busy || (plan.id !== "FREE" && !isCurrent && !paddleReady)}
                className="mt-5 w-full rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white disabled:opacity-40"
              >
                {isCurrent
                  ? `Continue with ${plan.name}`
                  : plan.id === "FREE"
                    ? "Continue with Free"
                    : paddleReady
                      ? `Subscribe to ${plan.name}`
                      : "Paddle not configured — set the client token"}
              </button>
            </div>
          );
        })}
      </div>

      <button
        type="button"
        onClick={continueFree}
        disabled={busy}
        className="mt-8 text-sm font-medium text-slate-600 underline disabled:opacity-40"
      >
        Continue with Free for now
      </button>
    </div>
  );
}
