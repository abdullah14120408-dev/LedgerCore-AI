// LedgerCore AI — shared owner guard for admin API routes (server only).
// Identity is checked from the request cookies first; only then is the
// service-role client handed out (it bypasses RLS by design). The Org
// Owner role is derived from the verified email (lib/owner.ts) and can
// never be self-selected by a normal user.
import { NextResponse } from "next/server";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import {
  createServiceSupabaseClient,
  getServerUser,
} from "./supabase-server";
import { isOwnerEmail } from "./owner";

export type OwnerContext = { user: User; service: SupabaseClient };

export type RequireOwnerResult =
  | { ok: true; ctx: OwnerContext }
  | { ok: false; response: NextResponse };

export async function requireOwner(): Promise<RequireOwnerResult> {
  const user = await getServerUser();
  if (!user || !isOwnerEmail(user.email)) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error:
            "Admin access is restricted to the Org Owner. Roles are assigned by the owner and cannot be changed in the app.",
        },
        { status: 403 }
      ),
    };
  }

  const service = createServiceSupabaseClient();
  if (!service) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error:
            "Admin panel is unavailable: SUPABASE_SERVICE_ROLE_KEY is not configured on the server.",
        },
        { status: 503 }
      ),
    };
  }

  return { ok: true, ctx: { user, service } };
}
