import { createBrowserClient } from "@supabase/ssr";

// Supabase is only wired up when the two public env vars are set.
// Until then the app works fully without it — no keys are committed.
// Never put the Service Role Key in the browser; it is server-only.
//
// IMPORTANT: this uses @supabase/ssr's createBrowserClient, not the
// plain createClient from @supabase/supabase-js. The plain client stores
// the session in localStorage, so the middleware auth gate (which can
// only see cookies) never saw a signed-in user and every protected
// page redirected to /auth/login. The browser client stores the
// session in sb- cookies, so sign-in/sign-up set the cookies the
// middleware and the server client read.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const supabase =
  url && anonKey ? createBrowserClient(url, anonKey) : null;

export const isSupabaseConfigured = supabase !== null;
