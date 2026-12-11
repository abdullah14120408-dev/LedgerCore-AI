"use client";

import { useEffect, useState } from "react";

// Dark mode toggle for the top-right corner of the header. The
// initial theme is applied before first paint by the inline script
// in app/layout.tsx (saved choice in localStorage, otherwise the
// operating system's prefers-color-scheme). This button flips the
// `dark` class on <html> and persists the choice.
//
// Back/forward navigation restores pages from the browser's
// back/forward cache exactly as they were left — possibly before
// dark mode was switched on — without re-running scripts or React
// effects. So re-apply the stored theme on pageshow/popstate, and
// keep the icon in sync with the actual `dark` class at all times.
function applyStoredTheme() {
  try {
    const t = window.localStorage.getItem("ledgercore-theme");
    const dark =
      t === "dark" ||
      (!t && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.classList.toggle("dark", dark);
  } catch {
    // Storage unavailable (private mode) — leave the class as-is.
  }
}

export default function ThemeToggle() {
  const [dark, setDark] = useState<boolean | null>(null);

  useEffect(() => {
    const sync = () =>
      setDark(document.documentElement.classList.contains("dark"));
    const reapply = () => {
      applyStoredTheme();
      sync();
    };

    reapply();
    window.addEventListener("pageshow", reapply);
    window.addEventListener("popstate", reapply);
    // Theme changed in another tab.
    const onStorage = (e: StorageEvent) => {
      if (e.key === "ledgercore-theme") reapply();
    };
    window.addEventListener("storage", onStorage);
    // Icon always reflects the real class, whoever changed it.
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });

    return () => {
      window.removeEventListener("pageshow", reapply);
      window.removeEventListener("popstate", reapply);
      window.removeEventListener("storage", onStorage);
      observer.disconnect();
    };
  }, []);

  const toggle = () => {
    const next = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", next);
    try {
      window.localStorage.setItem("ledgercore-theme", next ? "dark" : "light");
    } catch {
      // Storage unavailable (private mode) — theme still applies now.
    }
    setDark(next);
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      aria-pressed={dark ?? undefined}
      title={dark ? "Light mode" : "Dark mode"}
      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/20 bg-white/10 text-slate-200 shadow-sm transition hover:border-teal-300/70 hover:bg-teal-500/20 hover:text-white focus:outline-none focus:ring-2 focus:ring-teal-300/60"
    >
      {dark ? (
        // Sun — switch back to light
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </svg>
      ) : (
        // Moon — switch to dark
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z" />
        </svg>
      )}
    </button>
  );
}
