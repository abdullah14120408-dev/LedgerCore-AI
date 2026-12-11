"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "../../../lib/supabase";

export default function RegisterPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setError(null);
    setMessage(null);
    setLoading(true);
    const { data, error: signUpError } = await supabase.auth.signUp({
      email,
      password,
    });
    setLoading(false);
    if (signUpError) {
      setError(signUpError.message);
      return;
    }
    if (data.session) {
      router.push("/choose-plan");
    } else {
      setMessage(
        "Account created. Check your email for a confirmation link before logging in."
      );
    }
  }

  async function onGoogle() {
    if (!supabase) return;
    setError(null);
    setMessage(null);
    const { error: oauthError } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    if (oauthError) setError(oauthError.message);
  }

  if (!supabase) {
    return (
      <div className="mx-auto max-w-md space-y-4 rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_12px_rgba(11,31,58,0.07)] p-6">
        <h1 className="text-2xl font-bold">Register</h1>
        <p className="text-sm text-slate-600">
          Supabase is not configured, so registration is unavailable. Set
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
      <h1 className="text-2xl font-bold">Register</h1>
      <form onSubmit={onSubmit} className="mt-6 space-y-4">
        <div>
          <label htmlFor="register-email" className="text-sm font-medium">
            Email
          </label>
          <input
            id="register-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-300 px-4 py-2 text-sm focus:border-slate-500 focus:outline-none"
          />
        </div>
        <div>
          <label htmlFor="register-password" className="text-sm font-medium">
            Password
          </label>
          <input
            id="register-password"
            type="password"
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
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
          {loading ? "Creating account…" : "Create account"}
        </button>
      </form>
      <div className="mt-4">
        <button
          type="button"
          onClick={() => void onGoogle()}
          className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50"
        >
          Continue with Google
        </button>
        <p className="mt-2 text-xs text-slate-500">
          Google sign-in works only after the Google provider is enabled in
          the Supabase dashboard (Authentication → Providers → Google).
          Until then Supabase returns an error here — no Google credentials
          are stored in this app.
        </p>
      </div>
      <p className="mt-4 text-sm text-slate-600">
        Already have an account?{" "}
        <a href="/auth/login" className="font-medium underline">
          Log in
        </a>
      </p>
    </div>
  );
}
