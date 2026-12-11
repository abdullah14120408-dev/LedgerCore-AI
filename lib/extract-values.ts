// LedgerCore AI — pull named numeric values out of extracted documents.
//
// When a user uploads a document inside a tool, the extracted values
// should land in the tool's manual fields (e.g. "Revenue (manual)"),
// not just in a preview. This helper finds "field -> number" pairs in
// extracted rows and/or text, e.g.:
//   rows:  ["revenue", "1250000"], ["Revenue", "Rs 1,250,000"]
//   text:  "Revenue 1250000", "Revenue: Rs 1,250,000",
//          "Total Revenue = 50000", "Expenses - 20000",
//          "Revenue Rs. 1,250,000/-", "Total Revenue 1250000 PKR",
//          label and value separated by tabs / multiple spaces,
//          value on the next line after the label, and table rows
//          where the number sits in a later column.
// Commas, currency words (Rs, PKR, $, USD) are stripped; a value in
// parentheses, e.g. "(20,000)", is negative. A value is only returned
// when it is actually present with a parseable number — nothing is
// invented. First match wins per field.

export type NamedValueInput = { text?: string; rows?: string[][] };

/** Common financial field aliases, reused across tools. */
export const FINANCIAL_ALIASES: Record<string, string[]> = {
  revenue: ["total revenue", "revenue", "sales revenue", "net sales", "sales", "income"],
  expenses: ["total expenses", "operating expenses", "expenses", "opex", "expense"],
  assets: ["total assets", "assets"],
  liabilities: ["total liabilities", "liabilities"],
  equity: ["total equity", "shareholders equity", "shareholder equity", "owners equity", "equity"],
  cogs: ["cost of goods sold", "cost of sales", "cogs"],
  cashIn: ["total cash in", "cash in", "cash inflow", "cash inflows", "cash received"],
  cashOut: ["total cash out", "cash out", "cash outflow", "cash outflows", "cash paid"],
};

