"use client";

import { useEffect, useState } from "react";
import { initializePaddle, type Paddle } from "@paddle/paddle-js";
import { getPlan, logActivity, setPlan } from "../../lib/store";
import { getUsage } from "../../lib/usage";
import { getPlan as getPlanConfig, PLANS, type Plan } from "../../config/plans";

export default function BillingPage() {
  const [planId, setPlanId] = useState("FREE");
  const [aiUsed, setAiUsed] = useState(0);
  const [docsUsed, setDocsUsed] = useState(0);
  const [workflowsUsed, setWorkflowsUsed] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [usageSource, setUsageSource] = useState<"supabase" | "local">("local");
  const [busy, setBusy] = useState(false);
  const [paddle, setPaddle] = useState<Paddle | null>(null);
  const [paddleReady, setPaddleReady] = useState(false);

  useEffect(() => {
    setPlanId(getPlan());
    const params = new URLSearchParams(window.location.search);
    if (params.get("checkout") === "success") {
      if (params.get("provider") === "paddle") {
        setNotice(
          "Payment completed — Paddle is confirming the subscription. Your plan updates once the Paddle webhook records it (usually within a minute); this page re-checks automatically. The success page alone does not unlock a plan."
        );
      } else {
        setNotice(
          "Payment completed — Stripe is confirming the subscription. Your plan updates once the Stripe webhook records it (usually within a minute); this page re-checks automatically."
        );
      }
    } else if (params.get("checkout") === "cancelled") {
      setNotice("Checkout was cancelled — no payment was processed.");
    }
    // Load Paddle.js (live payment route) when a client token is set.
    // Without a token the Paddle buttons stay disabled with an honest
    // note; nothing is faked.
    const token = process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN;
    if (token) {
      const env =
        process.env.NEXT_PUBLIC_PADDLE_ENV === "production"
          ? "production"
          : "sandbox";
      // eventCallback surfaces Paddle's real checkout error (code/detail)
      // instead of only the overlay's generic "Something went wrong".
      // Without it, a failed checkout leaves no diagnosable message.
      void initializePaddle({
        environment: env,
        token,
        eventCallback: (event) => {
          if (event.name === "checkout.error") {
            const detail =
              (event as { detail?: string }).detail ??
              (event as { code?: string }).code ??
              "unknown error";
            setNotice(
              `Paddle checkout failed (${detail}). No payment was processed — please try again or contact support.`
            );
          }
        },
      })
        .then((p) => {
          setPaddle(p ?? null);
          setPaddleReady(Boolean(p));
        })
        .catch(() => setPaddleReady(false));
    }
    // Prefer persistent server usage when signed in; fall back to the
    // local counters and label them as local (demo) below.
    // The server plan comes from the Paddle/Stripe webhook-recorded
    // subscription (lib/usage-server.ts planForUser), so a completed
    // checkout updates this page once the webhook has landed. The
    // success page itself never unlocks a plan — only this server
    // read does. The plan name is e.g. "Pro"/"Business"/"Free".
    const syncServerPlan = (planName: unknown) => {
      const name = typeof planName === "string" ? planName.toLowerCase() : "";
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
    };
    const fetchUsage = () =>
      fetch("/api/usage")
        .then((r) => r.json())
        .then(
          (data: {
            source?: string;
            usage?: Record<string, { used?: number; plan?: string } | null>;
          }) => {
            if (data.source === "supabase" && data.usage) {
              setUsageSource("supabase");
              setAiUsed(Number(data.usage.aiRequests?.used ?? 0));
              setDocsUsed(Number(data.usage.documents?.used ?? 0));
              setWorkflowsUsed(
                Number(data.usage.workflows?.used ?? 0)
              );
              syncServerPlan(data.usage.aiRequests?.plan);
              return;
            }
            setUsageSource("local");
            setAiUsed(getUsage("aiRequests"));
            setDocsUsed(getUsage("documents"));
            setWorkflowsUsed(getUsage("workflows"));
          }
        )
        .catch(() => {
          setUsageSource("local");
          setAiUsed(getUsage("aiRequests"));
          setDocsUsed(getUsage("documents"));
          setWorkflowsUsed(getUsage("workflows"));
        });
    void fetchUsage();
    // After a successful checkout the redirect lands back here and the
    // mount fetch above runs immediately, but the webhook may still be
    // in flight. Re-read the server plan once after a delay so the
    // page shows the new plan without a manual refresh — still only
    // from the server, never from the success page itself.
    let delayedRefresh: ReturnType<typeof setTimeout> | undefined;
    if (params.get("checkout") === "success") {
      delayedRefresh = setTimeout(() => void fetchUsage(), 15000);
    }
    return () => {
      if (delayedRefresh) clearTimeout(delayedRefresh);
    };
  }, []);

  const currentPlan = getPlanConfig(planId);
  const plans: Plan[] = Object.values(PLANS);

  function selectPlan(plan: Plan) {
    // FREE needs no payment; paid plans go through Paddle Checkout
    // (live route). Stripe Checkout is kept only as a test-mode option.
    if (plan.id === "FREE") {
      setPlan(plan.id);
      setPlanId(plan.id);
      logActivity(`Plan changed to ${plan.name} (local selection — no payment processed)`);
      setNotice(`Plan set to ${plan.name}.`);
      return;
    }
    void checkoutPaddle(plan.id);
  }

  async function checkoutPaddle(planId: string) {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/paddle/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId }),
      });
      const data = (await res.json()) as {
        priceId?: string;
        customerEmail?: string;
        customData?: { userId: string; planId: string };
        successUrl?: string;
        error?: string;
      };
      if (!res.ok || !data.priceId) {
        setNotice(
          data.error ??
            "Checkout could not be started. Paddle is not configured — no payment was processed."
        );
        return;
      }
      if (!paddle) {
        setNotice(
          "Paddle.js did not load (no client token). Set NEXT_PUBLIC_PADDLE_CLIENT_TOKEN in Vercel — no payment was processed."
        );
        return;
      }
      // Paddle's CheckoutCustomerEmail type requires a real email string.
      // Passing customer: { email: "" } when the session email is missing
      // sends an invalid email to Paddle, which fails the checkout with
      // only the generic "Something went wrong" overlay. Omit the
      // customer object entirely when there is no email — Paddle then
      // collects the email in the checkout form itself.
      const email = (data.customerEmail ?? "").trim();
      paddle.Checkout.open({
        items: [{ priceId: data.priceId, quantity: 1 }],
        ...(email ? { customer: { email } } : {}),
        customData: data.customData ?? { userId: "", planId },
        ...(data.successUrl
          ? { settings: { successUrl: data.successUrl } }
          : {}),
      });
    } catch {
      setNotice("Checkout could not be started. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function checkoutStripe(planId: string) {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/stripe/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId }),
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        setNotice(
          data.error ??
            "Checkout could not be started. Stripe is not configured — no payment was processed."
        );
        return;
      }
      window.location.href = data.url;
    } catch {
      setNotice("Checkout could not be started. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function openPortal() {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/stripe/portal", { method: "POST" });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        setNotice(data.error ?? "The billing portal is not available.");
        return;
      }
      window.location.href = data.url;
    } catch {
      setNotice("The billing portal could not be opened. Please try again.");
    } finally {
      setBusy(false);
    }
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
          Paid plans are charged through Paddle (the live payment route
          for Pakistan-based sellers — Paddle is the Merchant of Record
          and handles tax/VAT). Stripe Checkout is kept only in test
          mode. FREE needs no payment. If Paddle is not configured,
          checkout returns an honest error and no payment is processed.
          A plan is unlocked only when the Paddle webhook records it,
          never from the checkout success page.
        </p>
        <button
          type="button"
          onClick={() => void openPortal()}
          disabled={busy}
          className="mt-3 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 disabled:opacity-40"
        >
          Manage subscription in Stripe portal (test mode only)
        </button>
      </header>

      {notice && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          {notice}
        </p>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="font-semibold">Usage this month</h2>
        <p className="mt-1 text-xs text-slate-500">
          {usageSource === "supabase"
            ? "Counts from Supabase (persistent, enforced server-side)."
            : "Counts from this browser only (local demo fallback — not server-enforced). Sign in to use persistent counts."}
        </p>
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
                disabled={isCurrent || busy || (plan.id !== "FREE" && !paddleReady)}
                className="mt-5 w-full rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"
              >
                {isCurrent
                  ? "Current plan"
                  : plan.id === "FREE"
                    ? "Select Free"
                    : paddleReady
                      ? `Subscribe to ${plan.name} with Paddle`
                      : `Paddle not configured — set the client token`}
              </button>
              {!isCurrent && plan.id !== "FREE" && (
                <button
                  type="button"
                  onClick={() => void checkoutStripe(plan.id)}
                  disabled={busy}
                  className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 disabled:opacity-40"
                >
                  {`Subscribe to ${plan.name} with Stripe (test mode only)`}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
