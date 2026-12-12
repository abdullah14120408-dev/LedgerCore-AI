// LedgerCore AI — deterministic AI insights layer.
// Every statement is computed from the user's own result/document
// values. Nothing is invented: no external figures, rates or
// benchmarks. When an LLM key is configured server-side, the
// assistant API may rephrase these findings; the numbers and flags
// always come from here. Anomaly flags mean "review", never fraud.
import { extractNamedValuesDetailed, FINANCIAL_ALIASES } from "./extract-values.ts";
import type { Txn } from "./formulas.ts";

export type AiExplanation = {
  headline: string;
  insights: string[];
  risks: string[];
  actions: string[];
  source: string;
};

type Leaf = { label: string; value: number };
function flattenNumbers(v: unknown, prefix = "", out: Leaf[] = []): Leaf[] {
  if (typeof v === "number" && Number.isFinite(v)) {
    out.push({ label: prefix || "value", value: v });
  } else if (Array.isArray(v)) {
    v.forEach((x, i) => flattenNumbers(x, `${prefix} ${i + 1}`.trim(), out));
  } else if (v && typeof v === "object") {
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      flattenNumbers(x, prefix ? `${prefix} — ${k}` : k, out);
    }
  } else if (typeof v === "string" && /^-?[\d,]+(\.\d+)?$/.test(v.trim())) {
    const n = Number(v.replace(/,/g, ""));
    if (Number.isFinite(n)) out.push({ label: prefix || "value", value: n });
  }
  return out;
}
const pretty = (s: string) =>
  s.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").trim();
const num = (n: number) =>
  n.toLocaleString("en-US", { maximumFractionDigits: 2 });

export function explainResult(
  tool: string,
  inputs: unknown,
  result: unknown,
): AiExplanation {
  const leaves = flattenNumbers(result);
  const inputLeaves = flattenNumbers(inputs);
  const insights: string[] = [];
  const risks: string[] = [];
  const actions: string[] = [];

  if (!leaves.length) {
    return {
      headline: `${tool}: no numeric result to explain yet.`,
      insights: ["Run the tool with your figures first, then ask for an explanation."],
      risks: [],
      actions: ["Enter your data and run the tool."],
      source: "Deterministic analysis of your result. No figures were invented.",
    };
  }

  const largest = [...leaves].sort((a, b) => Math.abs(b.value) - Math.abs(a.value))[0];
  insights.push(
    `The largest figure in this result is ${pretty(largest.label)} at ${num(largest.value)}.`,
  );

  const negatives = leaves.filter((l) => l.value < 0);
  if (negatives.length) {
    risks.push(
      `Negative figure(s) to review: ${negatives.slice(0, 4).map((l) => `${pretty(l.label)} (${num(l.value)})`).join(", ")}.`,
    );
    actions.push("Check whether each negative figure is expected (for example a loss, outflow or credit balance) or a sign error in the inputs.");
  }

  const find = (re: RegExp) => leaves.find((l) => re.test(l.label));
  const difference = find(/difference|variance|unmatched.*balance/i);
  if (difference) {
    if (Math.abs(difference.value) < 0.005) {
      insights.push("The difference is zero — the two sides agree exactly.");
    } else {
      risks.push(`There is an unexplained difference of ${num(difference.value)} — the sides do not yet agree.`);
      actions.push("Trace the difference to specific transactions before finalising; do not force a match.");
    }
  }

  const margin = find(/margin/i);
  if (margin) {
    insights.push(
      margin.value >= 40
        ? `Margin of ${num(margin.value)}% is strong on the figures entered.`
        : margin.value >= 15
          ? `Margin of ${num(margin.value)}% is moderate — pricing or cost changes would move it quickly.`
          : `Margin of ${num(margin.value)}% is thin — a small cost increase could erase it.`,
    );
    if (margin.value < 15) actions.push("Review pricing and the largest cost lines to protect the margin.");
  }

  const riskPct = find(/risk.*(pct|percent|score)/i);
  if (riskPct) {
    insights.push(`Risk score computed from your ratios is ${num(riskPct.value)}%.`);
    if (riskPct.value >= 60) {
      risks.push("Risk score is high on the entered figures.");
      actions.push("Prioritise liquidity: collect receivables and review upcoming obligations.");
    }
  }

  // Trend across any numeric series inside the result (forecasts etc.)
  const series: number[][] = [];
  const collect = (v: unknown) => {
    if (Array.isArray(v) && v.length >= 3 && v.every((x) => typeof x === "number")) {
      series.push(v as number[]);
    } else if (v && typeof v === "object") {
      Object.values(v as Record<string, unknown>).forEach(collect);
    }
  };
  collect(result);
  for (const s of series.slice(0, 2)) {
    const first = s[0];
    const last = s[s.length - 1];
    if (first !== 0) {
      const change = ((last - first) / Math.abs(first)) * 100;
      insights.push(
        `Series trend: from ${num(first)} to ${num(last)} over ${s.length} points (${change >= 0 ? "+" : ""}${num(Math.round(change * 100) / 100)}%).`,
      );
      if (change <= -20) risks.push("The series falls by more than 20% across the period — review the drivers before relying on it.");
    }
  }

  const zeros = leaves.filter((l) => l.value === 0);
  if (zeros.length) {
    insights.push(`Zero figure(s): ${zeros.slice(0, 4).map((l) => pretty(l.label)).join(", ")} — confirm these are genuinely zero and not missing inputs.`);
  }

  if (inputLeaves.length) {
    insights.push(`This explanation is based on ${inputLeaves.length} input figure(s) and ${leaves.length} result figure(s) from ${tool}.`);
  }
  if (!actions.length) {
    actions.push("Save or export this result, then compare it with the prior period to see the direction of travel.");
  }

  return {
    headline: `${tool} — what this result means`,
    insights,
    risks,
    actions,
    source: "Deterministic analysis of your actual result values. No LLM arithmetic and no external benchmarks were used.",
  };
}

