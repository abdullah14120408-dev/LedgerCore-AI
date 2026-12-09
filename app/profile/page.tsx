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

  useEffect(() => {
    setProfile(getProfile());
    setPlanId(getPlan());
    setCalcCount(getCalculations().length);
    setDocCount(getDocuments().length);
    setReportCount(getReports().length);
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

      <section className="rounded-2xl border border-slate-200 bg-white p-6">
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
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-2xl font-bold">{calcCount}</p>
          <p className="mt-1 text-sm text-slate-500">Saved calculations</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-2xl font-bold">{docCount}</p>
          <p className="mt-1 text-sm text-slate-500">Documents</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-2xl font-bold">{reportCount}</p>
          <p className="mt-1 text-sm text-slate-500">Reports</p>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6">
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
          className="mt-4 rounded-xl bg-slate-900 px-5 py-2 text-sm font-semibold text-white disabled:opacity-40"
        >
          {loggingOut ? "Logging out…" : "Log out"}
        </button>
      </section>
    </div>
  );
}
