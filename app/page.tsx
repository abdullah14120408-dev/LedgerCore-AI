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
    accent: "text-[#1d4e79] dark:text-sky-300",
    button: "bg-[#0b1f3a] group-hover:bg-[#14304f]",
  },
  {
    href: "/accounting",
    title: "Accounting",
    desc: "8 tools — depreciation, journals, reconciliation, statements and tax.",
    label: "Accounting Workspace",
    card: "border-t-2 border-t-[#14532d] hover:border-slate-300 hover:shadow-[0_16px_36px_rgba(10,10,15,0.12)]",
    accent: "text-[#14532d] dark:text-emerald-300",
    button: "bg-[#0a0a0f] group-hover:bg-[#14532d]",
  },
  {
    href: "/economics",
    title: "Economics",
    desc: "5 tools — elasticity, GDP, inflation and market analysis.",
    label: "Economics Workspace",
    card: "border-t-2 border-t-[#4c1d95] hover:border-slate-300 hover:shadow-[0_16px_36px_rgba(10,10,15,0.12)]",
    accent: "text-[#4c1d95] dark:text-violet-300",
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
          className="rounded-lg bg-[#0f6cbd] px-14 py-4 text-lg font-bold tracking-wide text-white shadow-lg shadow-black/40 ring-1 ring-blue-300/60 transition hover:bg-[#1280d8] focus:outline-none focus:ring-4 focus:ring-blue-300/70"
        >
          Sign in
        </a>
        <a
          href="/auth/register"
          className="rounded-lg border-2 border-white/70 bg-white/10 px-14 py-4 text-lg font-bold tracking-wide text-white transition hover:border-white hover:bg-white/20 focus:outline-none focus:ring-4 focus:ring-white/40"
        >
          Sign up
        </a>
      </div>
      <nav className="relative mt-8 text-sm text-slate-400">
        <a href="/pricing" className="font-medium text-slate-300 underline-offset-2 hover:text-white hover:underline">
          Pricing
        </a>{" "}
        ·{" "}
        <a href="/terms" className="font-medium text-slate-300 underline-offset-2 hover:text-white hover:underline">
          Terms
        </a>{" "}
        ·{" "}
        <a href="/privacy" className="font-medium text-slate-300 underline-offset-2 hover:text-white hover:underline">
          Privacy
        </a>{" "}
        ·{" "}
        <a href="/refund" className="font-medium text-slate-300 underline-offset-2 hover:text-white hover:underline">
          Refund Policy
        </a>
      </nav>
    </div>
  );
}

// Main interface: after login, only the Workspace heading and the
// 3 big Finance / Accounting / Economics cards. Subscription lives
// in the sidebar and in the after-login choose-plan phase. Plan,
// usage, stats and recent lists live on /dashboard.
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
        <h1 className="text-3xl font-extrabold text-[#0a0a0f] dark:text-slate-100">Workspace</h1>
      </header>

      <section className="grid gap-6 md:grid-cols-3">
        {WORKSPACES.map((w) => (
          <a
            key={w.href}
            href={w.href}
            className={`group rounded-2xl border border-slate-200 bg-white p-10 dark:border-slate-700/60 dark:bg-[#101826] text-center shadow-[0_4px_20px_rgba(10,10,15,0.07)] transition duration-200 hover:-translate-y-0.5 ${w.card}`}
          >
            <span className={`block text-[11px] font-bold uppercase tracking-[0.22em] ${w.accent}`}>
              {w.label}
            </span>
            <span className="mt-3 block text-3xl font-bold tracking-tight text-[#0a0a0f] dark:text-slate-100">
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

    </div>
  );
}
