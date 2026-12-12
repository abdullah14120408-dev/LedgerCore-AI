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
    // OCR digit-for-letter inside a word: "liabi1ities", "tota1 assets".
    .replace(/(?<=[a-z])1(?=[a-z])/g, "l")
    .replace(/(?<=[a-z])0(?=[a-z])/g, "o")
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
  raw: string;
};

/**
 * OCR digit repair, length-preserving so hit indices stay valid:
 * a token that is numeric in shape but contains O/o for 0 or l/I/|
 * for 1 ("1,25O,OOO", "4OO,OOO", "l,250,000") is mapped to digits.
 * Ordinary words are untouched (they contain other letters, or have
 * no digit/separator to anchor them as a number).
 */
function repairOcrDigits(text: string): string {
  return text.replace(/[A-Za-z0-9|][A-Za-z0-9|.,]*/g, (token) => {
    if (!/^[0-9OoIl|.,]+$/.test(token)) return token;
    if (!/[OoIl|]/.test(token)) return token;
    const hasDigit = /\d/.test(token);
    const hasSep = /[.,]/.test(token);
    // "Oil"/"lo" (no digit, no separator) is a word, not a number.
    if (!hasDigit && !hasSep) return token;
    // A lone separator shape like "l." is not a number either.
    if (!hasDigit && !/[.,]\d/.test(token.replace(/[OoIl|]/g, "0"))) return token;
    return token.replace(/[Oo]/g, "0").replace(/[lI|]/g, "1");
  });
}

const DATE_SPAN_RE =
  /\b\d{4}-\d{1,2}-\d{1,2}\b|\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4}\b|\b\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?,?\s+\d{4}\b/gi;

const AMOUNT_RE =
  /(\()?\s*(rs\.?|pkr|usd|eur|gbp|inr|aed|sar|\$|€|£|₹)?\s*(-)?(\d{1,2}(?:,\d{2})+,\d{3}(?:\.\d+)?|\d{1,3}(?:[.,]\d{3})+(?:[.,]\d+)?|\d{1,3}(?:\s\d{3})+(?:[.,]\d+)?|\d{1,3}\s+,\d{3}(?:,\d{3})*(?:\.\d+)?|\d{1,3},\s+\d{3}(?:,\d{3})+(?:\.\d+)?|\d+,\d{1,2}(?!\d)|\d+(?:\.\d+)?)(?:\s*(million|billion|trillion|thousand|lakhs?|lac|crores?|bn|mn|k|m|b)(?![a-z]))?\s*(%|percent)?(?:\s*(pkr|usd|eur|gbp|inr|aed|sar|rs\.?))?(x(?![a-z]))?(-(?!\d))?\s*(\))?/gi;