export type DocumentSummary = {
  headline: string;
  keyFigures: { label: string; value: string }[];
  dates: string[];
  parties: string[];
  redFlags: string[];
  summary: string;
  source: string;
};

export function summariseDocument(
  text: string,
  rows?: string[][],
): DocumentSummary {
  const clean = (text ?? "").replace(/\s+/g, " ").trim();
  const { values, ambiguities } = extractNamedValuesDetailed(
    { text, rows },
    FINANCIAL_ALIASES,
  );
  const keyFigures = Object.entries(values).map(([k, v]) => ({
    label: pretty(k),
    value: v,
  }));

  const dates = Array.from(
    new Set(
      clean.match(
        /\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b|\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2},?\s+\d{4}\b|\b\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+\d{4}\b/gi,
      ) ?? [],
    ),
  ).slice(0, 8);

  const parties = new Set<string>();
  for (const m of clean.matchAll(
    /(?:bill(?:ed)?\s+to|invoice\s+to|from|to|customer|supplier|vendor|company)\s*[:\-]\s*([A-Z][A-Za-z0-9&.,'’\- ]{2,60})/gi,
  )) {
    parties.add(m[1].trim().replace(/\s+(invoice|date|total|amount).*$/i, ""));
  }
  for (const m of clean.matchAll(
    /\b([A-Z][A-Za-z0-9&'’\-]+(?:\s+[A-Z][A-Za-z0-9&'’\-]+){0,4}\s+(?:Ltd\.?|Limited|LLC|Inc\.?|Corp\.?|Company|Co\.|Pvt\.?|PLC|GmbH|S\.A\.))(?=[\s,;:]|$)/g,
  )) {
    parties.add(m[1].trim());
  }

  const redFlags: string[] = [];
  const flagWords: [RegExp, string][] = [
    [/\boverdue\b/i, "Document mentions an overdue amount — check the due date and follow up."],
    [/\b(dishonou?red|nsf|insufficient funds|bounced)\b/i, "A dishonoured/NSF item is mentioned — review it before relying on the balance."],
    [/\b(penalty|late fee|fine)\b/i, "A penalty or late fee is mentioned — confirm it is valid and recorded."],
    [/\b(unreconciled|difference|discrepancy|mismatch)\b/i, "A difference/discrepancy is mentioned — trace it, do not force a match."],
    [/\b(urgent|immediate payment|final notice)\b/i, "Urgent/final-notice wording found — verify the sender before paying."],
  ];
  for (const [re, msg] of flagWords) if (re.test(clean)) redFlags.push(msg);
  for (const [field, alts] of Object.entries(ambiguities)) {
    if (alts.length) {
      redFlags.push(
        `${pretty(field)} appears with more than one value (${values[field]} used; also found ${alts.join(", ")}) — confirm which is correct.`,
      );
    }
  }
  if (!keyFigures.length && clean) {
    redFlags.push("No standard financial figures (revenue, expenses, assets, liabilities, equity) were recognised — check the extraction preview.");
  }

  const sentences = clean
    .split(/(?<=[.!?])\s+/)
    .filter((s) => s.length > 25)
    .slice(0, 3)
    .join(" ");

  return {
    headline: "AI document summary",
    keyFigures,
    dates,
    parties: Array.from(parties).slice(0, 6),
    redFlags,
    summary:
      sentences ||
      (rows?.length
        ? `Tabular document with ${rows.length} row(s). Key figures below were extracted from its cells.`
        : "No readable text was extracted, so no summary can be given. No text was invented."),
    source: "Deterministic extraction from your document. Figures are copied from the document, never invented.",
  };
}

