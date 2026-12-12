// LedgerCore AI — client-side persistent store (localStorage).
// This is the local store used until Supabase is configured; when
// Supabase is configured the same records are also saved there
// (see lib/supabase.ts). Nothing here is fake data: every record
// is created by the user, and counts are computed from real records.
export type SavedCalculation = { id: string; tool: string; workspace: string; title: string; inputs: Record<string, unknown>; result: Record<string, unknown> | string; createdAt: string };
export type DocRecord = { id: string; name: string; type: string; size: number; status: string; createdAt: string; sourceRef?: string };
export type ActivityItem = { id: string; text: string; createdAt: string };
export type ReportRecord = { id: string; title: string; kind: string; createdAt: string; summary: string };
export type ClientProfile = { id: string; name: string; email: string; dueDate: string; status: "Pending" | "Submitted" | "Accepted" | "Rejected"; notes?: string };

function read<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try { const raw = localStorage.getItem(key); return raw ? (JSON.parse(raw) as T) : fallback; } catch { return fallback; }
}
function write(key: string, value: unknown) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage full / unavailable */ } }
const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export function getCalculations(): SavedCalculation[] { return read<SavedCalculation[]>("lc.calculations", []); }
export function saveCalculation(c: Omit<SavedCalculation, "id" | "createdAt">): SavedCalculation {
  const rec = { ...c, id: uid(), createdAt: new Date().toISOString() };
  const all = [rec, ...getCalculations()].slice(0, 200); write("lc.calculations", all);
  logActivity(`${c.title} — ${c.tool}`);
  // Also store in Supabase saved_results when signed in (no-op signed out).
  void import("./saved-sync").then((m) => m.pushSavedToCloud(c)).catch(() => false);
  return rec;
}
export function deleteCalculation(id: string) {
  write("lc.calculations", getCalculations().filter((c) => c.id !== id));
}
export function deleteReport(id: string) {
  write("lc.reports", getReports().filter((r) => r.id !== id));
}
export function getDocuments(): DocRecord[] { return read<DocRecord[]>("lc.documents", []); }
export function addDocument(d: Omit<DocRecord, "id" | "createdAt">): DocRecord {
  const rec = { ...d, id: uid(), createdAt: new Date().toISOString() };
  write("lc.documents", [rec, ...getDocuments()].slice(0, 200)); logActivity(`Document uploaded: ${d.name}`); return rec;
}
export function getReports(): ReportRecord[] { return read<ReportRecord[]>("lc.reports", []); }
export function addReport(r: Omit<ReportRecord, "id" | "createdAt">): ReportRecord {
  const rec = { ...r, id: uid(), createdAt: new Date().toISOString() };
  write("lc.reports", [rec, ...getReports()].slice(0, 200)); logActivity(`Report generated: ${r.title}`); return rec;
}
export function getActivity(): ActivityItem[] { return read<ActivityItem[]>("lc.activity", []); }
export function logActivity(text: string) {
  const rec = { id: uid(), text, createdAt: new Date().toISOString() };
  write("lc.activity", [rec, ...getActivity()].slice(0, 200));
}
export function getClients(): ClientProfile[] { return read<ClientProfile[]>("lc.clients", []); }
export function saveClients(list: ClientProfile[]) { write("lc.clients", list); }
export function getUsageCounts() {
  return { calculations: getCalculations().length, documents: getDocuments().length, reports: getReports().length };
}
export function getProfile(): { name: string; email: string; role: string; organisation: string } {
  return read("lc.profile", { name: "Abdullah", email: "", role: "Individual", organisation: "—" });
}
export function saveProfile(p: { name: string; email: string; role: string; organisation: string }) { write("lc.profile", p); }
export function getPlan(): string { return read("lc.plan", "FREE"); }
export function setPlan(p: string) { write("lc.plan", p); }
