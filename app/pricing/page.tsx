import type { Metadata } from "next";
import { PLANS, type Plan } from "../../config/plans";

// Public pricing page — deliberately NOT behind login. Paddle's
// domain/account review (and customers) need the product
// description, key features, prices and legal links accessible
// without an account. Checkout itself still happens after sign-up,
// on the post-login choose-plan page / Subscription and Billing.

export const metadata: Metadata = {
  title: "Pricing — LedgerCore AI",
  description:
    "LedgerCore AI pricing: Free, Pro $19/month and Business $49/month. 23 finance, accounting and economics tools for professionals.",
};

const PLAN_STYLES: Record<
  string,
  { card: string; badge: string; button: string; price: string }
> = {
  FREE: {
    card: "border-t-2 border-t-slate-400 bg-white",
    badge: "bg-slate-700 text-white",
    button:
      "bg-zinc-900 text-white shadow-black/20 hover:bg-zinc-800 dark:bg-slate-700 dark:hover:bg-slate-600",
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
    button:
      "bg-[#c9a227] text-[#0a0a0f] shadow-black/30 hover:bg-[#d9b23a]",
    price: "text-[#e8cf7a]",
  },
};

const KEY_FEATURES = [
  {
    title: "Finance Workspace — 10 tools",
    desc: "Data Extractor, Forecasting, Report Generator, Reconciliation, Investment Research Assistant, Risk Assessment, Scenario Analysis, Cash Flow Management, KPI Dashboard and Financial Data Chatbot, plus EMI, NPV, IRR and compound-interest calculators.",
  },
  {
    title: "Accounting Workspace — 8 tools",
    desc: "Transaction Categorisation, Bank Reconciliation (including narrative case documents), Invoice Processing, Month-End Closing, Financial Statement Generator, Tax Preparation, Audit Assistant and Client Document Collection.",
  },
  {
    title: "Economics Workspace — 5 tools",
    desc: "Data Collection & Cleaning, Economic Forecasting, Research & Report Generator, International Comparison and Reproducibility & Model Management.",
  },
  {
    title: "Document upload & extraction",
    desc: "Upload PDF, scanned PDF, image, Excel, Word or CSV files inside every tool. Values are extracted and filled into the tool for you — big or small files, tables or written case documents.",
  },
  {
    title: "AI Assistant, Reports & Automation",
    desc: "Ask questions about your own data, generate reports, and automate repeat workflows with human approval. Every calculation is deterministic code, so results match your documents.",
  },
];

function priceLabel(plan: Plan): string {
  return plan.priceMonthlyUsd === null
    ? "Contact sales"
    : plan.priceMonthlyUsd === 0
      ? "Free"
      : `$${plan.priceMonthlyUsd}/month`;
}

export default function PricingPage() {
  const plans: Plan[] = Object.values(PLANS);

  return (
    <div className="mx-auto w-full max-w-5xl py-8">
      <header className="text-center">
        <p className="text-xs font-bold uppercase tracking-[0.3em] text-slate-500">
          Finance · Accounting · Economics
        </p>
        <h1 className="mt-3 text-4xl font-extrabold tracking-tight">
          LedgerCore AI Pricing
        </h1>
        <p className="mx-auto mt-3 max-w-2xl text-slate-600">
          LedgerCore AI is web software for finance, accounting and
          economics professionals, firms and research teams. It brings
          23 working tools into one workspace — upload a document, the
          values are extracted for you, and every result is calculated
          by deterministic code so it matches your data. Start free, or
          upgrade for higher limits.
        </p>
      </header>

      <div className="mt-10 grid gap-6 md:grid-cols-3">
        {plans.map((plan) => {
          const style = PLAN_STYLES[plan.id] ?? PLAN_STYLES.FREE;
          return (
            <div
              key={plan.id}
              className={`rounded-2xl border border-slate-200 p-6 shadow-md transition hover:-translate-y-1 hover:shadow-xl ${style.card}`}
            >
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold">{plan.name}</h2>
                {plan.id === "PRO" && (
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-semibold shadow-sm ${style.badge}`}
                  >
                    Popular
                  </span>
                )}
                {plan.id === "BUSINESS" && (
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-semibold shadow-sm ${style.badge}`}
                  >
                    For teams
                  </span>
                )}
              </div>
              <p className={`mt-1 text-3xl font-extrabold ${style.price}`}>
                {priceLabel(plan)}
              </p>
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
              <a
                href="/auth/register"
                className={`mt-5 block w-full rounded-xl px-4 py-3 text-center text-sm font-semibold shadow-md transition hover:-translate-y-px ${style.button}`}
              >
                {plan.id === "FREE"
                  ? "Get started free"
                  : `Subscribe to ${plan.name}`}
              </a>
            </div>
          );
        })}
      </div>

      <p className="mx-auto mt-6 max-w-2xl text-center text-sm text-slate-600">
        Paid plans are billed monthly through{" "}
        <strong>Paddle</strong>, our merchant of record, which handles
        payment processing and sales tax/VAT. Create an account, choose
        your plan after sign-in, and you can change or cancel your plan
        any time from Subscription and Billing. Already have an
        account?{" "}
        <a
          href="/auth/login"
          className="font-medium text-blue-600 underline-offset-2 hover:underline dark:text-blue-400"
        >
          Sign in
        </a>
        .
      </p>

      <section className="mt-14">
        <h2 className="text-center text-2xl font-bold">
          What is included
        </h2>
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {KEY_FEATURES.map((f) => (
            <div
              key={f.title}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_4px_20px_rgba(10,10,15,0.07)]"
            >
              <h3 className="font-bold">{f.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                {f.desc}
              </p>
            </div>
          ))}
        </div>
      </section>

      <footer className="mt-14 border-t border-slate-200 pt-6 text-center text-sm text-slate-600">
        <p>
          Questions? Contact us at{" "}
          <a
            href="mailto:ledgercoreai@gmail.com"
            className="font-medium text-blue-600 underline-offset-2 hover:underline dark:text-blue-400"
          >
            ledgercoreai@gmail.com
          </a>
        </p>
        <p className="mt-3">
          <a
            href="/terms"
            className="font-medium text-blue-600 underline-offset-2 hover:underline dark:text-blue-400"
          >
            Terms of Service
          </a>{" "}
          ·{" "}
          <a
            href="/privacy"
            className="font-medium text-blue-600 underline-offset-2 hover:underline dark:text-blue-400"
          >
            Privacy Policy
          </a>{" "}
          ·{" "}
          <a
            href="/refund"
            className="font-medium text-blue-600 underline-offset-2 hover:underline dark:text-blue-400"
          >
            Refund Policy
          </a>
        </p>
      </footer>
    </div>
  );
}
