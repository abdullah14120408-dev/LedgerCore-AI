// Supabase Auth callback: exchanges the OAuth / email-confirmation code
// for a session (sets the sb-* auth cookies) and goes to the post-login
// choose-plan phase (or a safe internal "next" path).
// Used by Google sign-in and by Supabase email confirmation links.
import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "../../../lib/supabase-server";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const requestedNext = url.searchParams.get("next");
  // Only internal paths are honoured (no open redirect): must start
  // with a single "/" and not be protocol-relative ("//host").
  const next =
    requestedNext &&
    requestedNext.startsWith("/") &&
    !requestedNext.startsWith("//")
      ? requestedNext
      : "/choose-plan";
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
