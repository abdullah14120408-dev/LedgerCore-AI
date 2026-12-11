"use client";

// Admin overview — Org Owner only, enforced on the server
// (/api/admin/overview returns 403 to everyone else). The role is
// never read from localStorage: nobody can promote themselves here.
import { useEffect, useState } from "react";

type Overview = {
  owner: string;
  totalUsers: number;
  totalSubscriptions: number;
  subscriptionsByPlan: Record<string, number>;
  subscriptionsByStatus: Record<string, number>;
  totalDocuments: number;
  users: {
    email: string;
    plan: string;
    status: string;
    createdAt: string;
  }[];
  errors: {
    auth: string | null;
    subscriptions: string | null;
    documents: string | null;
  };
};

type State =
  | { kind: "loading" }
  | { kind: "denied"; message: string }
  | { kind: "error"; message: string }
  | { kind: "ok"; data: Overview };

export default function AdminPage() {
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/admin/overview")
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as
          | Overview
          | { error?: string };
        if (cancelled) return;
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
      })
      .catch(() => {
        if (!cancelled) {
          setState({
            kind: "error",
            message: "Admin overview could not be loaded.",
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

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
        <div className="rounded-2xl border border-slate-200 bg-white p-6">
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
  const paidUsers = data.users.filter(
    (u) => u.plan !== "FREE" && u.status === "active"
  ).length;

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-bold">Admin</h1>
        <p className="mt-1 text-slate-600">
          Owner overview for {data.owner} — real counts from Supabase.
        </p>
      </header>

      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          { label: "Total users", value: data.totalUsers },
          { label: "Paid users (active)", value: paidUsers },
          { label: "Subscriptions", value: data.totalSubscriptions },
          { label: "Documents uploaded", value: data.totalDocuments },
        ].map((s) => (
          <div
            key={s.label}
            className="rounded-2xl border border-slate-200 bg-white p-5"
          >
            <p className="text-3xl font-bold">{s.value}</p>
            <p className="mt-1 text-sm text-slate-500">{s.label}</p>
          </div>
        ))}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="font-semibold">Subscriptions by plan</h2>
        <ul className="mt-3 space-y-2 text-sm text-slate-600">
          {Object.entries(data.subscriptionsByPlan).length === 0 && (
            <li>No subscriptions yet.</li>
          )}
          {Object.entries(data.subscriptionsByPlan).map(([plan, count]) => (
            <li key={plan}>
              {plan}: {count}
            </li>
          ))}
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
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="font-semibold">Users</h2>
        {data.users.length === 0 ? (
          <p className="mt-3 text-sm text-slate-600">No users yet.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="text-slate-500">
                  <th className="py-2 pr-4 font-medium">Email</th>
                  <th className="py-2 pr-4 font-medium">Plan</th>
                  <th className="py-2 pr-4 font-medium">Status</th>
                  <th className="py-2 font-medium">Joined</th>
                </tr>
              </thead>
              <tbody>
                {data.users.map((u) => (
                  <tr key={u.email} className="border-t border-slate-100">
                    <td className="py-2 pr-4">{u.email}</td>
                    <td className="py-2 pr-4">{u.plan}</td>
                    <td className="py-2 pr-4">{u.status}</td>
                    <td className="py-2">
                      {new Date(u.createdAt).toLocaleDateString("en-PK")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {(data.errors.auth ||
        data.errors.subscriptions ||
        data.errors.documents) && (
        <p className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          Some data could not be loaded
          {data.errors.auth ? ` (users: ${data.errors.auth})` : ""}
          {data.errors.subscriptions
            ? ` (subscriptions: ${data.errors.subscriptions})`
            : ""}
          {data.errors.documents
            ? ` (documents: ${data.errors.documents})`
            : ""}
          . Counts above may be incomplete.
        </p>
      )}

      <p className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
        Privacy note: user documents are never listed here. This page
        shows account counts and subscription status only — document
        contents and names stay private to their owner.
      </p>
    </div>
  );
}
