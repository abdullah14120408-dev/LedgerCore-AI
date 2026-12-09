// LedgerCore AI — usage tracking and plan enforcement (backend rule
// mirrored locally; server enforcement lives in Supabase RLS + the
// API route, which re-checks limits before calling any AI provider).
import { getPlan } from "../config/plans";
import { getPlan as getStoredPlan } from "./store";
type UsageKey = "aiRequests" | "documents" | "workflows";
function keyFor(k: UsageKey) { const m = new Date(); return `lc.usage.${k}.${m.getFullYear()}-${m.getMonth() + 1}`; }
export function getUsage(k: UsageKey): number {
  if (typeof window === "undefined") return 0;
  return Number(localStorage.getItem(keyFor(k)) ?? 0);
}
export function checkUsage(k: UsageKey): { allowed: boolean; used: number; limit: number; plan: string } {
  const planId = getStoredPlan(); const plan = getPlan(planId);
  const limit = k === "aiRequests" ? plan.limits.aiRequestsPerMonth : k === "documents" ? plan.limits.documentsPerMonth : plan.limits.workflowsPerMonth;
  const used = getUsage(k);
  return { allowed: used < limit, used, limit, plan: plan.name };
}
export function incrementUsage(k: UsageKey) {
  if (typeof window === "undefined") return;
  localStorage.setItem(keyFor(k), String(getUsage(k) + 1));
}
