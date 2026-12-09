import { createClient } from "@supabase/supabase-js";

// Supabase is only wired up when the two public env vars are set.
// Until then the app works fully without it — no keys are committed.
// Never put the Service Role Key in the browser; it is server-only.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const supabase =
  url && anonKey ? createClient(url, anonKey) : null;

export const isSupabaseConfigured = supabase !== null;
