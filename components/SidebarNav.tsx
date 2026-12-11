"use client";

import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

export const NAV: { section: string; items: { href: string; label: string }[] }[] = [
  {
    section: "Main",
    items: [
      { href: "/", label: "Dashboard" },
      { href: "/assistant", label: "AI Assistant" },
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

const AUTH_ONLY_HREFS = new Set(["/auth/login", "/auth/register"]);
// Shown only after login (hidden while signed out). In demo mode
// (Supabase not configured) these keep showing as before.
const SIGNED_IN_ONLY_HREFS = new Set(["/billing"]);

// True when a Supabase session exists. Starts false so server-rendered
// markup (and the unconfigured/demo case, where supabase is null) keeps
// showing Log in / Register exactly as before; once the session check
// resolves on the client, signed-in users no longer see them.
function useSignedIn(): boolean {
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    void supabase.auth.getSession().then(({ data }) => {
      if (!cancelled) setSignedIn(data.session !== null);
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSignedIn(session !== null);
    });
    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, []);

  return signedIn;
}

function visibleNav(signedIn: boolean) {
  return NAV.map((group) => ({
    ...group,
    items: group.items.filter((item) => {
      if (signedIn) return !AUTH_ONLY_HREFS.has(item.href);
      // Signed out: hide signed-in-only items, unless demo mode
      // (Supabase not configured), where everything shows as before.
      if (supabase) return !SIGNED_IN_ONLY_HREFS.has(item.href);
      return true;
    }),
  }));
}

export function SidebarNav() {
  const signedIn = useSignedIn();
  return (
    <nav className="flex-1 space-y-6 overflow-y-auto px-4 py-6">
      {visibleNav(signedIn).map((group) => (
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

export function MobileNav() {
  const signedIn = useSignedIn();
  return (
    <nav className="flex gap-1 overflow-x-auto border-t border-slate-100 px-4 py-2 md:hidden">
      {visibleNav(signedIn)
        .flatMap((group) => group.items)
        .map((item) => (
          <a
            key={item.href}
            href={item.href}
            className="whitespace-nowrap rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200"
          >
            {item.label}
          </a>
        ))}
    </nav>
  );
}