function normaliseName(s: string): string {
  return s
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

/**
 * Parse a number token at the start of `s` (after optional separators
 * and currency). Returns the normalised numeric string, or null.
 * `allowBareDashSeparator` distinguishes "Expenses - 20000" (dash is a
 * separator) from "Expenses: -20000" (minus is the sign).
 */
function parseLeadingNumber(s: string): string | null {
  let rest = s;
  // Separators between the field name and its value.
  const sep = rest.match(/^[\s:=|,\t]+/);
  const hadStrongSep = !!sep && /[:=]/.test(sep[0]);
  if (sep) rest = rest.slice(sep[0].length);
  // A spaced dash is a separator ("Expenses - 20000"); an attached
  // minus after ":" or "=" is a sign ("Expenses: -20000").
  if (!hadStrongSep) {
    const dashSep = rest.match(/^[-\u2013\u2014]\s+/);
    if (dashSep) rest = rest.slice(dashSep[0].length);
  }
  // Currency words/symbols.
  rest = rest.replace(/^(?:rs\.?|pkr|usd|\$|€|£)\s*/i, "");
  const m = rest.match(/^(\()?\s*(-)?\s*(\d[\d,]*(?:\.\d+)?)\s*(\))?/);
  if (!m) return null;
  const digits = m[3].replace(/,/g, "").replace(/\.(\d*?)0+$/, ".$1").replace(/\.$/, "");
  if (!Number.isFinite(Number(digits))) return null;
  const negative = (m[1] === "(" && m[4] === ")") || m[2] === "-";
  return negative && Number(digits) !== 0 ? `-${digits}` : digits;
}

/** Parse a whole cell as a number, e.g. "Rs 1,250,000" or "(20,000)". */
function parseCellNumber(cell: string): string | null {
  const t = cell.trim();
  if (!t) return null;
  const v = parseLeadingNumber(t);
  if (v === null) return null;
  // The cell must be (mostly) just the number — reject cells where a
  // lot of other text follows, e.g. "2026 report".
  const rest = t
    .replace(/^(?:rs\.?|pkr|usd|\$|€|£)\s*/i, "")
    .replace(/^\(?\s*-?\s*\d[\d,]*(?:\.\d+)?\s*\)?/, "")
    .trim();
  if (rest && !/^(?:\/-|rs\.?|pkr|usd|%|cr|dr|\/-?\s*(?:rs\.?|pkr|usd)?)$/i.test(rest)) return null;
  return v;
}

export function extractNamedValues(
  input: NamedValueInput,
  aliases: Record<string, string[]>,
): Record<string, string> {
  const out: Record<string, string> = {};
  // Longest alias first so "total revenue" / "prior-period revenue"
  // win over the bare "revenue" inside them.
  const entries: { field: string; alias: string; norm: string }[] = [];
  for (const [field, list] of Object.entries(aliases)) {
    for (const alias of list) entries.push({ field, alias, norm: normaliseName(alias) });
  }
  entries.sort((a, b) => b.norm.length - a.norm.length);

  const rows = input.rows ?? [];

  // (a) Structured rows: ["Revenue", "Rs 1,250,000"] — the label may
  // sit in any cell (e.g. ["1", "Revenue", "", "1,250,000"]) and the
  // number in a later column.
  for (const row of rows) {
    if (!row || row.length < 2) continue;
    for (let c = 0; c < row.length; c++) {
      const name = normaliseName(String(row[c] ?? ""));
      if (!name) continue;
      for (const e of entries) {
        if (out[e.field] !== undefined) continue;
        if (name !== e.norm && !name.startsWith(`${e.norm} `)) continue;
        // A cell like "Revenue Rs. 1,250,000/-" carries its own value.
        const inline = parseLeadingNumber(
          String(row[c]).slice(String(row[c]).toLowerCase().indexOf(e.alias.split(" ")[0]) + e.alias.length),
        );
        if (inline !== null && name !== e.norm) {
          out[e.field] = inline;
          break;
        }
        for (let i = c + 1; i < row.length; i++) {
          const v = parseCellNumber(String(row[i] ?? ""));
          if (v !== null) {
            out[e.field] = v;
            break;
          }
        }
        if (out[e.field] !== undefined) break;
      }
    }
  }

  // (c) Text lines: "Revenue: Rs 1,250,000" — also covers single-cell
  // rows and CSV-ish lines like "revenue,1250000".
  const lines: string[] = [];
  if (input.text) lines.push(...input.text.split(/\r?\n/));
  for (const row of rows) if (row && row.length) lines.push(row.join(" "));
  // (b) Column-block layout: some PDFs/OCR emit a block of label-only
  // lines followed by a block of number-only lines in the same order,
  // e.g. "Total Revenue\nOperating Expenses\n...\n1,250,000\n400,000".
  // Map them in order only when the counts line up exactly.
  const labelField = (line: string): string | null => {
    const name = normaliseName(line);
    if (!name || /\d/.test(line)) return null;
    for (const e of entries) {
      if (name === e.norm) return e.field;
    }
    return null;
  };
  for (let i = 0; i < lines.length; i++) {
    if (!labelField(lines[i])) continue;
    const labelRun: string[] = [];
    let j = i;
    while (j < lines.length) {
      const f = labelField(lines[j]);
      if (!f) break;
      labelRun.push(f);
      j++;
    }
    if (labelRun.length < 2) continue;
    const values: string[] = [];
    let k = j;
    while (k < lines.length && values.length < labelRun.length) {
      const v = parseCellNumber(lines[k].trim());
      if (v === null) break;
      values.push(v);
      k++;
    }
    if (values.length === labelRun.length) {
      labelRun.forEach((field, idx) => {
        out[field] = values[idx];
      });
    }
    i = j - 1;
  }

  for (let li = 0; li < lines.length; li++) {
    const line = lines[li];
    const lower = line.toLowerCase();
    // Spans already claimed by a longer alias on this line, so e.g.
    // "Prior-period revenue 900" does not also fill plain "revenue".
    const claimed: [number, number][] = [];
    for (const e of entries) {
      if (out[e.field] !== undefined) continue;
      const pattern = new RegExp(
        `(?:^|[^a-z0-9])(${e.norm.replace(/ /g, "[\\s\\-_]*")})(?![a-z0-9])`,
        "i",
      );
      const m = pattern.exec(lower);
      if (!m) continue;
      const start = m.index + m[0].length - m[1].length;
      const end = m.index + m[0].length;
      if (claimed.some(([a, b]) => start < b && end > a)) continue;
      const after = line.slice(end);
      let v = parseLeadingNumber(after);
      if (v === null && !/\d/.test(after) && li + 1 < lines.length) {
        // Value on the next line after the label, e.g.
        // "Expenses\n400000" or "Revenue:\nRs. 1,250,000/-".
        // Only when the label line itself carries no digits, and the
        // next line is (mostly) just the number.
        v = parseCellNumber(lines[li + 1].trim());
      }
      if (v !== null) {
        out[e.field] = v;
        claimed.push([start, end]);
      }
    }
  }


  return out;
}
