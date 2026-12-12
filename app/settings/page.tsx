"use client";

import { useEffect, useState } from "react";
import { getProfile, saveProfile } from "../../lib/store";
import { CURRENCIES, formatMoney, getCurrency, setCurrency, type CurrencyCode } from "../../lib/currency";

type Notifications = {
  emailNotifications: boolean;
  weeklySummary: boolean;
  workflowAlerts: boolean;
};

const NOTIFICATION_KEY = "lc.settings.notifications";

const DEFAULT_NOTIFICATIONS: Notifications = {
  emailNotifications: true,
  weeklySummary: false,
  workflowAlerts: true,
};

export default function SettingsPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<string>("Individual");
  const [organisation, setOrganisation] = useState("");
  const [notifications, setNotifications] =
    useState<Notifications>(DEFAULT_NOTIFICATIONS);
  const [saved, setSaved] = useState(false);
  const [currency, setCurrencyState] = useState<CurrencyCode>("PKR");

  useEffect(() => {
    setCurrencyState(getCurrency());
    const p = getProfile();
    setName(p.name);
    setEmail(p.email);
    setOrganisation(p.organisation);
    // Role is server-derived (owner email only) and read-only here:
    // nobody can make themselves Org Owner or Admin from Settings.
    let cancelled = false;
    void fetch("/api/me")
      .then((r) => r.json())
      .then((data: { role?: string; email?: string | null }) => {
        if (cancelled) return;
        if (data.role) setRole(data.role);
        if (data.email) setEmail(data.email);
      })
      .catch(() => {
        // Keep the default Individual role if the check fails.
      });
    try {
      const raw = localStorage.getItem(NOTIFICATION_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<Notifications>;
        setNotifications({ ...DEFAULT_NOTIFICATIONS, ...parsed });
      }
    } catch {
      // Keep defaults if stored settings are unreadable.
    }
    return () => {
      cancelled = true;
    };
  }, []);

  function saveNotifications(next: Notifications) {
    setNotifications(next);
    try {
      localStorage.setItem(NOTIFICATION_KEY, JSON.stringify(next));
    } catch {
      // Local storage unavailable; settings are kept in memory only.
    }
  }

  function onSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    // Role is never taken from the form: it is the server-derived
    // value only, so saving can never promote anyone to Org Owner.
    saveProfile({ name, email, role, organisation });
    setSaved(true);
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-bold">Settings</h1>
        <p className="mt-1 text-slate-600">
          Your profile and preferences. Profile data is stored locally in
          this browser until Supabase is configured.
        </p>
      </header>

      <form
        onSubmit={onSaveProfile}
        className="space-y-4 rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_12px_rgba(11,31,58,0.07)] p-6"
      >
        <h2 className="font-semibold">Profile</h2>
        <div>
          <label htmlFor="settings-name" className="text-sm font-medium">
            Name
          </label>
          <input
            id="settings-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-300 px-4 py-2 text-sm focus:border-slate-500 focus:outline-none"
          />
        </div>
        <div>
          <label htmlFor="settings-email" className="text-sm font-medium">
            Email
          </label>
          <input
            id="settings-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-300 px-4 py-2 text-sm focus:border-slate-500 focus:outline-none"
          />
        </div>
        <div>
          <span className="text-sm font-medium">Role</span>
          <p className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-sm text-slate-700">
            {role}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Roles are assigned by the owner and cannot be changed here.
          </p>
        </div>
        <div>
          <label htmlFor="settings-org" className="text-sm font-medium">
            Organisation
          </label>
          <input
            id="settings-org"
            type="text"
            value={organisation}
            onChange={(e) => setOrganisation(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-300 px-4 py-2 text-sm focus:border-slate-500 focus:outline-none"
          />
        </div>
        {saved && (
          <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-700">
            Profile saved.
          </p>
        )}
        <button
          type="submit"
          className="rounded-xl bg-blue-700 px-5 py-2 text-sm font-semibold text-white"
        >
          Save profile
        </button>
      </form>

      <section className="space-y-4 rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_12px_rgba(11,31,58,0.07)] p-6">
        <h2 className="font-semibold">Display currency</h2>
        <p className="text-sm text-slate-600">
          Results display in this currency for companies anywhere in the world.
          This changes formatting only — amounts are never converted at an
          invented exchange rate.
        </p>
        <label className="block text-sm font-medium">
          Currency
          <select
            className="mt-1 w-full rounded-xl border border-slate-300 px-4 py-2 text-sm focus:border-slate-500 focus:outline-none dark:bg-slate-900"
            value={currency}
            onChange={(e) => {
              const code = e.target.value as CurrencyCode;
              setCurrencyState(code);
              setCurrency(code);
            }}
          >
            {CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>{c.label}</option>
            ))}
          </select>
        </label>
        <p className="text-sm text-slate-600">Example: {formatMoney(1250000, currency)}</p>
      </section>

      <section className="space-y-4 rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_12px_rgba(11,31,58,0.07)] p-6">
        <h2 className="font-semibold">Notifications</h2>
        {(
          [
            ["emailNotifications", "Email notifications"],
            ["weeklySummary", "Weekly summary"],
            ["workflowAlerts", "Workflow alerts"],
          ] as const
        ).map(([key, label]) => (
          <label key={key} className="flex items-center gap-3 text-sm">
            <input
              type="checkbox"
              checked={notifications[key]}
              onChange={(e) =>
                saveNotifications({ ...notifications, [key]: e.target.checked })
              }
              className="h-4 w-4"
            />
            {label}
          </label>
        ))}
        <p className="text-xs text-slate-400">
          Notification preferences are stored locally in this browser only.
        </p>
        <p className="text-sm text-slate-600">
          <a href="/terms" className="font-medium underline">
            Terms of Service
          </a>{" "}
          ·{" "}
          <a href="/privacy" className="font-medium underline">
            Privacy Policy
          </a>{" "}
          · Delete your account and data from the{" "}
          <a href="/profile" className="font-medium underline">
            User Profile
          </a>{" "}
          page.
        </p>
      </section>

      <section className="rounded-2xl border border-red-200 bg-red-50 p-6">
        <h2 className="font-semibold text-red-800">Secrets — read this</h2>
        <p className="mt-1 text-sm text-red-700">
          Never paste API keys, service-role keys, Stripe secrets or passwords
          into this app or any page in it. Secrets belong in server-side
          environment variables (.env.local) and are never stored in the
          browser, localStorage, or the database.
        </p>
      </section>
    </div>
  );
}
