"use client";

import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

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
          className="rounded-2xl bg-blue-700 px-10 py-4 text-lg font-semibold text-white hover:bg-blue-600"
        >
          Sign in
        </a>
        <a
          href="/auth/register"
          className="rounded-2xl border-2 border-blue-700 bg-white px-10 py-4 text-lg font-semibold text-slate-900 hover:bg-slate-100"
        >
          Sign up
        </a>
      </div>
    </div>
  );
}

// Main interface: after login, the Workspace heading, the 3 big
// Finance / Accounting / Economics cards, and a clear Subscription
// and Billing card below them so the plan is impossible to miss.
// Plan, usage, stats and recent lists live on /dashboard (sidebar
// "Dashboard").
export default function HomePage() {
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

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-3xl font-bold">Workspace</h1>
      </header>

      <section className="grid gap-6 md:grid-cols-3">
        {WORKSPACES.map((w) => (
          <a
            key={w.href}
            href={w.href}
            className="rounded-3xl border border-slate-200 bg-white p-10 text-center shadow-[0_4px_20px_rgba(11,31,58,0.08)] transition hover:-translate-y-0.5 hover:border-blue-400 hover:shadow-[0_10px_28px_rgba(11,31,58,0.14)]"
          >
            <span className="block text-3xl font-bold text-slate-900">
              {w.title}
            </span>
            <span className="mt-3 block text-sm leading-relaxed text-slate-600">
              {w.desc}
            </span>
            <span className="mt-5 inline-block rounded-full bg-blue-700 px-5 py-2 text-sm font-semibold text-white">
              Open {w.title}
            </span>
          </a>
        ))}
      </section>

      <a
        href="/billing"
        className="block rounded-3xl bg-gradient-to-r from-[#0b1f3a] to-[#1450a0] p-8 text-center shadow-[0_8px_24px_rgba(11,31,58,0.25)] transition hover:brightness-110"
      >
        <span className="block text-2xl font-bold text-white">
          Subscription and Billing
        </span>
        <span className="mt-2 block text-sm text-slate-300">
          View plans and upgrade — see your current plan, usage limits and
          pricing.
        </span>
        <span className="mt-5 inline-block rounded-full bg-white px-5 py-2 text-sm font-semibold text-slate-900">
          View plans
        </span>
      </a>
    </div>
  );
}
