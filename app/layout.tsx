import type { Metadata } from "next";
import "./globals.css";
import { isSupabaseConfigured } from "../lib/supabase";
import { MobileNav, SidebarNav } from "../components/SidebarNav";
import HistoryArrows from "../components/HistoryArrows";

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
    <html lang="en">
      <body className="bg-slate-50 text-slate-900">
        <div className="flex min-h-screen">
          {/* Left sidebar — desktop */}
          <aside className="hidden w-64 shrink-0 flex-col bg-slate-900 md:flex">
            <div className="border-b border-slate-800 px-5 py-4">
              <a href="/" className="text-lg font-bold text-white">
                LedgerCore AI
              </a>
              <p className="mt-0.5 text-xs text-slate-400">
                Finance · Accounting · Economics
              </p>
            </div>
            <SidebarNav />
            <div className="border-t border-slate-800 px-5 py-4 text-xs text-slate-500">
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
            <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/95 backdrop-blur">
              <div className="flex items-center justify-between gap-4 px-4 py-3 md:px-8">
                <HistoryArrows />
                <a href="/" className="text-lg font-bold md:hidden">
                  LedgerCore AI
                </a>
                <p className="hidden text-sm font-medium text-slate-600 md:block">
                  Your finance, accounting and economics workspace
                </p>
                <span
                  className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${
                    isSupabaseConfigured
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-amber-100 text-amber-800"
                  }`}
                >
                  {isSupabaseConfigured
                    ? "Supabase: Configured"
                    : "Supabase: Not configured — demo mode"}
                </span>
              </div>
              {/* Mobile navigation */}
              <MobileNav />
            </header>
            <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 md:px-8 md:py-8">
              {children}
            </main>
            <footer className="border-t border-slate-200 px-4 py-4 text-center text-xs text-slate-400 md:px-8">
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
              <a href="/terms" className="underline">
                Terms
              </a>{" "}
              ·{" "}
              <a href="/privacy" className="underline">
                Privacy
              </a>{" "}
              ·{" "}
              <a href="/refund" className="underline">
                Refund Policy
              </a>
            </footer>
          </div>
        </div>
      </body>
    </html>
  );
}
