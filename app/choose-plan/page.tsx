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


const PLAN_STYLES: Record<string, { card: string; badge: string; button: string; price: string }> = {
  FREE: {
    card: "border-t-2 border-t-slate-400 bg-white",
    badge: "bg-slate-700 text-white",
    button: "bg-zinc-900 text-white shadow-black/20 hover:bg-zinc-800 dark:bg-slate-700 dark:hover:bg-slate-600",
    price: "text-zinc-900 dark:text-slate-100",
  },
  PRO: {
    card: "border-t-2 border-t-[#1d4e79] bg-white shadow-[0_10px_30px_rgba(10,10,15,0.10)]",
    badge: "bg-[#0b1f3a] text-white",
    button: "bg-[#0b1f3a] text-white shadow-black/20 hover:bg-[#14304f]",
    price: "text-[#0a0a0f] dark:text-slate-100",
  },
  BUSINESS: {
    card: "border-t-2 border-t-[#c9a227] bg-[#0a0a0f] text-slate-200 [&_li]:text-slate-300 [&_h2]:text-white shadow-[0_14px_36px_rgba(10,10,15,0.35)]",
    badge: "bg-[#c9a227] text-[#0a0a0f]",
    button: "bg-[#c9a227] text-[#0a0a0f] shadow-black/30 hover:bg-[#d9b23a]",
    price: "text-[#e8cf7a]",
  },
};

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
              className={`rounded-2xl border p-6 shadow-md transition hover:-translate-y-1 hover:shadow-xl ${(PLAN_STYLES[plan.id] ?? PLAN_STYLES.FREE).card} ${
                isCurrent
                  ? "border-[#0a0a0f] ring-2 ring-[#0a0a0f]"
                  : "border-slate-200"
              }`}
            >
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold">{plan.name}</h2>
                {isCurrent && (
                  <span className={`rounded-full px-3 py-1 text-xs font-semibold shadow-sm ${(PLAN_STYLES[plan.id] ?? PLAN_STYLES.FREE).badge}`}>
                    Current plan
                  </span>
                )}
              </div>
              <p className={`mt-1 text-3xl font-extrabold ${(PLAN_STYLES[plan.id] ?? PLAN_STYLES.FREE).price}`}>{priceLabel(plan)}</p>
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
                className={`mt-5 w-full rounded-xl px-4 py-3 text-sm font-semibold shadow-md transition hover:-translate-y-px disabled:opacity-40 ${(PLAN_STYLES[plan.id] ?? PLAN_STYLES.FREE).button}`}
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
