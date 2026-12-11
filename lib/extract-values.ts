// LedgerCore AI — pull named numeric values out of extracted documents.
//
// When a user uploads a document inside a tool, the extracted values
// should land in the tool's manual fields (e.g. "Revenue (manual)"),
// not just in a preview. This helper finds "field -> number" pairs in
// extracted rows and/or text, in whatever format real documents use:
//   rows:  ["revenue", "1250000"], ["Revenue", "Rs 1,250,000"]
//   text:  "Revenue 1250000", "Revenue: Rs 1,250,000",
//          "Total Revenue = 50000", "Expenses - 20000",
//          "Revenue Rs. 1,250,000/-", "Total Revenue 1250000 PKR",
//          "Revenue (1,250,000)" (accounting negative),
//          "Revenue 1.250.000" / "Revenue 1.250.000,50" (European),
//          "Revenue 12,50,000" (Pakistani/Indian grouping),
//          "Revenue 1.25 million", "Revenue 12.5 lakh", "Revenue 2 crore",
//          label and value separated by tabs / multiple spaces,
//          value on the next line after the label, and table rows
//          where the number sits in a later column.
// Percentages, dates, years, phone/account numbers are never taken as
// amounts. When a document contains several candidate values for one
// field, the total/final/most-specific one wins and the alternatives
// are reported as ambiguity instead of being silently dropped.
// A value is only returned when it is actually present with a
// parseable number — nothing is invented.

export type NamedValueInput = { text?: string; rows?: string[][] };

export type NamedValueResult = {
  values: Record<string, string>;
  /** Other distinct values found for a field, when the document had more than one. */
  ambiguities: Record<string, string[]>;
};

/** Common financial field aliases, reused across tools. Most specific first. */
export const FINANCIAL_ALIASES: Record<string, string[]> = {
  revenue: [
    "total revenue", "net revenue", "gross revenue", "total sales", "sales revenue",
    "net sales", "revenue", "turnover", "sales", "total income", "income",
  ],
  expenses: [
    "total expenses", "total operating expenses", "operating expenses", "total costs",
    "operating costs", "expenses", "opex", "expense", "costs",
  ],
  assets: ["total assets", "assets"],
  liabilities: ["total liabilities", "liabilities"],
  equity: [
    "total equity", "shareholders equity", "shareholder equity", "owners equity",
    "owner equity", "total capital", "equity", "net worth", "capital",
  ],
  cogs: ["cost of goods sold", "cost of sales", "cogs"],
  cashIn: ["total cash in", "cash in", "cash inflow", "cash inflows", "cash received", "total receipts", "receipts"],
  cashOut: ["total cash out", "cash out", "cash outflow", "cash outflows", "cash paid", "total payments", "payments"],
};

function normaliseName(s: string): string {
  return s
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

const MULTIPLIERS: Record<string, number> = {
  thousand: 1e3, k: 1e3,
  lakh: 1e5, lac: 1e5, lakhs: 1e5,
  million: 1e6, mn: 1e6, m: 1e6,
  crore: 1e7, crores: 1e7,
  billion: 1e9, bn: 1e9, b: 1e9,
  trillion: 1e12,
};

/** Normalise a grouped/decimal number string to a plain numeric string. */
function normaliseNumberString(raw: string): string | null {
  let s = raw.replace(/\s+/g, "");
  const hasDot = s.includes(".");
  const hasComma = s.includes(",");
  if (hasDot && hasComma) {
    // Last separator is the decimal point, the other is grouping:
    // 1,250,000.00 (US) and 1.250.000,50 (European) both work.
    if (s.lastIndexOf(",") > s.lastIndexOf(".")) {
      s = s.replace(/\./g, "").replace(",", ".");
    } else {
      s = s.replace(/,/g, "");
    }
  } else if (hasComma) {
    if (/^\d{1,3}(,\d{3})+$/.test(s) || /^\d{1,2}(,\d{2})*,\d{3}$/.test(s)) {
      s = s.replace(/,/g, ""); // 1,250,000 or 12,50,000 grouping
    } else if (/^\d+,\d{1,2}$/.test(s)) {
      s = s.replace(",", "."); // 1250,50 decimal comma
    } else {
      s = s.replace(/,/g, "");
    }
  } else if (hasDot) {
    if (/^\d{1,3}(\.\d{3}){2,}$/.test(s)) {
      s = s.replace(/\./g, ""); // 1.250.000 European grouping
    }
    // A single dot stays a decimal point (1.250 = 1.25, e.g. ratios).
  }
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  s = s.replace(/\.(\d*?)0+$/, ".$1").replace(/\.$/, "");
  return Number.isFinite(Number(s)) ? s : null;
}

type AmountHit = {
  value: string;
  index: number;
  end: number;
  isPercent: boolean;
  isYearLike: boolean;
};

const DATE_SPAN_RE =
  /\b\d{4}-\d{1,2}-\d{1,2}\b|\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4}\b|\b\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?,?\s+\d{4}\b/gi;

