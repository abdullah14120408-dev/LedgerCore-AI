"use client";

import { useState } from "react";
import { supabase } from "../../../lib/supabase";

export default function ResetPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setError(null);
    setMessage(null);
    setLoading(true);
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(
      email,
      // The reset link returns to the page that sets the new password.
      // Email delivery itself is configured in the Supabase dashboard
      // (Authentication > Email Templates / SMTP); without it no email
      // arrives and the link cannot be used.
      { redirectTo: `${window.location.origin}/auth/update-password` }
    );
    setLoading(false);
    if (resetError) {
      setError(resetError.message);
      return;
    }
    setMessage(
      "If an account exists for that email, a password reset link has been sent."
    );
  }

  if (!supabase) {
    return (
      <div className="mx-auto max-w-md space-y-4 rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_12px_rgba(11,31,58,0.07)] p-6">
        <h1 className="text-2xl font-bold">Reset password</h1>
        <p className="text-sm text-slate-600">
          Supabase is not configured, so password reset is unavailable. Set
          NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in
          .env.local to enable authentication.
        </p>
        <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
          Demo mode: the app works locally without an account, and your data
          is stored in this browser only.
        </p>
        <a href="/" className="inline-block text-sm font-medium underline">
          Back to the dashboard
        </a>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_12px_rgba(11,31,58,0.07)] p-6">
      <h1 className="text-2xl font-bold">Reset password</h1>
      <form onSubmit={onSubmit} className="mt-6 space-y-4">
        <div>
          <label htmlFor="reset-email" className="text-sm font-medium">
            Email
          </label>
          <input
            id="reset-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-300 px-4 py-2 text-sm focus:border-slate-500 focus:outline-none"
          />
        </div>
        {error && (
          <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
            {error}
          </p>
        )}
        {message && (
          <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-700">
            {message}
          </p>
        )}
        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-xl bg-blue-700 px-4 py-3 text-sm font-semibold text-white disabled:opacity-40"
        >
          {loading ? "Sending…" : "Send reset link"}
        </button>
      </form>
      <p className="mt-4 text-sm text-slate-600">
        <a href="/auth/login" className="font-medium underline">
          Back to log in
        </a>
      </p>
    </div>
  );
}