export type AnomalyReport = {
  flags: Map<string, string[]>;
  summary: string[];
  benford: { n: number; chiSquare: number; verdict: string } | null;
};

export function detectAnomalies(txns: Txn[], threshold = 100000): AnomalyReport {
  const flags = new Map<string, string[]>();
  const add = (id: string, flag: string) => {
    const list = flags.get(id) ?? [];
    if (!list.includes(flag)) list.push(flag);
    flags.set(id, list);
  };
  const time = (d: string) => {
    const t = Date.parse(d);
    return Number.isNaN(t) ? null : t;
  };

  // Possible duplicate payments: same amount + similar description
  // within 7 days (exact duplicates included).
  const sorted = [...txns].sort((a, b) => (time(a.date) ?? 0) - (time(b.date) ?? 0));
  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      const a = sorted[i];
      const b = sorted[j];
      const ta = time(a.date);
      const tb = time(b.date);
      if (ta === null || tb === null || tb - ta > 7 * 86400000) break;
      if (
        a.amount === b.amount &&
        a.description.trim().toLowerCase() === b.description.trim().toLowerCase() &&
        a.description.trim() !== ""
      ) {
        add(a.id, "Possible duplicate payment — review");
        add(b.id, "Possible duplicate payment — review");
      }
    }
  }

  const amounts = txns.map((t) => Math.abs(t.amount)).filter((n) => n > 0);
  const mean = amounts.length ? amounts.reduce((s, n) => s + n, 0) / amounts.length : 0;
  const sd = amounts.length
    ? Math.sqrt(amounts.reduce((s, n) => s + (n - mean) ** 2, 0) / amounts.length)
    : 0;

  for (const t of txns) {
    const abs = Math.abs(t.amount);
    if (abs >= 1000 && abs % 1000 === 0) add(t.id, "Round amount — review");
    const ts = time(t.date);
    if (ts !== null) {
      const day = new Date(ts).getUTCDay();
      if (day === 0 || day === 6) add(t.id, "Weekend entry — review");
    }
    if (threshold > 0 && abs < threshold && abs >= threshold * 0.9) {
      add(t.id, "Just below approval threshold — review");
    }
    if (abs > threshold) add(t.id, `Amount exceeds threshold of ${num(threshold)} — review`);
    if (!t.description.trim()) add(t.id, "Missing description — review");
    if (amounts.length >= 8 && sd > 0 && abs > mean + 3 * sd) {
      add(t.id, "Statistical outlier versus the rest of this list — review");
    }
  }

  // Benford first-digit check (needs a decent sample to mean anything).
  let benford: AnomalyReport["benford"] = null;
  const firstDigits = amounts
    .filter((n) => n >= 1)
    .map((n) => Number(String(n).replace(".", "").replace(/^0+/, "")[0]))
    .filter((d) => d >= 1 && d <= 9);
  if (firstDigits.length >= 50) {
    const observed = Array(10).fill(0);
    firstDigits.forEach((d) => observed[d]++);
    let chi = 0;
    for (let d = 1; d <= 9; d++) {
      const expected = firstDigits.length * Math.log10(1 + 1 / d);
      chi += (observed[d] - expected) ** 2 / expected;
    }
    benford = {
      n: firstDigits.length,
      chiSquare: Math.round(chi * 100) / 100,
      verdict:
        chi > 15.51
          ? "First-digit distribution differs from Benford's law more than chance would suggest — review the underlying entries. This is not evidence of fraud by itself."
          : "First-digit distribution is consistent with Benford's law for this sample size.",
    };
  }

  const flagged = flags.size;
  const summary = [
    `${flagged} of ${txns.length} transaction(s) flagged for review. Every flag means "check this", never "this is fraud".`,
  ];
  if (benford) summary.push(`Benford check on ${benford.n} amounts: ${benford.verdict}`);
  else if (txns.length) summary.push("Benford check needs at least 50 amounts, so it was not run on this list.");

  return { flags, summary, benford };
}
