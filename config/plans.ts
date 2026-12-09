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
    features: ["Basic tool access", "Limited document processing", "Local history"] },
  PRO: { id: "PRO", name: "Pro", priceMonthlyUsd: 19,
    limits: { aiRequestsPerMonth: 500, documentsPerMonth: 200, storageMb: 5120, workflowsPerMonth: 100, teamMembers: 1, savedProjects: 100 },
    features: ["Advanced tool access", "More document processing", "Saved projects and reports", "Workflow automation"] },
  BUSINESS: { id: "BUSINESS", name: "Business", priceMonthlyUsd: 49,
    limits: { aiRequestsPerMonth: 5000, documentsPerMonth: 2000, storageMb: 51200, workflowsPerMonth: 1000, teamMembers: 10, savedProjects: 1000 },
    features: ["Team access", "Organisation management", "Shared workflows", "Advanced administration"] },
};
export function getPlan(id: string): Plan { return PLANS[(id as PlanId)] ?? PLANS.FREE; }
