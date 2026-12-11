"use client";

// Admin panel — Org Owner only, enforced on the server
// (/api/admin/overview and /api/admin/users return 403 to everyone
// else). The role is never read from localStorage and there is no
// role selection anywhere: nobody can promote themselves here.
import { useCallback, useEffect, useState } from "react";

type AdminUser = {
  id: string;
  email: string;
  plan: string;
  status: string;
  createdAt: string;
  lastSignInAt: string | null;
  disabled: boolean;
  isOwner: boolean;
};

type Overview = {
  owner: string;
  totalUsers: number;
  paidUsers: number;
  newUsersThisMonth: number;
  estimatedMonthlyRevenueUsd: number;
  totalSubscriptions: number;
  subscriptionsByPlan: Record<string, number>;
  subscriptionsByStatus: Record<string, number>;
  totalDocuments: number;
  usagePeriod: string;
  usageThisMonth: Record<string, number>;
  users: AdminUser[];
  recentActivity: { email: string; text: string; createdAt: string }[];
  system: {
    supabaseConfigured: boolean;
    serviceRoleConfigured: boolean;
    paddleEnv: string;
    paddleConfigured: boolean;
    openAiConfigured: boolean;
    ownerEmails?: string[];
    ownerEmail: string;
  };
  errors: Record<string, string | null>;
};

type State =
  | { kind: "loading" }
  | { kind: "denied"; message: string }
  | { kind: "error"; message: string }
  | { kind: "ok"; data: Overview };

const PLANS = ["FREE", "PRO", "BUSINESS"] as const;

function fmtDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? "—"
    : d.toLocaleDateString("en-PK", {
        day: "numeric",
        month: "short",
        year: "numeric",
      });
}

