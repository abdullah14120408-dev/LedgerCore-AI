"use client";
import { useEffect, useState } from "react";
import { btnGhostCls } from "./ui";
import { explainResult, summariseDocument, type AiExplanation, type DocumentSummary } from "../lib/ai-insights";
import { checkUsage, incrementUsage } from "../lib/usage";

type Usage = { allowed: boolean; used: number; limit: number; plan: string };

function useAiUsage() {
  const [usage, setUsage] = useState<Usage | null>(null);
  useEffect(() => { setUsage(checkUsage("aiRequests")); }, []);
  return [usage, setUsage] as const;
}

async function askAssistant(question: string, context: unknown): Promise<{ answer: string; usedLlm: boolean; note?: string }> {
  const res = await fetch("/api/assistant", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question, context }),
  });
  const data = (await res.json()) as { answer?: string; usedLlm?: boolean; note?: string };
  if (!res.ok) throw new Error(data.answer ?? `AI request failed (${res.status}).`);
  return { answer: data.answer ?? "", usedLlm: Boolean(data.usedLlm), note: data.note };
}

/** "Explain with AI" panel shown after a tool result. Counts against
 * the plan's monthly AI-request limit (local counter + server
 * enforcement in /api/assistant when signed in). */
export default function AiInsights({
  tool,
  workspace,
  inputs,
  result,
}: {
  tool: string;
  workspace: string;
  inputs: unknown;
  result: unknown;
}) {
  const [usage, setUsage] = useUsageState();
  const [explanation, setExplanation] = useState<AiExplanation | null>(null);
  const [llmText, setLlmText] = useState("");
  const [label, setLabel] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function run() {
    const check = checkUsage("aiRequests");
    setUsage(check);
    if (!check.allowed) {
      setError(`Monthly AI limit reached for your plan (${check.plan}): ${check.used}/${check.limit} used. Upgrade to Pro or Business for more AI insights.`);
      return;
    }
    setBusy(true);
    setError("");
    const local = explainResult(tool, inputs, result);
    setExplanation(local);
    try {
      const data = await askAssistant(
        `Explain this ${tool} result in plain professional English. Use only the supplied figures.`,
        { workspace, tool, inputs, result },
      );
      incrementUsage("aiRequests");
      setUsage(checkUsage("aiRequests"));
      setLlmText(data.usedLlm ? data.answer : "");
      setLabel(
        data.usedLlm
          ? "AI insights — LLM-enhanced (OpenAI), numbers computed deterministically"
          : "AI insights — rule-based analysis of your figures (no LLM key configured on the server yet)",
      );
    } catch (e) {
      setLabel("AI insights — rule-based analysis of your figures");
      setError(e instanceof Error ? e.message : "AI request failed; showing the deterministic analysis.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={btnGhostCls} disabled={busy} onClick={() => void run()}>
          {busy ? "Analysing…" : "Explain with AI"}
        </button>
        {usage && (
          <span className="text-xs text-slate-500">
            AI requests this month: {usage.used}/{usage.limit} ({usage.plan} plan)
          </span>
        )}
      </div>
      {error && <p className="mt-2 text-sm text-red-700 dark:text-red-300">{error}</p>}
      {explanation && (
        <section className="mt-3 rounded-xl border border-[#0f6cbd]/30 bg-blue-50/60 p-4 dark:border-teal-400/30 dark:bg-slate-900/60">
          <h3 className="font-bold text-[#0a0a0f] dark:text-slate-100">{explanation.headline}</h3>
          <p className="mt-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
            {explanation.insights.map((x) => <li key={x}>{x}</li>)}
          </ul>
          {explanation.risks.length > 0 && (
            <>
              <h4 className="mt-3 text-sm font-bold">Risks to review</h4>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
                {explanation.risks.map((x) => <li key={x}>{x}</li>)}
              </ul>
            </>
          )}
          <h4 className="mt-3 text-sm font-bold">Suggested next actions</h4>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
            {explanation.actions.map((x) => <li key={x}>{x}</li>)}
          </ul>
          {llmText && <p className="mt-3 whitespace-pre-wrap text-sm">{llmText}</p>}
          <p className="mt-3 text-xs text-slate-500">{explanation.source}</p>
        </section>
      )}
    </div>
  );
}

function useUsageState() {
  return useAiUsage();
}

/** AI summary for an uploaded document in My Documents. */
export function AiDocumentSummary({ name, text, rows }: { name: string; text?: string; rows?: string[][] }) {
  const [usage, setUsage] = useAiUsage();
  const [summary, setSummary] = useState<DocumentSummary | null>(null);
  const [label, setLabel] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function run() {
    const check = checkUsage("aiRequests");
    setUsage(check);
    if (!check.allowed) {
      setError(`Monthly AI limit reached for your plan (${check.plan}): ${check.used}/${check.limit} used. Upgrade to Pro or Business for more AI summaries.`);
      return;
    }
    setBusy(true);
    setError("");
    setSummary(summariseDocument(text ?? "", rows));
    try {
      const data = await askAssistant(
        `Summarise this document for a finance professional. Use only its contents.`,
        { documents: [{ name, text: (text ?? "").slice(0, 12000) }] },
      );
      incrementUsage("aiRequests");
      setUsage(checkUsage("aiRequests"));
      setLabel(
        data.usedLlm
          ? "AI document summary — LLM-enhanced (OpenAI), figures extracted deterministically"
          : "AI document summary — rule-based extraction (no LLM key configured on the server yet)",
      );
      if (data.usedLlm && data.answer) {
        setSummary((prev) => (prev ? { ...prev, summary: data.answer } : prev));
      }
    } catch (e) {
      setLabel("AI document summary — rule-based extraction");
      setError(e instanceof Error ? e.message : "AI request failed; showing the deterministic summary.");
    } finally {
      setBusy(false);
    }
  }

  if (!text && !rows?.length) return null;
  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={btnGhostCls} disabled={busy} onClick={() => void run()}>
          {busy ? "Summarising…" : "AI Summary"}
        </button>
        {usage && <span className="text-xs text-slate-500">AI requests: {usage.used}/{usage.limit} ({usage.plan})</span>}
      </div>
      {error && <p className="mt-2 text-sm text-red-700 dark:text-red-300">{error}</p>}
      {summary && (
        <section className="mt-3 rounded-xl border border-[#0f6cbd]/30 bg-blue-50/60 p-4 dark:border-teal-400/30 dark:bg-slate-900/60">
          <h3 className="font-bold text-[#0a0a0f] dark:text-slate-100">{summary.headline}</h3>
          <p className="mt-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
          <p className="mt-2 text-sm">{summary.summary}</p>
          {summary.keyFigures.length > 0 && (
            <ul className="mt-2 space-y-1 text-sm">
              {summary.keyFigures.map((f) => (
                <li key={f.label}><span className="font-semibold">{f.label}:</span> {f.value}</li>
              ))}
            </ul>
          )}
          {summary.parties.length > 0 && <p className="mt-2 text-sm"><span className="font-semibold">Parties:</span> {summary.parties.join("; ")}</p>}
          {summary.dates.length > 0 && <p className="mt-1 text-sm"><span className="font-semibold">Dates:</span> {summary.dates.join("; ")}</p>}
          {summary.redFlags.length > 0 && (
            <>
              <h4 className="mt-3 text-sm font-bold">Red flags to review</h4>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
                {summary.redFlags.map((x) => <li key={x}>{x}</li>)}
              </ul>
            </>
          )}
          <p className="mt-3 text-xs text-slate-500">{summary.source}</p>
        </section>
      )}
    </div>
  );
}