const AMOUNT_RE =
  /(\()?\s*(rs\.?|pkr|usd|eur|gbp|inr|aed|sar|\$|€|£|₹)?\s*(-)?(\d{1,2}(?:,\d{2})+,\d{3}(?:\.\d+)?|\d{1,3}(?:[.,\s]\d{3})+(?:[.,]\d+)?|\d+(?:[.,]\d+)?)\s*(million|billion|trillion|thousand|lakhs?|lac|crores?|bn|mn|k|m|b)?(?![a-z])\s*(%|percent)?\s*(\))?/gi;

/** Scan a text fragment for amount-like tokens, in order. */
function scanAmounts(text: string): AmountHit[] {
  const dateSpans: [number, number][] = [];
  for (const m of text.matchAll(DATE_SPAN_RE)) {
    dateSpans.push([m.index, m.index + m[0].length]);
  }
  const hits: AmountHit[] = [];
  for (const m of text.matchAll(AMOUNT_RE)) {
    const [raw, openParen, currency, minus, numPart, multWord, pct, closeParen] = m;
    const index = m.index;
    const end = index + raw.length;
    if (dateSpans.some(([a, b]) => index < b && end > a)) continue;
    // A number glued to a preceding letter/digit is part of a code
    // (e.g. "Q1", "INV2026"), not an amount.
    const tokenStart = index + (raw.length - raw.trimStart().length);
    const before = text[tokenStart - 1] ?? "";
    if (/[a-z0-9]/i.test(before) && !openParen) continue;
    const digitsOnly = numPart.replace(/[^\d]/g, "");
    // Phone / account numbers: long bare digit runs, or 0/+ led runs
    // with separators and no grouping commas.
    if (!currency && !multWord && digitsOnly.length >= 10 && !numPart.includes(",")) continue;
    if (/^\+/.test(text.slice(Math.max(0, index - 1), index + 1))) continue;
    const normalised = normaliseNumberString(numPart);
    if (normalised === null) continue;
    let value = Number(normalised);
    const mult = multWord ? MULTIPLIERS[multWord.toLowerCase()] : undefined;
    if (mult) value *= mult;
    const negative = (openParen === "(" && closeParen === ")") || minus === "-";
    if (negative && value !== 0) value = -value;
    const isYearLike =
      !currency && !multWord && !pct && /^(19|20)\d{2}$/.test(numPart);
    hits.push({
      value: String(Math.round(value * 100) / 100),
      index,
      end,
      isPercent: Boolean(pct),
      isYearLike,
    });
  }
  return hits;
}

/**
 * Parse a whole cell/string as a number, e.g. "Rs 1,250,000",
 * "(20,000)", "1.25 million", "12.5 lakh". Returns the normalised
 * numeric string, or null when the text is not (mostly) just a number.
 * Percentages are rejected unless `allowPercent` (rate fields).
 */
export function parseAmountString(s: string, allowPercent = false): string | null {
  const t = s.trim();
  if (!t) return null;
  const hits = scanAmounts(t);
  if (hits.length !== 1) return null;
  const hit = hits[0];
  if (hit.isPercent && !allowPercent) return null;
  const rest = (t.slice(0, hit.index) + " " + t.slice(hit.end))
    .replace(/[\s:=|]/g, " ")
    .trim();
  if (rest && !/^(?:\/-|rs\.?|pkr|usd|eur|gbp|cr|dr|only)$/i.test(rest)) return null;
  return hit.value;
}

