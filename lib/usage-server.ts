// LedgerCore AI — persistent usage enforcement (server).
// Counters live in Supabase `usage_records` (one row per user, kind and
// month, period "YYYY-MM"). Plan limits come from config/plans.ts and the
// user's active subscription row when one exists; otherwise FREE.
// When Supabase is not configured, or the caller is not signed in, the
// caller must fall back to the local counters in lib/usage.ts and label
// that fallback as demo mode — never pretend a local count is enforced.
import { getPlan, type PlanId } from "../config/plans";
import { createServiceSupabaseClient, getServerUser } from "./supabase-server";

export type UsageKind = "aiRequests" | "documents" | "workflows";

export function currentPeriod(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

async function planForUser(userId: string): Promise<PlanId> {
  const service = createServiceSupabaseClient();
  if (!service) return "FREE";
  const { data } = await service
    .from("subscriptions")
    .select("plan_id, status")
    .eq("user_id", userId)
    .eq("status", "active")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const planId = (data as { plan_id?: string } | null)?.plan_id;
  return planId === "PRO" || planId === "BUSINESS" ? planId : "FREE";
}

export type ServerUsage = {
  source: "supabase";
  allowed: boolean;
  used: number;
  limit: number;
  plan: string;
};

export async function getServerUsage(
  kind: UsageKind
): Promise<ServerUsage | null> {
  const user = await getServerUser();
  const service = createServiceSupabaseClient();
  if (!user || !service) return null;
  const planId = await planForUser(user.id);
  const plan = getPlan(planId);
  const limit =
    kind === "aiRequests"
      ? plan.limits.aiRequestsPerMonth
      : kind === "documents"
        ? plan.limits.documentsPerMonth
        : plan.limits.workflowsPerMonth;
  const { data } = await service
    .from("usage_records")
    .select("used")
    .eq("user_id", user.id)
    .eq("kind", kind)
    .eq("period", currentPeriod())
    .maybeSingle();
  const used = Number((data as { used?: number } | null)?.used ?? 0);
  return { source: "supabase", allowed: used < limit, used, limit, plan: plan.name };
}

export async function incrementServerUsage(kind: UsageKind): Promise<void> {
  const user = await getServerUser();
  const service = createServiceSupabaseClient();
  if (!user || !service) return;
  const period = currentPeriod();
  const { data } = await service
    .from("usage_records")
    .select("used")
    .eq("user_id", user.id)
    .eq("kind", kind)
    .eq("period", period)
    .maybeSingle();
  const used = Number((data as { used?: number } | null)?.used ?? 0);
  await service.from("usage_records").upsert(
    { user_id: user.id, kind, period, used: used + 1 },
    { onConflict: "user_id,kind,period" }
  );
}
