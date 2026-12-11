// Owner-only overview: real counts and users/subscriptions from
// Supabase, for the Org Owner only. Identity is checked from the
// request cookies first; only then is the service-role client used
// (it bypasses RLS by design). Non-owners and signed-out callers get
// 403. No secrets are ever included in the response.
import { NextResponse } from "next/server";
import {
  createServiceSupabaseClient,
  getServerUser,
} from "../../../../lib/supabase-server";
import { isOwnerEmail } from "../../../../lib/owner";

export async function GET() {
  const user = await getServerUser();
  if (!user || !isOwnerEmail(user.email)) {
    return NextResponse.json(
      {
        error:
          "Admin access is restricted to the Org Owner. Roles are assigned by the owner and cannot be changed in the app.",
      },
      { status: 403 }
    );
  }

  const service = createServiceSupabaseClient();
  if (!service) {
    return NextResponse.json(
      {
        error:
          "Admin overview is unavailable: SUPABASE_SERVICE_ROLE_KEY is not configured on the server.",
      },
      { status: 503 }
    );
  }

  // Auth users (source of truth for accounts). Paginate defensively.
  const authUsers: { id: string; email: string; createdAt: string }[] = [];
  let authError: string | null = null;
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await service.auth.admin.listUsers({
      page,
      perPage: 200,
    });
    if (error) {
      authError = error.message;
      break;
    }
    for (const u of data.users) {
      authUsers.push({
        id: u.id,
        email: u.email ?? "",
        createdAt: u.created_at,
      });
    }
    if (data.users.length < 200) break;
  }

  const [subsRes, docsRes] = await Promise.all([
    service
      .from("subscriptions")
      .select("user_id, plan_id, status, created_at")
      .order("created_at", { ascending: false }),
    service.from("documents").select("id", { count: "exact", head: true }),
  ]);

  const subscriptions = subsRes.data ?? [];
  const subscriptionsByPlan: Record<string, number> = {};
  const subscriptionsByStatus: Record<string, number> = {};
  const subByUser = new Map<string, { plan: string; status: string }>();
  for (const s of subscriptions) {
    subscriptionsByPlan[s.plan_id] =
      (subscriptionsByPlan[s.plan_id] ?? 0) + 1;
    subscriptionsByStatus[s.status] =
      (subscriptionsByStatus[s.status] ?? 0) + 1;
    if (!subByUser.has(s.user_id)) {
      subByUser.set(s.user_id, { plan: s.plan_id, status: s.status });
    }
  }

  const users = authUsers.map((u) => ({
    email: u.email,
    plan: subByUser.get(u.id)?.plan ?? "FREE",
    status: subByUser.get(u.id)?.status ?? "active",
    createdAt: u.createdAt,
  }));

  return NextResponse.json({
    owner: user.email,
    totalUsers: authUsers.length,
    totalSubscriptions: subscriptions.length,
    subscriptionsByPlan,
    subscriptionsByStatus,
    totalDocuments: docsRes.count ?? 0,
    users,
    errors: {
      auth: authError,
      subscriptions: subsRes.error?.message ?? null,
      documents: docsRes.error?.message ?? null,
    },
  });
}
