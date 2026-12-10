// Account / data deletion: deletes the signed-in user's own rows from
// every user-scoped table, then deletes the Supabase Auth user. The
// caller must confirm in the UI first — this cannot be undone. Only the
// caller's own data is touched (their user id comes from the session,
// never from the request body).
import { NextResponse } from "next/server";
import {
  createServiceSupabaseClient,
  getServerUser,
} from "../../../../lib/supabase-server";

const USER_TABLES = [
  "saved_results",
  "documents",
  "document_metadata",
  "ai_jobs",
  "ai_requests",
  "ai_responses",
  "reports",
  "research_projects",
  "datasets",
  "workflows",
  "workflow_logs",
  "activity_history",
  "subscriptions",
  "usage_records",
  "integration_settings",
  "organization_members",
  "profiles",
  "users",
] as const;

export async function DELETE() {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  }
  const service = createServiceSupabaseClient();
  if (!service) {
    return NextResponse.json(
      { error: "Supabase service key is not configured." },
      { status: 503 }
    );
  }
  // Storage objects first (best effort — a missing bucket must not stop
  // the row deletion below).
  try {
    const { data: files } = await service.storage
      .from("documents")
      .list(user.id, { limit: 1000 });
    if (files?.length) {
      await service.storage
        .from("documents")
        .remove(files.map((f) => `${user.id}/${f.name}`));
    }
  } catch {
    // Continue with row deletion.
  }
  for (const table of USER_TABLES) {
    // document_metadata / ai_responses have no user_id column; they are
    // removed by cascade from their parent rows, so skip them here.
    if (table === "document_metadata" || table === "ai_responses") continue;
    await service.from(table).delete().eq("user_id", user.id);
  }
  const { error } = await service.auth.admin.deleteUser(user.id);
  if (error) {
    return NextResponse.json(
      { error: `Your data rows were deleted, but deleting the auth account failed: ${error.message}` },
      { status: 500 }
    );
  }
  return NextResponse.json({ ok: true });
}
