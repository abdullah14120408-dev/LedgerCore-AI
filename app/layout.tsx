import type { Metadata } from "next";
import "./globals.css";
import { isSupabaseConfigured } from "../lib/supabase";

export const metadata: Metadata = {
  title: "LedgerCore AI — Finance, Accounting & Economics",
  description:
    "AI-powered workspaces for finance, accounting and economics professionals.",
};

const NAV: { section: string; items: { href: string; label: string }[] }[] = [
  {
    section: "Main",
    items: [
      { href: "/", label: "Dashboard" },
      { href: "/assistant", label: "AI Assistant" },
    ],
  },
  {
    section: "Workspaces",
    items: [
      { href: "/finance", label: "Finance Workspace" },
      { href: "/accounting", label: "Accounting Workspace" },
      { href: "/economics", label: "Economics Workspace" },
    ],
  },
  {
    section: "Library",
    items: [
      { href: "/documents", label: "My Documents" },
      { href: "/reports", label: "Reports" },
      { href: "/automation", label: "Automation Center" },
      { href: "/activity", label: "Activity History" },
    ],
  },
  {
    section: "Account",
    items: [
      { href: "/auth/login", label: "Log in" },
      { href: "/auth/register", label: "Register" },
      { href: "/integrations", label: "Integrations" },
      { href: "/settings", label: "Settings" },
      { href: "/billing", label: "Subscription and Billing" },
      { href: "/profile", label: "User Profile" },
      { href: "/admin", label: "Admin" },
    ],
  },
];

function SidebarNav() {
  return (
    <nav className="flex-1 space-y-6 overflow-y-auto px-4 py-6">
      {NAV.map((group) => (
        <div key={group.section}>
          <p className="px-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
            {group.section}
          </p>
          <ul className="mt-2 space-y-1">
            {group.items.map((item) => (
              <li key={item.href}>
                <a
                  href={item.href}
                  className="block rounded-lg px-3 py-2 text-sm text-slate-300 hover:bg-slate-800 hover:text-white"
                >
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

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
              <nav className="flex gap-1 overflow-x-auto border-t border-slate-100 px-4 py-2 md:hidden">
                {NAV.flatMap((group) => group.items).map((item) => (
                  <a
                    key={item.href}
                    href={item.href}
                    className="whitespace-nowrap rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200"
                  >
                    {item.label}
                  </a>
                ))}
              </nav>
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
              </a>
            </footer>
          </div>
        </div>
      </body>
    </html>
  );
}