/** Scan a text fragment for amount-like tokens, in order. */
function scanAmounts(rawText: string): AmountHit[] {
  const text = repairOcrDigits(rawText);
  const dateSpans: [number, number][] = [];
  for (const m of text.matchAll(DATE_SPAN_RE)) {
    dateSpans.push([m.index, m.index + m[0].length]);
  }
  const hits: AmountHit[] = [];
  for (const m of text.matchAll(AMOUNT_RE)) {
    const [raw, openParen, currency, minus, numPart, multWord, pct, currSuffix, , trailMinus, closeParen] = m;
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
    const negative =
      (openParen === "(" && closeParen === ")") || minus === "-" || trailMinus === "-";
    if (negative && value !== 0) value = -value;
    const isYearLike =
      !currency && !currSuffix && !multWord && !pct && /^(19|20)\d{2}$/.test(numPart);
    hits.push({
      value: String(Math.round(value * 100) / 100),
      index,
      end,
      isPercent: Boolean(pct),
      isYearLike,
      raw,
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
  const ratio = t.match(/^(-?\d+(?:\.\d+)?)\s*:\s*1$/);
  if (ratio) return ratio[1];
  const hits = scanAmounts(t);
  if (hits.length !== 1) return null;
  const hit = hits[0];
  if (hit.isPercent && !allowPercent) return null;
  if ((t.includes("(") && !t.includes(")")) || (t.includes(")") && !t.includes("("))) return null;
  const rest = (t.slice(0, hit.index) + " " + t.slice(hit.end))
    .replace(/[\s=|]/g, " ")
    .trim();
  if (rest && !/^(?:\/-|rs\.?|pkr|usd|eur|gbp|cr|dr|only|x|:\s*1|:|[,;])$/i.test(rest)) return null;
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
function amountAfterLabel(
  after: string,
  allowPercent: boolean,
  opts?: { limit?: number; skipRanges?: [number, number][] },
): AmountHit | null {
  // Look a bounded way past the label (narrative cases put prose
  // between label and value), but never past the next label
  // (opts.limit) or into the next sentence — that amount belongs to
  // something else ("Revenue was strong. Expenses were 400,000.").
  let window = after.slice(0, Math.min(180, opts?.limit ?? 180));
  const sentenceEnd = window.search(/\.\s+(?=[A-Z])/);
  if (sentenceEnd >= 0) window = window.slice(0, sentenceEnd + 1);
  const hits = scanAmounts(window).filter((h) => allowPercent || !h.isPercent);
  for (let i = 0; i < hits.length; i++) {
    const hit = hits[i];
    // Amount belonging to a skipped label (e.g. prior-period figure
    // mentioned between this label and its own value).
    if (opts?.skipRanges?.some(([a, b]) => hit.index >= a && hit.index < b)) continue;
    // Note/reference numbers: "Revenue (note 12) 1,250,000",
    // "Revenue 12 1,250,000" (note column in a statement line).
    const beforeHit = window.slice(Math.max(0, hit.index - 16), hit.index);
    if (/\b(note|notes|ref|reference|no\.?|#)\s*\(?\s*$/i.test(beforeHit)) continue;
    const later = hits.slice(i + 1).filter((h) => !h.isYearLike);
    if (
      later.length &&
      /^\s*\(\s*\d{1,3}\s*\)\s*$/.test(hit.raw) &&
      !/[.,]/.test(hit.raw)
    ) {
      continue; // parenthesised note number, not a negative amount
    }
    if (
      later.length &&
      /^\s*\d{1,2}\s*$/.test(hit.raw) &&
      later.some((h) => /[.,]|rs|pkr|\$|€|£/i.test(h.raw))
    ) {
      continue; // bare note-column integer before the real amount
    }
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
  // Header awareness: a year header row ("", "2025", "2026") makes
  // the latest-year column the value, and a Note/Ref column is never
  // taken as an amount.
  const yearByCol = new Map<number, number>();
  const noteCols = new Set<number>();
  for (const row of rows.slice(0, 6)) {
    if (!row) continue;
    const years = row
      .map((cell, i) => {
        const m = String(cell ?? "").trim().match(/^(?:fy\s*)?((?:19|20)\d{2})$/i);
        return m ? { i, year: Number(m[1]) } : null;
      })
      .filter((x): x is { i: number; year: number } => x !== null);
    if (years.length >= 2) years.forEach(({ i, year }) => yearByCol.set(i, year));
    row.forEach((cell, i) => {
      if (/^(note|notes|ref|reference)$/i.test(String(cell ?? "").trim())) noteCols.add(i);
    });
  }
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
        const numeric: { i: number; v: string; raw: string }[] = [];
        for (let i = c + 1; i < row.length; i++) {
          if (noteCols.has(i)) continue;
          const raw = String(row[i] ?? "");
          const v = parseAmountString(raw, allowPercentFor(e.field));
          if (v !== null) numeric.push({ i, v, raw: raw.trim() });
        }
        if (numeric.length) {
          let chosen = numeric[0];
          const yearCols = numeric.filter((n) => yearByCol.has(n.i));
          if (yearCols.length) {
            // Latest year column wins, wherever it sits.
            chosen = yearCols.reduce((a, b) =>
              (yearByCol.get(b.i) ?? 0) > (yearByCol.get(a.i) ?? 0) ? b : a,
            );
          } else if (numeric.length > 1) {
            // Skip a leading year cell or bare note-number cell when a
            // formatted amount follows: ["Revenue","2026","1,250,000"],
            // ["Revenue","12","1,250,000"].
            const first = numeric[0];
            const rest = numeric.slice(1);
            if (
              /^(19|20)\d{2}$/.test(first.raw) ||
              (/^\d{1,2}$/.test(first.raw) &&
                rest.some((n) => /[.,]|rs|pkr|\$|€|£/i.test(n.raw)))
            ) {
              chosen = rest[0];
            }
          }
          // Otherwise the first numeric column after the label is the
          // value; later columns are usually comparison figures.
          addCandidate(e.field, chosen.v, exact ? 40 : 34, e);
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
  // and CSV-ish lines like "revenue,1250000". Every occurrence of a
  // label on the line is considered (narrative cases mention a label
  // in a growth/prior context before giving its real value), an
  // amount is never taken from past the next label or sentence, and
  // amounts belonging to skipped (prior/forecast/…) labels are
  // skipped over rather than mistaken for this label's value.
  type Occurrence = {
    e: (typeof entries)[number];
    start: number;
    end: number;
    skip: boolean;
  };
  for (let li = 0; li < lines.length; li++) {
    const line = lines[li];
    // OCR digit-for-letter inside words, length-preserving.
    const lower = line
      .toLowerCase()
      .replace(/(?<=[a-z])1(?=[a-z])/g, "l")
      .replace(/(?<=[a-z])0(?=[a-z])/g, "o");
    const found: Occurrence[] = [];
    for (const e of entries) {
      const pattern = new RegExp(
        `(?:^|[^a-z0-9])(${e.norm.replace(/ /g, "[\\s\\-_]*")})(?![a-z0-9])`,
        "gi",
      );
      for (const m of lower.matchAll(pattern)) {
        const start = m.index + m[0].length - m[1].length;
        const end = m.index + m[0].length;
        const beforeCtx = lower.slice(Math.max(0, start - 24), start);
        const afterCtx = lower.slice(end, end + 16);
        // Skip context must sit immediately before the label
        // ("prior-period revenue", "forecast revenue") — a skip word
        // earlier in the sentence ("revenue growth … took revenue
        // to 1,250,000") does not taint this occurrence.
        const skipBefore =
          /\b(prior|previous|last year|forecast|budget|target|projected|estimated|expected)([-\s](period|year))?\s*$/i.test(
            beforeCtx,
          );
        const skip =
          (skipBefore && !SKIP_CONTEXT_RE.test(e.norm)) ||
          (/^\s*\(?\s*(growth|margin|ratio|per share|forecast|budget|target|expected|projected|expenditure|under management)\b/.test(
            afterCtx,
          ) &&
            !SKIP_CONTEXT_RE.test(e.norm));
        found.push({ e, start, end, skip });
      }
    }
    // Longest alias wins where occurrences overlap ("total assets"
    // over the "assets" inside it).
    found.sort((a, b) => b.end - b.start - (a.end - a.start) || a.start - b.start);
    const occurrences: Occurrence[] = [];
    for (const occ of found) {
      if (occurrences.some((o) => occ.start < o.end && occ.end > o.start)) continue;
      occurrences.push(occ);
    }
    occurrences.sort((a, b) => a.start - b.start);
    if (!occurrences.length) continue;

    // "Revenue and expenses were 1,250,000 and 400,000 respectively."
    const done = new Set<Occurrence>();
    const respectivelyAt = line.search(/\brespectively\b/i);
    if (respectivelyAt >= 0) {
      const labels = occurrences.filter((o) => !o.skip && o.end <= respectivelyAt);
      const lastLabelEnd = labels.length ? labels[labels.length - 1].end : 0;
      const amounts = scanAmounts(line).filter(
        (h) =>
          !h.isPercent && !h.isYearLike && h.index >= lastLabelEnd && h.end <= respectivelyAt,
      );
      const amountBetweenLabels = scanAmounts(line).some(
        (h) =>
          !h.isPercent &&
          labels.length > 1 &&
          h.index >= labels[0].end &&
          h.index < lastLabelEnd,
      );
      if (labels.length >= 2 && amounts.length >= labels.length && !amountBetweenLabels) {
        labels.forEach((occ, idx) => {
          addCandidate(occ.e.field, amounts[idx].value, 30, occ.e);
          done.add(occ);
        });
      }
    }

    // Ranges (absolute) of amounts owned by skipped labels.
    const skipRangesAbs: [number, number][] = [];
    occurrences.forEach((occ, idx) => {
      if (!occ.skip) return;
      const next = occurrences[idx + 1];
      const hit = amountAfterLabel(line.slice(occ.end), allowPercentFor(occ.e.field), {
        limit: next ? next.start - occ.end : undefined,
      });
      if (hit) skipRangesAbs.push([occ.start, occ.end + hit.end]);
    });

    occurrences.forEach((occ, idx) => {
      if (occ.skip || done.has(occ)) return;
      const after = line.slice(occ.end);
      const nextLive = occurrences.slice(idx + 1).find((o) => !o.skip);
      let hit = amountAfterLabel(after, allowPercentFor(occ.e.field), {
        limit: nextLive ? nextLive.start - occ.end : undefined,
        skipRanges: skipRangesAbs
          .filter(([a]) => a >= occ.end)
          .map(([a, b]): [number, number] => [a - occ.end, b - occ.end]),
      });
      if (!hit && idx === 0) {
        // Value before the label: "1,250,000 was the revenue",
        // "Rs 1,250,000 in revenue".
        const before = scanAmounts(line.slice(0, occ.start)).filter(
          (h) => !h.isPercent && !h.isYearLike,
        );
        const nearest = before[before.length - 1];
        if (nearest) {
          const between = line.slice(nearest.end, occ.start);
          if (
            /^[\s,;:]*((was|is|were|are|in|of|the|total|amounted to)[\s,;:]+)*$/i.test(between)
          ) {
            hit = nearest;
          }
        }
      }
      if (!hit && li + 1 < lines.length && !nextLive) {
        // Value on the next line after the label (wrapped narrative
        // or label/value column layout).
        const v = parseAmountString(lines[li + 1].trim(), allowPercentFor(occ.e.field));
        if (v !== null) {
          hit = { value: v, index: 0, end: 0, isPercent: false, isYearLike: false, raw: v };
        }
      }
      if (hit) addCandidate(occ.e.field, hit.value, 24, occ.e);
    });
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

/**
 * A numeric series (history values for forecasting) from a document.
 * Unlike "every number in the document", years, dates, percentages,
 * note references and index columns are excluded, and for a table
 * the value column is chosen over the year/label columns:
 *   rows: [["Year","Revenue"],["2024","100"],["2025","110"]] -> [100,110]
 *   text: "Jan 100\nFeb 110" -> [100,110]; "100, 110, 105" -> all.
 * Returns [] when no plausible series is present — never invents.
 */
export function extractNumberSeries(input: NamedValueInput): number[] {
  const rows = (input.rows ?? []).filter((r) => r && r.length);
  if (rows.length >= 2) {
    const header = rows[0].map((c) => normaliseName(String(c ?? "")));
    const isFieldValue =
      header.some((h) => /^(field|item|particulars|description)$/.test(h)) &&
      header.some((h) => /^(value|amount)$/.test(h));
    if (!isFieldValue) {
      const width = Math.max(...rows.map((r) => r.length));
      let best: { score: number; values: number[] } | null = null;
      for (let col = 0; col < width; col++) {
        const values: number[] = [];
        for (const row of rows.slice(1)) {
          const v = parseAmountString(String(row[col] ?? ""));
          if (v !== null) values.push(Number(v));
        }
        if (values.length < 2) continue;
        const head = header[col] ?? "";
        const allYears = values.every(
          (v) => Number.isInteger(v) && v >= 1900 && v <= 2099,
        );
        if (allYears && /year|date|period|fy/.test(head)) continue;
        if (/^(note|notes|ref|reference|no|number)$/.test(head)) continue;
        // A 0,1,2,… / 1,2,3,… period column is not data.
        if (
          col === 0 &&
          values.every((v, i) => v === i || v === i + 1) &&
          /year|period|month|index|no|number|^$/.test(head)
        ) {
          continue;
        }
        let score = values.length;
        if (/revenue|sales|value|amount|gdp|index|income|total|cash flow|flow/.test(head)) score += 100;
        if (allYears) score -= 50;
        if (!best || score > best.score) best = { score, values };
      }
      // A single labelled row of values can be the series instead:
      // ["Revenue","100","110","105"].
      for (const row of rows) {
        const nums = row
          .slice(1)
          .map((c) => parseAmountString(String(c ?? "")))
          .filter((v): v is string => v !== null)
          .map(Number);
        if (nums.length >= 3 && (!best || nums.length > best.values.length)) {
          best = { score: nums.length, values: nums };
        }
      }
      if (best) return best.values;
    }
  }
  if (input.text) {
    const out: number[] = [];
    for (const line of input.text.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const hits = scanAmounts(trimmed).filter((h) => !h.isPercent && !h.isYearLike);
      if (!hits.length) continue;
      const isPureList = /^[\d\s,;.()\-+]+$/.test(trimmed);
      if (isPureList) {
        out.push(...hits.map((h) => Number(h.value)));
      } else if (hits.length === 1) {
        // "Jan 100", "2024 revenue 100" (year already excluded).
        const before = trimmed.slice(Math.max(0, hits[0].index - 16), hits[0].index);
        if (!/\b(note|ref|no\.?|#)\s*\(?\s*$/i.test(before)) out.push(Number(hits[0].value));
      }
      // Lines with several amounts and labels are ambiguous; they are
      // skipped rather than guessed into the series.
    }
    return out;
  }
  return [];
}

export type TaxBracketLike = { upTo: number | null; ratePercent: number };

/**
 * Tax brackets from a document, in the shapes real schedules use:
 *   "600000,0" / "above,5"            (upTo,ratePercent per line)
 *   "Up to 600,000: 0%"
 *   "600,001 to 1,200,000: 2.5%"
 *   "Above 1,200,000: 5%"             (top bracket, upTo null)
 *   rows: [["600000","0"],["above","5"]]
 * Only lines that actually look like brackets are taken; prose in
 * the same document is ignored. Returns [] when none are found.
 */
export function extractTaxBrackets(input: NamedValueInput): TaxBracketLike[] {
  const brackets: TaxBracketLike[] = [];
  const add = (upTo: number | null, rate: number) => {
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) return;
    if (upTo !== null && (!Number.isFinite(upTo) || upTo <= 0)) return;
    if (!brackets.some((b) => b.upTo === upTo && b.ratePercent === rate)) {
      brackets.push({ upTo, ratePercent: rate });
    }
  };
  const lines: string[] = [];
  if (input.text) lines.push(...input.text.split(/\r?\n/));
  for (const row of input.rows ?? []) {
    if (!row || row.length < 2) continue;
    const cells = row.map((c) => String(c ?? "").trim());
    const last = cells[cells.length - 1];
    const rate = parseAmountString(last, true);
    const upRaw = cells[cells.length - 2];
    if (rate !== null && /^(above|over|inf(inity)?|)$/i.test(upRaw)) {
      if (last.includes("%") || cells.length === 2) add(null, Number(rate));
      continue;
    }
    const upTo = parseAmountString(upRaw);
    if (rate !== null && upTo !== null && Number(rate) <= 100) {
      // Require a bracket signal so field/value tables are not
      // mistaken for a tax schedule.
      if (last.includes("%") || /bracket|up ?to|rate|tax/i.test(cells.join(" "))) {
        add(Number(upTo), Number(rate));
      }
    }
  }
  for (const rawLine of lines) {
    const line = repairOcrDigits(rawLine.trim());
    if (!line) continue;
    let m: RegExpMatchArray | null;
    if ((m = line.match(/^(?:above|over|exceeding)\s+[\d,.\s]+?[:\-]?\s*(\d+(?:\.\d+)?)\s*(?:%|percent)/i))) {
      add(null, Number(m[1]));
    } else if ((m = line.match(/^above\s*,\s*(\d+(?:\.\d+)?)\s*%?$/i))) {
      add(null, Number(m[1]));
    } else if (
      (m = line.match(
        /^(?:up\s*to\s+)?([\d][\d,.\s]*?)\s*(?:to|-|–|—)\s*([\d][\d,.\s]*?)[:\-]?\s*(\d+(?:\.\d+)?)\s*(?:%|percent)/i,
      ))
    ) {
      const upTo = parseLooseNumber(m[2]);
      if (upTo !== null) add(upTo, Number(m[3]));
    } else if (
      (m = line.match(/^up\s*to\s+([\d][\d,.\s]*?)[:\-]?\s*(\d+(?:\.\d+)?)\s*(?:%|percent)/i))
    ) {
      const upTo = parseLooseNumber(m[1]);
      if (upTo !== null) add(upTo, Number(m[2]));
    } else if (
      (m = line.match(/^(\d+(?:\.\d+)?)\s*(?:%|percent)\s+(?:up\s*to\s+)?([\d][\d,.\s]*)$/i))
    ) {
      const upTo = parseLooseNumber(m[2]);
      if (upTo !== null) add(upTo, Number(m[1]));
    } else if ((m = line.match(/^([\d][\d,]*)\s*,\s*(\d+(?:\.\d+)?)\s*%?$/))) {
      // App format "upTo,ratePercent"; the rate is the last segment.
      const upTo = parseLooseNumber(m[1]);
      const rate = Number(m[2]);
      if (upTo !== null && upTo > 100 && rate <= 100) add(upTo, rate);
    }
  }
  brackets.sort((a, b) => (a.upTo ?? Infinity) - (b.upTo ?? Infinity));
  return brackets;
}

/**
 * Parse a user-typed number list ("1,250,000, 900,000",
 * "-100,000, 30,000", "(20,000); 30,000", "12.5 lakh, 400k").
 * Grouped thousands commas are part of the number, never list
 * separators — the naive split/rejoin approach turned
 * "1,250,000, 900,000" into [1250, 0, 900000]. Throws on any
 * non-numeric token instead of silently dropping it.
 */
export function parseNumberList(text: string): number[] {
  const hits = scanAmounts(text);
  if (!hits.length) throw new Error("Enter at least one number, separated by commas.");
  let residual = "";
  let pos = 0;
  for (const hit of hits) {
    residual += text.slice(pos, hit.index);
    pos = hit.end;
  }
  residual += text.slice(pos);
  const leftover = residual.replace(/[\s,;|]/g, "");
  if (leftover) {
    throw new Error(`"${leftover}" is not a valid number in the list.`);
  }
  return hits.map((h) => Number(h.value));
}