/**
 * Loose number parsing for tool inputs: accepts commas, spaces,
 * currency, accounting parentheses, lakh/million/crore suffixes and
 * a trailing %. Returns null for blank/non-numeric input.
 */
export function parseLooseNumber(s: string): number | null {
  const t = s.trim();
  if (!t) return null;
  const plain = Number(t);
  if (Number.isFinite(plain)) return plain;
  const parsed = parseAmountString(t, true);
  return parsed === null ? null : Number(parsed);
}

/** First plausible amount in the text after a label. */
function amountAfterLabel(after: string, allowPercent: boolean): AmountHit | null {
  // Only look a short way past the label, and stop at the next label.
  const window = after.slice(0, 90);
  const hits = scanAmounts(window).filter((h) => allowPercent || !h.isPercent);
  for (const hit of hits) {
    if (hit.isYearLike) {
      // "Revenue in 2026 was 1,250,000" — skip the year, keep looking.
      // A bare year with nothing after it is not taken as an amount.
      const context = window.slice(Math.max(0, hit.index - 12), hit.end + 12).toLowerCase();
      if (/\b(in|for|fy|year|period|ended|during)\b/.test(context)) continue;
      if (hits.some((h) => !h.isYearLike)) continue;
      return null;
    }
    return hit;
  }
  return null;
}

type Candidate = { field: string; value: string; score: number; order: number };

const SKIP_CONTEXT_RE =
  /\b(prior|previous|last year|forecast|budget|target|projected|estimated|growth|margin|ratio|per share|eps|expected)\b/i;