export default function AdminPage() {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState<{
    kind: "ok" | "error";
    text: string;
  } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [planChoice, setPlanChoice] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/overview");
      const data = (await res.json().catch(() => ({}))) as
        | Overview
        | { error?: string };
      if (res.status === 403) {
        setState({
          kind: "denied",
          message:
            ("error" in data && data.error) ||
            "Admin access is restricted to the Org Owner.",
        });
      } else if (!res.ok) {
        setState({
          kind: "error",
          message:
            ("error" in data && data.error) ||
            "Admin overview could not be loaded.",
        });
      } else {
        setState({ kind: "ok", data: data as Overview });
      }
    } catch {
      setState({
        kind: "error",
        message: "Admin overview could not be loaded.",
      });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function runAction(
    user: AdminUser,
    action: string,
    confirmText: string,
    plan?: string
  ) {
    if (!window.confirm(confirmText)) return;
    if (action === "delete") {
      const typed = window.prompt(
        `This permanently deletes ${user.email} and their data. Type the email address to confirm:`
      );
      if (typed?.trim().toLowerCase() !== user.email.toLowerCase()) {
        setNotice({
          kind: "error",
          text: "Delete cancelled: the email typed did not match.",
        });
        return;
      }
    }
    setBusyId(user.id);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, userId: user.id, plan }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setNotice({
          kind: "error",
          text: data.error || "The action failed. Nothing was changed.",
        });
      } else {
        setNotice({ kind: "ok", text: data.message || "Done." });
        await load();
      }
    } catch {
      setNotice({
        kind: "error",
        text: "The action failed. Nothing was changed.",
      });
    } finally {
      setBusyId(null);
    }
  }

  if (state.kind === "loading") {
    return (
      <div className="space-y-6">
        <header>
          <h1 className="text-3xl font-bold">Admin</h1>
        </header>
        <p className="text-sm text-slate-600">Loading…</p>
      </div>
    );
  }

  if (state.kind === "denied" || state.kind === "error") {
    return (
      <div className="space-y-6">
        <header>
          <h1 className="text-3xl font-bold">Admin</h1>
        </header>
        <div className="rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_12px_rgba(11,31,58,0.07)] p-6">
          <p className="text-sm text-slate-600">{state.message}</p>
          <p className="mt-2 text-sm text-slate-600">
            Only the Org Owner account can open this page. Roles are
            assigned by the owner and cannot be changed in Settings or
            anywhere else in the app.
          </p>
        </div>
      </div>
    );
  }

  const { data } = state;
  const visibleUsers = data.users.filter((u) =>
    u.email.toLowerCase().includes(search.trim().toLowerCase())
  );
  const partialErrors = Object.entries(data.errors).filter(
    ([, v]) => v
  ) as [string, string][];

  const btn =
    "rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium hover:bg-slate-100 disabled:opacity-50";
  const dangerBtn =
    "rounded-lg border border-red-300 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50";

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-bold">Admin</h1>
        <p className="mt-1 text-slate-600">
          Owner panel for {data.owner} — real counts from Supabase. Only
          the Org Owner can see or use anything on this page.
        </p>
      </header>

      {notice && (
        <p
          className={
            notice.kind === "ok"
              ? "rounded-2xl border border-green-200 bg-green-50 p-4 text-sm text-green-800"
              : "rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
          }
        >
          {notice.text}
        </p>
      )}

      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          { label: "Total users", value: String(data.totalUsers) },
          { label: "Paid users (active)", value: String(data.paidUsers) },
          {
            label: "New users this month",
            value: String(data.newUsersThisMonth),
          },
          {
            label: "Est. monthly revenue (USD)",
            value: `$${data.estimatedMonthlyRevenueUsd}`,
          },
          { label: "Subscriptions", value: String(data.totalSubscriptions) },
          { label: "Documents uploaded", value: String(data.totalDocuments) },
        ].map((s) => (
          <div
            key={s.label}
            className="rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_12px_rgba(11,31,58,0.07)] p-5"
          >
            <p className="text-3xl font-bold">{s.value}</p>
            <p className="mt-1 text-sm text-slate-500">{s.label}</p>
          </div>
        ))}
      </section>
      <p className="-mt-3 text-xs text-slate-500">
        Estimated monthly revenue is active paid subscriptions × plan
        price (Pro $19, Business $49). It is an estimate only — actual
        collected revenue and payouts are in Paddle, and manually-set
        plans may not have been paid for.
      </p>

      <section className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_12px_rgba(11,31,58,0.07)] p-6">
          <h2 className="font-semibold">Subscriptions by plan</h2>
          <ul className="mt-3 space-y-2 text-sm text-slate-600">
            {Object.entries(data.subscriptionsByPlan).length === 0 && (
              <li>No subscriptions yet.</li>
            )}
            {Object.entries(data.subscriptionsByPlan).map(
              ([plan, count]) => (
                <li key={plan}>
                  {plan}: {count}
                </li>
              )
            )}
          </ul>
          <h2 className="mt-5 font-semibold">Subscriptions by status</h2>
          <ul className="mt-3 space-y-2 text-sm text-slate-600">
            {Object.entries(data.subscriptionsByStatus).length === 0 && (
              <li>No subscriptions yet.</li>
            )}
            {Object.entries(data.subscriptionsByStatus).map(
              ([status, count]) => (
                <li key={status}>
                  {status}: {count}
                </li>
              )
            )}
          </ul>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_12px_rgba(11,31,58,0.07)] p-6">
          <h2 className="font-semibold">
            Usage this month ({data.usagePeriod})
          </h2>
          <ul className="mt-3 space-y-2 text-sm text-slate-600">
            <li>AI requests: {data.usageThisMonth.aiRequests ?? 0}</li>
            <li>Documents: {data.usageThisMonth.documents ?? 0}</li>
            <li>Workflows: {data.usageThisMonth.workflows ?? 0}</li>
          </ul>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_12px_rgba(11,31,58,0.07)] p-6">
          <h2 className="font-semibold">System status</h2>
          <ul className="mt-3 space-y-2 text-sm text-slate-600">
            <li>Owners: {(data.system.ownerEmails ?? [data.system.ownerEmail]).join(", ")}</li>
            <li>
              Supabase:{" "}
              {data.system.supabaseConfigured
                ? "configured"
                : "not configured"}
            </li>
            <li>
              Service role key:{" "}
              {data.system.serviceRoleConfigured ? "set" : "missing"}
            </li>
            <li>
              Paddle: {data.system.paddleEnv}
              {data.system.paddleConfigured
                ? ", configured"
                : ", not configured"}
            </li>
            <li>
              OpenAI key:{" "}
              {data.system.openAiConfigured
                ? "configured (AI Assistant uses the live model)"
                : "not configured (AI Assistant gives rule-based answers)"}
            </li>
          </ul>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_12px_rgba(11,31,58,0.07)] p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold">Users</h2>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by email…"
            className="w-64 rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        {visibleUsers.length === 0 ? (
          <p className="mt-3 text-sm text-slate-600">
            {data.users.length === 0
              ? "No users yet."
              : "No users match that search."}
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="text-slate-500">
                  <th className="py-2 pr-4 font-medium">Email</th>
                  <th className="py-2 pr-4 font-medium">Plan</th>
                  <th className="py-2 pr-4 font-medium">Status</th>
                  <th className="py-2 pr-4 font-medium">Joined</th>
                  <th className="py-2 pr-4 font-medium">Last sign-in</th>
                  <th className="py-2 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {visibleUsers.map((u) => (
                  <tr key={u.id} className="border-t border-slate-100 align-top">
                    <td className="py-2 pr-4">
                      {u.email}
                      {u.isOwner && (
                        <span className="ml-2 rounded bg-blue-700 px-1.5 py-0.5 text-xs font-semibold text-white">
                          Org Owner
                        </span>
                      )}
                      {u.disabled && (
                        <span className="ml-2 rounded bg-red-100 px-1.5 py-0.5 text-xs font-semibold text-red-700">
                          Disabled
                        </span>
                      )}
                    </td>
                    <td className="py-2 pr-4">{u.plan}</td>
                    <td className="py-2 pr-4">{u.status}</td>
                    <td className="py-2 pr-4">{fmtDate(u.createdAt)}</td>
                    <td className="py-2 pr-4">{fmtDate(u.lastSignInAt)}</td>
                    <td className="py-2">
                      {u.isOwner ? (
                        <span className="text-xs text-slate-500">
                          Owner account — protected
                        </span>
                      ) : (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <select
                            aria-label={`Plan for ${u.email}`}
                            className="rounded-lg border border-slate-300 px-2 py-1 text-xs"
                            value={planChoice[u.id] ?? u.plan}
                            disabled={busyId === u.id}
                            onChange={(e) =>
                              setPlanChoice((p) => ({
                                ...p,
                                [u.id]: e.target.value,
                              }))
                            }
                          >
                            {PLANS.map((p) => (
                              <option key={p} value={p}>
                                {p}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            className={btn}
                            disabled={busyId === u.id}
                            onClick={() => {
                              const plan = planChoice[u.id] ?? u.plan;
                              void runAction(
                                u,
                                "set-plan",
                                `Set ${u.email} to the ${plan} plan manually? This changes their access in LedgerCore AI without a Paddle payment.`,
                                plan
                              );
                            }}
                          >
                            Set plan
                          </button>
                          <button
                            type="button"
                            className={btn}
                            disabled={busyId === u.id}
                            onClick={() =>
                              void runAction(
                                u,
                                "cancel-subscription",
                                `Cancel the subscription for ${u.email}? Their paid access in LedgerCore AI will end. A live Paddle subscription must also be cancelled in Paddle to stop billing.`
                              )
                            }
                          >
                            Cancel sub
                          </button>
                          {u.disabled ? (
                            <button
                              type="button"
                              className={btn}
                              disabled={busyId === u.id}
                              onClick={() =>
                                void runAction(
                                  u,
                                  "enable",
                                  `Enable ${u.email} so they can sign in again?`
                                )
                              }
                            >
                              Enable
                            </button>
                          ) : (
                            <button
                              type="button"
                              className={btn}
                              disabled={busyId === u.id}
                              onClick={() =>
                                void runAction(
                                  u,
                                  "disable",
                                  `Disable ${u.email}? They will no longer be able to sign in until you enable them again.`
                                )
                              }
                            >
                              Disable
                            </button>
                          )}
                          <button
                            type="button"
                            className={dangerBtn}
                            disabled={busyId === u.id}
                            onClick={() =>
                              void runAction(
                                u,
                                "delete",
                                `Delete ${u.email} permanently? This cannot be undone.`
                              )
                            }
                          >
                            Delete
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_12px_rgba(11,31,58,0.07)] p-6">
        <h2 className="font-semibold">Recent activity</h2>
        {data.recentActivity.length === 0 ? (
          <p className="mt-3 text-sm text-slate-600">
            No activity recorded yet.
          </p>
        ) : (
          <ul className="mt-3 space-y-2 text-sm text-slate-600">
            {data.recentActivity.map((a, i) => (
              <li key={i} className="flex flex-wrap gap-x-3">
                <span className="text-slate-400">
                  {fmtDate(a.createdAt)}
                </span>
                <span className="font-medium text-slate-700">{a.email}</span>
                <span>{a.text}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {partialErrors.length > 0 && (
        <p className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          Some data could not be loaded (
          {partialErrors.map(([k, v]) => `${k}: ${v}`).join("; ")}).
          Counts above may be incomplete.
        </p>
      )}

      <p className="rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_12px_rgba(11,31,58,0.07)] p-4 text-sm text-slate-600">
        Privacy note: user documents are never listed here. This panel
        shows account counts, subscription status and activity text
        only — document contents and names stay private to their owner.
      </p>
    </div>
  );
}
