// LedgerCore AI — one central AI engine.
// Deterministic analysis FIRST. An LLM is only used when a server-side
// key is configured (see app/api/assistant/route.ts). This module never
// invents figures, prices, tax rates or citations.
import { calculateKpis, riskScore, type KpiInput } from "./formulas.ts";
import { explainResult, summariseDocument } from "./ai-insights.ts";

export type EngineContext = {
  workspace?: string; tool?: string;
  documents?: { name: string; text?: string }[];
  figures?: Record<string, number | string | null | undefined>;
  inputs?: unknown;
  result?: unknown;
  history?: { tool: string; title: string }[];
};

export function analyseFigures(figures: KpiInput) {
  const kpis = calculateKpis(figures);
  const byName = Object.fromEntries(kpis.map((k) => [k.name, k.value]));
  const risk = riskScore({
    currentRatio: byName["Current Ratio"] ?? undefined,
    debtToEquity: byName["Debt-to-Equity"] ?? undefined,
    interestCoverage: byName["Interest Coverage"] ?? undefined,
    cashRatio: byName["Cash Ratio"] ?? undefined,
  });
  const insights: string[] = [];
  const gm = byName["Gross Profit Margin"]; if (gm !== null && gm !== undefined) insights.push(gm >= 40 ? `Gross margin ${gm}% is healthy.` : `Gross margin ${gm}% is thin — review pricing or COGS.`);
  const cr = byName["Current Ratio"]; if (cr !== null && cr !== undefined && cr < 1) insights.push("Current ratio is below 1 — current liabilities exceed current assets.");
  if (kpis.every((k) => k.value === null)) insights.push("No KPI could be calculated: the required inputs are missing. Enter revenue, assets, liabilities and equity to unlock KPIs.");
  return { kpis, risk, insights, source: "Deterministic calculation from the figures you entered. No LLM arithmetic was used." };
}

export function summariseText(text: string, maxSentences = 5): { summary: string; sourceNote: string } {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return { summary: "No text was supplied, so there is nothing to summarise.", sourceNote: "Empty input." };
  // Do not split after abbreviations ("Rs. 1,250,000", "Dr. Khan",
  // "e.g. revenue") — they are not sentence ends.
  const protectedText = clean.replace(
    /\b(Rs|Dr|Mr|Mrs|Ms|No|e\.g|i\.e|approx|fig)\./gi,
    "$1\u0001",
  );
  const sentences = protectedText
    .split(/(?<=[.!?])\s+/)
    .map((x) => x.replace(/\u0001/g, "."))
    .filter(Boolean);
  return { summary: sentences.slice(0, maxSentences).join(" "), sourceNote: `Summary of ${sentences.length} sentence(s) from the document you uploaded. This is an extractive summary — wording comes from your document, not from an external source.` };
}

export function answerFromData(question: string, ctx: EngineContext): { answer: string; sources: string[]; usedLlm: false } {
  const q = question.toLowerCase();
  if (ctx.result !== undefined && /\b(explain|insight|mean|interpret|result)\b/.test(q)) {
    const e = explainResult(ctx.tool ?? "Tool", ctx.inputs, ctx.result);
    const parts = [e.headline + ".", ...e.insights];
    if (e.risks.length) parts.push("Risks to review: " + e.risks.join(" "));
    parts.push("Suggested next actions: " + e.actions.join(" "));
    return { answer: parts.join(" "), sources: ["Your tool result"], usedLlm: false };
  }
  const sources: string[] = [];
  if (ctx.documents?.length) sources.push(...ctx.documents.map((d) => `Document: ${d.name}`));
  if (ctx.figures) sources.push("Figures you entered in this workspace");
  // Keyword routing over the user's own data only.
  if (/\b(kpis?|margin|ratio|profit|roe|roa)\b/.test(q) && ctx.figures) {
    const a = analyseFigures(ctx.figures as KpiInput);
    const lines = a.kpis.filter((k) => k.value !== null).map((k) => `${k.name}: ${k.value}${k.unit}`).join("; ");
    return { answer: lines ? `From your figures: ${lines}. Risk level: ${a.risk.level} (${a.risk.riskPct}%). ${a.insights.join(" ")}` : "I cannot calculate KPIs from the data supplied — the required inputs are missing. Please enter revenue, assets, liabilities and equity.", sources, usedLlm: false };
  }
  if (/\b(summar|summary|document)\b/.test(q) && ctx.documents?.length) {
    const doc = ctx.documents[0];
    const s = doc.text ? (() => { const d = summariseDocument(doc.text); const figs = d.keyFigures.map((f) => `${f.label}: ${f.value}`).join("; "); return { summary: [d.summary, figs && `Key figures: ${figs}.`, d.redFlags.length && `Red flags to review: ${d.redFlags.join(" ")}`].filter(Boolean).join(" "), sourceNote: d.source }; })() : { summary: `I have the document "${doc.name}" recorded, but no extracted text is available for it yet. Upload a CSV/XLSX or paste its text to summarise it.`, sourceNote: "No extracted text." };
    return { answer: s.summary, sources, usedLlm: false };
  }
  if (ctx.history?.length) return { answer: `You have used these tools recently: ${ctx.history.slice(0, 5).map((h) => h.title).join(", ")}. Ask me about a KPI, a document summary, or a calculation and I will answer only from your data.`, sources, usedLlm: false };
  return { answer: "I can only answer from your own data — your uploaded documents, the figures you entered, and your saved calculations. I do not invent market prices, tax rates or external statistics. Upload a document or enter figures, then ask a specific question about them.", sources, usedLlm: false };
}
