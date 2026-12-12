// LedgerCore AI — subscription plans. Limits are configurable here
// and enforced in lib/usage.ts; they are not hardcoded in each tool.
export type PlanId = "FREE" | "PRO" | "BUSINESS";
export type Plan = {
  id: PlanId; name: string; priceMonthlyUsd: number | null; // null = contact sales / not yet priced
  limits: { aiRequestsPerMonth: number; documentsPerMonth: number; storageMb: number; workflowsPerMonth: number; teamMembers: number; savedProjects: number };
  features: string[];
};
export const PLANS: Record<PlanId, Plan> = {
  FREE: { id: "FREE", name: "Free", priceMonthlyUsd: 0,
    limits: { aiRequestsPerMonth: 20, documentsPerMonth: 10, storageMb: 100, workflowsPerMonth: 5, teamMembers: 1, savedProjects: 5 },
    features: ["All 23 tools", "20 AI insights & document summaries / month", "Document extraction (PDF, image, Excel)", "Local history"] },
  PRO: { id: "PRO", name: "Pro", priceMonthlyUsd: 19,
    limits: { aiRequestsPerMonth: 500, documentsPerMonth: 200, storageMb: 5120, workflowsPerMonth: 100, teamMembers: 1, savedProjects: 100 },
    features: ["All 23 tools", "500 AI insights & document summaries / month", "AI anomaly & duplicate-payment checks", "Saved projects, reports and PDF/Excel export", "Workflow automation"] },
  BUSINESS: { id: "BUSINESS", name: "Business", priceMonthlyUsd: 49,
    limits: { aiRequestsPerMonth: 5000, documentsPerMonth: 2000, storageMb: 51200, workflowsPerMonth: 1000, teamMembers: 10, savedProjects: 1000 },
    features: ["Everything in Pro", "5,000 AI insights & document summaries / month", "Team access (10 members)", "Organisation management", "Shared workflows and advanced administration"] },
};
export function getPlan(id: string): Plan { return PLANS[(id as PlanId)] ?? PLANS.FREE; }
