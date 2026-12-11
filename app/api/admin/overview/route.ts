// Owner-only admin overview: real stats, users, usage, recent activity
// and system status from Supabase, for the Org Owner only. Non-owners
// and signed-out callers get 403. No secrets are ever included in the
// response — configuration is reported as booleans only.
import { NextResponse } from "next/server";
import { requireOwner } from "../../../../lib/admin-auth";
import { isOwnerEmail, ownerEmails } from "../../../../lib/owner";
import { PLANS, type PlanId } from "../../../../config/plans";
import { currentPeriod } from "../../../../lib/usage-server";

export async function GET() {
  const auth = await requireOwner();
  if (!auth.ok) return auth.response;
  const { user, service } = auth.ctx;

  // Auth users (source of truth for accounts). Paginate defensively.
  const authUsers: {
    id: string;
    email: string;
    createdAt: string;
    lastSignInAt: string | null;
    bannedUntil: string | null;
  }[] = [];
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
        lastSignInAt: u.last_sign_in_at ?? null,
        bannedUntil: u.banned_until ?? null,
      });
    }
    if (data.users.length < 200) break;
  }

  const period = currentPeriod();
  const [subsRes, docsRes, usageRes, activityRes] = await Promise.all([
    service
      .from("subscriptions")
      .select("user_id, plan_id, status, created_at")
      .order("created_at", { ascending: false }),
    service.from("documents").select("id", { count: "exact", head: true }),
    service
      .from("usage_records")
      .select("kind, used")
      .eq("period", period),
    service
      .from("activity_history")
      .select("user_id, text, created_at")
      .order("created_at", { ascending: false })
      .limit(20),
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

  const now = Date.now();
  const users = authUsers.map((u) => ({
    id: u.id,
    email: u.email,
    plan: subByUser.get(u.id)?.plan ?? "FREE",
    status: subByUser.get(u.id)?.status ?? "active",
    createdAt: u.createdAt,
    lastSignInAt: u.lastSignInAt,
    disabled: Boolean(
      u.bannedUntil && new Date(u.bannedUntil).getTime() > now
    ),
    isOwner: isOwnerEmail(u.email),
  }));

  // Estimated monthly revenue: active paid subscriptions × plan price.
  // An estimate from plan prices only — actual collected revenue lives
  // in Paddle, and manual-admin plans may not have been paid for.
  let estimatedMonthlyRevenueUsd = 0;
  for (const s of subscriptions) {
    if (s.status !== "active") continue;
    const price = PLANS[s.plan_id as PlanId]?.priceMonthlyUsd ?? 0;
    estimatedMonthlyRevenueUsd += price ?? 0;
  }
  const paidUsers = users.filter(
    (u) => u.plan !== "FREE" && u.status === "active"
  ).length;

  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  const newUsersThisMonth = authUsers.filter(
    (u) => new Date(u.createdAt).getTime() >= monthStart.getTime()
  ).length;

  const usageThisMonth: Record<string, number> = {
    aiRequests: 0,
    documents: 0,
    workflows: 0,
  };
  for (const row of usageRes.data ?? []) {
    if (row.kind in usageThisMonth) {
      usageThisMonth[row.kind] += row.used ?? 0;
    }
  }

  const emailById = new Map(authUsers.map((u) => [u.id, u.email]));
  const recentActivity = (activityRes.data ?? []).map((a) => ({
    email: emailById.get(a.user_id) ?? "(deleted user)",
    text: a.text,
    createdAt: a.created_at,
  }));

  return NextResponse.json({
    owner: user.email,
    totalUsers: authUsers.length,
    paidUsers,
    newUsersThisMonth,
    estimatedMonthlyRevenueUsd,
    totalSubscriptions: subscriptions.length,
    subscriptionsByPlan,
    subscriptionsByStatus,
    totalDocuments: docsRes.count ?? 0,
    usagePeriod: period,
    usageThisMonth,
    users,
    recentActivity,
    system: {
      supabaseConfigured: Boolean(
        process.env.NEXT_PUBLIC_SUPABASE_URL &&
          process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
      ),
      serviceRoleConfigured: Boolean(
        process.env.SUPABASE_SERVICE_ROLE_KEY
      ),
      paddleEnv:
        process.env.NEXT_PUBLIC_PADDLE_ENV === "production"
          ? "production"
          : "sandbox",
      paddleConfigured: Boolean(
        process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN &&
          process.env.PADDLE_API_KEY
      ),
      openAiConfigured: Boolean(process.env.OPENAI_API_KEY),
      ownerEmails: ownerEmails(),
      ownerEmail: ownerEmails().join(", "),
    },
    errors: {
      auth: authError,
      subscriptions: subsRes.error?.message ?? null,
      documents: docsRes.error?.message ?? null,
      usage: usageRes.error?.message ?? null,
      activity: activityRes.error?.message ?? null,
    },
  });
}
