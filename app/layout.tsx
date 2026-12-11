import type { Metadata } from "next";
import "./globals.css";
import { isSupabaseConfigured } from "../lib/supabase";
import { MobileNav, SidebarNav } from "../components/SidebarNav";
import HistoryArrows from "../components/HistoryArrows";
import ThemeToggle from "../components/ThemeToggle";
import RefreshButton from "../components/RefreshButton";

export const metadata: Metadata = {
  title: "LedgerCore AI — Finance, Accounting & Economics",
  description:
    "AI-powered workspaces for finance, accounting and economics professionals.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Apply the saved theme (or the OS preference) before first
            paint so there is no flash of the wrong theme. The
            pageshow/popstate listeners matter for back/forward
            navigation: the browser restores the previous page from
            its back/forward cache exactly as it was left (possibly
            before dark mode was switched on) without re-running
            this script, so re-apply the stored theme on restore. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "(function(){function apply(){try{var t=localStorage.getItem('ledgercore-theme');var dark=t==='dark'||(!t&&window.matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',dark);}catch(e){}}apply();window.addEventListener('pageshow',apply);window.addEventListener('popstate',apply);})();",
          }}
        />
      </head>
      <body className="text-slate-800">
        <div className="flex min-h-screen">
          {/* Left sidebar — desktop */}
          <aside className="hidden w-64 shrink-0 flex-col bg-gradient-to-b from-[#05070d] via-[#0b1f3a] to-[#123a68] shadow-xl md:flex">
            <div className="border-b border-white/10 px-5 py-5">
              <a href="/" className="text-lg font-bold text-white">
                LedgerCore AI
              </a>
              <p className="mt-0.5 text-xs text-blue-200/70">
                Finance · Accounting · Economics
              </p>
            </div>
            <SidebarNav />
            <div className="border-t border-white/10 px-5 py-4 text-xs text-blue-200/60">
              Supabase:{" "}
              {isSupabaseConfigured ? (
                <span className="font-semibold text-emerald-400">Configured</span>
              ) : (
                <span className="font-semibold text-amber-400">
                  Not configured — demo mode
                </span>
              )}
            </div>
          </aside>

          {/* Main column */}
          <div className="flex min-w-0 flex-1 flex-col">
            <header className="sticky top-0 z-10 border-b border-black/60 bg-[#0a0a0f]/95 shadow-lg shadow-black/20 backdrop-blur">
              <div className="flex items-center justify-between gap-4 px-4 py-3 md:px-8">
                <HistoryArrows />
                <a href="/" className="text-lg font-bold text-white md:hidden">
                  LedgerCore AI
                </a>
                <p className="hidden text-sm font-medium text-slate-300 md:block">
                  Your finance, accounting and economics workspace
                </p>
                <div className="flex shrink-0 items-center gap-2.5">
                <span
                  className={`hidden items-center rounded-full px-3 py-1 text-xs font-semibold sm:inline-flex ${
                    isSupabaseConfigured
                      ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/40"
                      : "bg-amber-500/15 text-amber-300 ring-1 ring-amber-400/40"
                  }`}
                >
                  {isSupabaseConfigured
                    ? "Supabase: Configured"
                    : "Supabase: Not configured — demo mode"}
                </span>
                <RefreshButton />
                <ThemeToggle />
                </div>
              </div>
              {/* Mobile navigation */}
              <MobileNav />
            </header>
            <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 md:px-8 md:py-8">
              {children}
            </main>
            <footer className="border-t border-black bg-[#0a0a0f] px-4 py-5 text-center text-xs text-slate-400 md:px-8">
              {isSupabaseConfigured ? (
                <>
                  LedgerCore AI — your data stays yours. Supabase is
                  configured: your data is stored in your Supabase project.
                </>
              ) : (
                <>
                  LedgerCore AI — your data stays yours. Demo mode stores
                  data locally in your browser until Supabase is configured.
                </>
              )}{" "}
              <a href="/pricing" className="font-medium text-blue-400 underline-offset-2 hover:text-blue-300 hover:underline">
                Pricing
              </a>{" "}
              ·{" "}
              <a href="/terms" className="font-medium text-blue-400 underline-offset-2 hover:text-blue-300 hover:underline">
                Terms
              </a>{" "}
              ·{" "}
              <a href="/privacy" className="font-medium text-blue-400 underline-offset-2 hover:text-blue-300 hover:underline">
                Privacy
              </a>{" "}
              ·{" "}
              <a href="/refund" className="font-medium text-blue-400 underline-offset-2 hover:text-blue-300 hover:underline">
                Refund Policy
              </a>
            </footer>
          </div>
        </div>
      </body>
    </html>
  );
}
