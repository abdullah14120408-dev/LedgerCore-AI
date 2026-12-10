// Supabase Auth callback: exchanges the OAuth / email-confirmation code
// for a session (sets the sb-* auth cookies) and returns to the dashboard.
// Used by Google sign-in and by Supabase email confirmation links.
import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "../../../lib/supabase-server";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const next = url.searchParams.get("next") ?? "/";
  if (!code) {
    return NextResponse.redirect(new URL("/auth/login?error=no_code", req.url));
  }
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.redirect(
      new URL("/auth/login?error=supabase_not_configured", req.url)
    );
  }
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    return NextResponse.redirect(
      new URL(`/auth/login?error=${encodeURIComponent(error.message)}`, req.url)
    );
  }
  return NextResponse.redirect(new URL(next, req.url));
}
