"use client";

import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

type AuthState = "loading" | "signed-out" | "signed-in" | "demo";

const WORKSPACES = [
  {
    href: "/finance",
    title: "Finance",
    desc: "10 tools — EMI, NPV / IRR, loans, forecasting and investment analysis.",
    label: "Finance Workspace",
    card: "border-t-2 border-t-[#1d4e79] hover:border-slate-300 hover:shadow-[0_16px_36px_rgba(10,10,15,0.12)]",
    accent: "text-[#1d4e79]",
    button: "bg-[#0b1f3a] group-hover:bg-[#14304f]",
  },
  {
    href: "/accounting",
    title: "Accounting",
    desc: "8 tools — depreciation, journals, reconciliation, statements and tax.",
    label: "Accounting Workspace",
    card: "border-t-2 border-t-[#14532d] hover:border-slate-300 hover:shadow-[0_16px_36px_rgba(10,10,15,0.12)]",
    accent: "text-[#14532d]",
    button: "bg-[#0a0a0f] group-hover:bg-[#14532d]",
  },
  {
    href: "/economics",
    title: "Economics",
    desc: "5 tools — elasticity, GDP, inflation and market analysis.",
    label: "Economics Workspace",
    card: "border-t-2 border-t-[#4c1d95] hover:border-slate-300 hover:shadow-[0_16px_36px_rgba(10,10,15,0.12)]",
    accent: "text-[#4c1d95]",
    button: "bg-[#0a0a0f] group-hover:bg-[#2e1065]",
  },
];

function LandingScreen() {
  return (
    <div className="relative flex min-h-[74vh] flex-col items-center justify-center overflow-hidden rounded-3xl bg-gradient-to-br from-[#0a0a0f] via-[#0b1f3a] to-[#123a68] px-6 py-16 text-center shadow-2xl shadow-black/40">
      <div
        aria-hidden
        className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full bg-blue-900/40 blur-3xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -bottom-28 -right-20 h-80 w-80 rounded-full bg-violet-950/50 blur-3xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute bottom-10 left-1/3 h-48 w-48 rounded-full bg-emerald-950/40 blur-3xl"
      />
      <p className="relative text-xs font-bold uppercase tracking-[0.3em] text-slate-400">
        Finance · Accounting · Economics
      </p>
      <h1 className="relative mt-4 text-5xl font-extrabold tracking-tight text-white sm:text-6xl">
        LedgerCore <span className="text-slate-400">AI</span>
      </h1>
      <p className="relative mt-4 max-w-md text-base leading-relaxed text-slate-300">
        Finance, accounting and economics tools for professionals. Sign in to
        continue, or create an account to get started.
      </p>
      <div className="relative mt-10 flex flex-col gap-4 sm:flex-row">
        <a
          href="/auth/login"
          className="rounded-lg bg-white px-12 py-4 text-base font-semibold tracking-wide text-[#0a0a0f] shadow-lg shadow-black/40 transition hover:bg-slate-200"
        >
          Sign in
        </a>
        <a
          href="/auth/register"
          className="rounded-lg border border-white/40 bg-transparent px-12 py-4 text-base font-semibold tracking-wide text-white transition hover:border-white hover:bg-white/10"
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
        <h1 className="text-3xl font-extrabold text-[#0a0a0f]">Workspace</h1>
      </header>

      <section className="grid gap-6 md:grid-cols-3">
        {WORKSPACES.map((w) => (
          <a
            key={w.href}
            href={w.href}
            className={`group rounded-2xl border border-slate-200 bg-white p-10 text-center shadow-[0_4px_20px_rgba(10,10,15,0.07)] transition duration-200 hover:-translate-y-0.5 ${w.card}`}
          >
            <span className={`block text-[11px] font-bold uppercase tracking-[0.22em] ${w.accent}`}>
              {w.label}
            </span>
            <span className="mt-3 block text-3xl font-bold tracking-tight text-[#0a0a0f]">
              {w.title}
            </span>
            <span className="mt-3 block text-sm leading-relaxed text-slate-600">
              {w.desc}
            </span>
            <span className={`mt-6 inline-block rounded-lg px-6 py-2.5 text-sm font-semibold tracking-wide text-white shadow-sm shadow-black/20 transition ${w.button}`}>
              Open {w.title}
            </span>
          </a>
        ))}
      </section>

      <a
        href="/billing"
        className="block rounded-3xl border border-white/10 bg-gradient-to-r from-[#0a0a0f] via-[#0b1f3a] to-[#1450a0] p-8 text-center shadow-[0_14px_36px_rgba(10,10,15,0.45)] transition hover:-translate-y-0.5 hover:brightness-125"
      >
        <span className="block text-2xl font-bold text-white">
          Subscription and Billing
        </span>
        <span className="mt-2 block text-sm text-slate-300">
          View plans and upgrade — see your current plan, usage limits and
          pricing.
        </span>
        <span className="mt-5 inline-block rounded-lg border border-[#c9a227]/60 bg-transparent px-6 py-2.5 text-sm font-semibold tracking-wide text-[#e8cf7a]">
          View plans
        </span>
      </a>
    </div>
  );
}
