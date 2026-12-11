"use client";

import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

export const NAV: { section: string; items: { href: string; label: string }[] }[] = [
  {
    section: "Main",
    items: [
      { href: "/", label: "Workspace" },
      { href: "/dashboard", label: "Dashboard" },
      { href: "/assistant", label: "AI Assistant" },
      { href: "/billing", label: "Subscription and Billing" },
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
      { href: "/profile", label: "User Profile" },
      { href: "/admin", label: "Admin" },
    ],
  },
];

const AUTH_ONLY_HREFS = new Set(["/auth/login", "/auth/register"]);
const OWNER_ONLY_HREFS = new Set(["/admin"]);
// "Subscription and Billing" sits in the Main group near the top of
// the sidebar (and early in the mobile nav) and is always visible,
// signed out and signed in (user request 2026-12-11).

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

// True only when the server says this account is the Org Owner
// (/api/me derives the role from the verified email; it can never be
// self-selected). Starts false so the Admin link stays hidden while
// unknown or signed out. In demo mode (supabase null) it shows as
// before so the local demo still works.
function useIsOwner(): boolean {
  const [isOwner, setIsOwner] = useState(false);

  useEffect(() => {
    if (!supabase) {
      setIsOwner(true);
      return;
    }
    let cancelled = false;
    const check = () => {
      void fetch("/api/me")
        .then((r) => r.json())
        .then((data: { role?: string }) => {
          if (!cancelled) setIsOwner(data.role === "Org Owner");
        })
        .catch(() => {
          if (!cancelled) setIsOwner(false);
        });
    };
    check();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(() => check());
    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, []);

  return isOwner;
}

function visibleNav(signedIn: boolean, isOwner: boolean) {
  return NAV.map((group) => ({
    ...group,
    items: group.items.filter((item) => {
      // Admin shows only for the Org Owner. Log in / Register hide
      // once signed in; everything else (including Subscription and
      // Billing) always shows.
      if (OWNER_ONLY_HREFS.has(item.href)) return isOwner;
      if (signedIn) return !AUTH_ONLY_HREFS.has(item.href);
      return true;
    }),
  }));
}

export function SidebarNav() {
  const signedIn = useSignedIn();
  const isOwner = useIsOwner();
  return (
    <nav className="flex-1 space-y-6 overflow-y-auto px-4 py-6">
      {visibleNav(signedIn, isOwner).map((group) => (
        <div key={group.section}>
          <p className="px-2 text-[11px] font-bold uppercase tracking-[0.14em] text-teal-300/80">
            {group.section}
          </p>
          <ul className="mt-2 space-y-1">
            {group.items.map((item) => (
              <li key={item.href}>
                <a
                  href={item.href}
                  className="block rounded-lg border-l-4 border-transparent px-3 py-2 text-sm font-medium text-blue-100/85 transition hover:border-teal-300 hover:bg-white/10 hover:text-white"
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
  const isOwner = useIsOwner();
  return (
    <nav className="flex gap-1.5 overflow-x-auto border-t border-white/10 px-4 py-2 md:hidden">
      {visibleNav(signedIn, isOwner)
        .flatMap((group) => group.items)
        .map((item) => (
          <a
            key={item.href}
            href={item.href}
            className="whitespace-nowrap rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-slate-200 shadow-sm transition hover:border-teal-300 hover:bg-[#0f6cbd] hover:text-white"
          >
            {item.label}
          </a>
        ))}
    </nav>
  );
}