export function extractNamedValuesDetailed(
  input: NamedValueInput,
  aliases: Record<string, string[]>,
): NamedValueResult {
  const entries: { field: string; alias: string; norm: string; rank: number; listLen: number }[] = [];
  for (const [field, list] of Object.entries(aliases)) {
    list.forEach((alias, rank) =>
      entries.push({ field, alias, norm: normaliseName(alias), rank, listLen: list.length }),
    );
  }
  entries.sort((a, b) => b.norm.length - a.norm.length);

  const candidates: Candidate[] = [];
  let order = 0;
  const addCandidate = (
    field: string,
    value: string,
    base: number,
    e: { norm: string; rank: number; listLen: number },
  ) => {
    let score = base + (e.listLen - e.rank) * 2 + e.norm.split(" ").length * 3;
    if (/\b(total|final|net)\b/.test(e.norm)) score += 15;
    candidates.push({ field, value, score, order: order++ });
  };
  const allowPercentFor = (field: string) =>
    (aliases[field] ?? []).some((a) => /percent|rate|margin|%/.test(a));

  const rows = input.rows ?? [];

  // (a) Structured rows: ["Revenue", "Rs 1,250,000"] — the label may
  // sit in any cell (e.g. ["1", "Revenue", "", "1,250,000"]) and the
  // number in a later column. All rows are scanned, however many.
  for (const row of rows) {
    if (!row || row.length < 2) continue;
    for (let c = 0; c < row.length; c++) {
      const cell = String(row[c] ?? "");
      const name = normaliseName(cell);
      if (!name) continue;
      for (const e of entries) {
        if (name !== e.norm && !name.startsWith(`${e.norm} `)) continue;
        if (SKIP_CONTEXT_RE.test(name) && !SKIP_CONTEXT_RE.test(e.norm)) continue;
        const exact = name === e.norm;
        // A cell like "Revenue Rs. 1,250,000/-" carries its own value.
        if (!exact) {
          const at = cell.toLowerCase().indexOf(e.alias.split(" ")[0].toLowerCase());
          const hit = amountAfterLabel(cell.slice(at + e.alias.length), allowPercentFor(e.field));
          if (hit) addCandidate(e.field, hit.value, 34, e);
        }
        for (let i = c + 1; i < row.length; i++) {
          const v = parseAmountString(String(row[i] ?? ""), allowPercentFor(e.field));
          if (v !== null) {
            // First numeric column after the label is the value; later
            // columns are usually prior-year/comparison figures.
            addCandidate(e.field, v, exact ? 40 : 34, e);
            break;
          }
        }
        break; // longest matching alias for this cell wins
      }
    }
  }

  const lines: string[] = [];
  if (input.text) lines.push(...input.text.split(/\r?\n/));
  for (const row of rows) if (row && row.length) lines.push(row.join(" "));

  // (b) Column-block layout: a block of label-only lines followed by a
  // block of number-only lines in the same order (some PDFs/OCR).
  const labelEntry = (line: string) => {
    const name = normaliseName(line);
    if (!name || /\d/.test(line)) return null;
    return entries.find((e) => name === e.norm) ?? null;
  };
  for (let i = 0; i < lines.length; i++) {
    if (!labelEntry(lines[i])) continue;
    const labelRun: typeof entries = [];
    let j = i;
    while (j < lines.length) {
      const e = labelEntry(lines[j]);
      if (!e) break;
      labelRun.push(e);
      j++;
    }
    if (labelRun.length < 2) continue;
    const values: string[] = [];
    let k = j;
    while (k < lines.length && values.length < labelRun.length) {
      const v = parseAmountString(lines[k].trim());
      if (v === null) break;
      values.push(v);
      k++;
    }
    if (values.length === labelRun.length) {
      labelRun.forEach((e, idx) => addCandidate(e.field, values[idx], 36, e));
    }
    i = j - 1;
  }

  // (c) Text lines: "Revenue: Rs 1,250,000" — also single-cell rows
  // and CSV-ish lines like "revenue,1250000".
  for (let li = 0; li < lines.length; li++) {
    const line = lines[li];
    const lower = line.toLowerCase();
    const claimed: [number, number][] = [];
    for (const e of entries) {
      const pattern = new RegExp(
        `(?:^|[^a-z0-9])(${e.norm.replace(/ /g, "[\\s\\-_]*")})(?![a-z0-9])`,
        "i",
      );
      const m = pattern.exec(lower);
      if (!m) continue;
      const start = m.index + m[0].length - m[1].length;
      const end = m.index + m[0].length;
      if (claimed.some(([a, b]) => start < b && end > a)) continue;
      // "Prior-period revenue", "revenue growth/margin" etc. are not
      // the plain field value.
      const beforeCtx = lower.slice(Math.max(0, start - 24), start);
      const afterCtx = lower.slice(end, end + 16);
      if (SKIP_CONTEXT_RE.test(beforeCtx) && !SKIP_CONTEXT_RE.test(e.norm)) continue;
      if (/^\s*(growth|margin|ratio|per share)\b/.test(afterCtx)) continue;
      const after = line.slice(end);
      let hit = amountAfterLabel(after, allowPercentFor(e.field));
      if (!hit && !/\d/.test(after) && li + 1 < lines.length) {
        // Value on the next line after the label.
        const v = parseAmountString(lines[li + 1].trim(), allowPercentFor(e.field));
        if (v !== null) hit = { value: v, index: 0, end: 0, isPercent: false, isYearLike: false };
      }
      if (hit) {
        addCandidate(e.field, hit.value, 24, e);
        claimed.push([start, end]);
      }
    }
  }

  const values: Record<string, string> = {};
  const ambiguities: Record<string, string[]> = {};
  const byField = new Map<string, Candidate[]>();
  for (const c of candidates) {
    const list = byField.get(c.field) ?? [];
    list.push(c);
    byField.set(c.field, list);
  }
  for (const [field, list] of byField) {
    // Highest score wins; ties go to the later occurrence (the final
    // total in a statement usually comes last).
    const sorted = [...list].sort((a, b) => b.score - a.score || b.order - a.order);
    values[field] = sorted[0].value;
    const others = [...new Set(sorted.slice(1).map((c) => c.value))].filter(
      (v) => v !== sorted[0].value,
    );
    if (others.length) ambiguities[field] = others;
  }
  return { values, ambiguities };
}

export function extractNamedValues(
  input: NamedValueInput,
  aliases: Record<string, string[]>,
): Record<string, string> {
  return extractNamedValuesDetailed(input, aliases).values;
}
