"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  getCalculations,
  getDocuments,
  getPlan,
  getProfile,
  getReports,
} from "../../lib/store";
import { supabase } from "../../lib/supabase";
import { getPlan as getPlanConfig } from "../../config/plans";

export default function ProfilePage() {
  const router = useRouter();
  const [profile, setProfile] = useState({
    name: "",
    email: "",
    role: "",
    organisation: "",
  });
  const [planId, setPlanId] = useState("FREE");
  const [calcCount, setCalcCount] = useState(0);
  const [docCount, setDocCount] = useState(0);
  const [reportCount, setReportCount] = useState(0);
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function onDeleteAccount() {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setDeleting(true);
    setDeleteError(null);
    try {
      const res = await fetch("/api/account/delete", { method: "DELETE" });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setDeleteError(data.error ?? "Deletion failed. Please try again.");
        setDeleting(false);
        return;
      }
      try {
        localStorage.clear();
      } catch {
        // Continue to the register page anyway.
      }
      router.push("/auth/register");
    } catch {
      setDeleteError("Deletion failed. Please try again.");
      setDeleting(false);
    }
  }

  useEffect(() => {
    const stored = getProfile();
    // Role is server-derived only; never trust the stored profile.
    setProfile({ ...stored, role: "Individual" });
    let cancelled = false;
    void fetch("/api/me")
      .then((r) => r.json())
      .then((data: { role?: string; email?: string | null }) => {
        if (cancelled) return;
        setProfile((prev) => ({
          ...prev,
          role: data.role || "Individual",
          email: data.email || prev.email,
        }));
      })
      .catch(() => {
        // Keep Individual if the check fails.
      });
    setPlanId(getPlan());
    setCalcCount(getCalculations().length);
    setDocCount(getDocuments().length);
    setReportCount(getReports().length);
    // The stored profile's email is often blank (it is only filled in
    // Settings), which made this page show "—" for signed-in users.
    // Prefer the real Supabase auth email/name when available.
    if (supabase) {
      void supabase.auth.getUser().then(({ data }) => {
        if (cancelled || !data.user) return;
        const meta = data.user.user_metadata ?? {};
        const metaName =
          (typeof meta.full_name === "string" && meta.full_name) ||
          (typeof meta.name === "string" && meta.name) ||
          "";
        setProfile((prev) => ({
          ...prev,
          email: data.user?.email || prev.email,
          name: metaName || prev.name,
        }));
      });
    }
    return () => {
      cancelled = true;
    };
  }, []);

  async function onLogout() {
    setError(null);
    setLoggingOut(true);
    try {
      if (supabase) {
        const { error: signOutError } = await supabase.auth.signOut();
        if (signOutError) {
          setError(signOutError.message);
          setLoggingOut(false);
          return;
        }
      }
      try {
        localStorage.removeItem("lc.session");
      } catch {
        // Local storage unavailable; continue to the login page anyway.
      }
      router.push("/auth/login");
    } catch {
      setError("Log out failed. Please try again.");
      setLoggingOut(false);
    }
  }

  const plan = getPlanConfig(planId);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-bold">User Profile</h1>
      </header>

      <section className="rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_12px_rgba(11,31,58,0.07)] p-6">
        <dl className="space-y-3 text-sm">
          <div className="flex justify-between gap-4">
            <dt className="text-slate-500">Name</dt>
            <dd className="font-medium">{profile.name || "—"}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-slate-500">Email</dt>
            <dd className="font-medium">{profile.email || "—"}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-slate-500">Role</dt>
            <dd className="font-medium">{profile.role || "—"}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-slate-500">Organisation</dt>
            <dd className="font-medium">{profile.organisation || "—"}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-slate-500">Plan</dt>
            <dd className="font-medium">{plan.name}</dd>
          </div>
        </dl>
        <a
          href="/settings"
          className="mt-5 inline-block text-sm font-medium text-slate-700 underline"
        >
          Edit profile in Settings
        </a>
      </section>

      <section className="grid grid-cols-3 gap-4">
        <div className="rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_12px_rgba(11,31,58,0.07)] p-5">
          <p className="text-2xl font-bold">{calcCount}</p>
          <p className="mt-1 text-sm text-slate-500">Saved calculations</p>
        </div>
        <div className="rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_12px_rgba(11,31,58,0.07)] p-5">
          <p className="text-2xl font-bold">{docCount}</p>
          <p className="mt-1 text-sm text-slate-500">Documents</p>
        </div>
        <div className="rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_12px_rgba(11,31,58,0.07)] p-5">
          <p className="text-2xl font-bold">{reportCount}</p>
          <p className="mt-1 text-sm text-slate-500">Reports</p>
        </div>
      </section>

      <section className="rounded-2xl border border-red-200 bg-red-50 p-6">
        <h2 className="font-semibold text-red-800">Delete my data</h2>
        <p className="mt-1 text-sm text-red-700">
          This deletes your calculations, documents, reports and activity
          from the database, your files from Supabase Storage, and your
          account itself. It cannot be undone. Paddle keeps its own payment
          records; cancel a subscription first through Paddle on the
          Billing page.
        </p>
        {deleteError && (
          <p className="mt-3 rounded-xl bg-white p-3 text-sm text-red-700">
            {deleteError}
          </p>
        )}
        <button
          type="button"
          onClick={() => void onDeleteAccount()}
          disabled={deleting}
          className="mt-4 rounded-xl bg-red-700 px-5 py-2 text-sm font-semibold text-white disabled:opacity-40"
        >
          {deleting
            ? "Deleting…"
            : confirmDelete
              ? "Click again to confirm — delete everything"
              : "Delete my data and account"}
        </button>
      </section>

      <section className="rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_12px_rgba(11,31,58,0.07)] p-6">
        <h2 className="font-semibold">Session</h2>
        <p className="mt-1 text-sm text-slate-600">
          {supabase
            ? "You are signed in with Supabase. Logging out ends your Supabase session."
            : "Supabase is not configured, so there is no server session to end. Logging out clears your local session marker and returns you to the log-in page."}
        </p>
        {error && (
          <p className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">
            {error}
          </p>
        )}
        <button
          type="button"
          onClick={() => void onLogout()}
          disabled={loggingOut}
          className="mt-4 rounded-xl bg-blue-700 px-5 py-2 text-sm font-semibold text-white disabled:opacity-40"
        >
          {loggingOut ? "Logging out…" : "Log out"}
        </button>
      </section>
    </div>
  );
}
