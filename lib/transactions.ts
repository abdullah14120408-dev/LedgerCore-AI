// LedgerCore AI — lenient transaction-line parsing shared by the
// reconciliation / categorisation / audit tools. Accepts the formats
// real bank exports and extracted documents use:
//   2026-01-05,Rent,50000
//   05/01/2026, Rent payment, Rs 1,250,000   (day-first, normalised)
//   Jan 5, 2026, Salary, (250,000)          (accounting negative)
//   05-Jan-2026 | Utilities | -12,500.50    (pipe/tab/semicolon)
//   2026-01-05 Rent -50,000.00              (PDF statement line)
//   2026-01-05,Rent,50000 Dr / 120000 Cr    (Dr = out, Cr = in)
//   Date,Description,Debit,Credit,Balance  (header-mapped columns;
//     debit = money out = negative, credit = money in = positive,
//     balance column ignored — the same convention is applied to
//     bank and book sides so matching stays consistent)
// Grouped amounts keep all their digits — the amount is the trailing
// numeric token, never just the last comma segment, and an extra
// numeric column without a header is an error, never silently merged
// into the amount or mistaken for it.
import { parseLooseNumber } from "./extract-values.ts";
import { parseDelimitedText } from "./delimited.ts";
import type { Txn } from "./formulas.ts";

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};

function isoDate(y: number, m: number, d: number): string | null {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    return null;
  }
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/**
 * Normalise a transaction date to ISO yyyy-mm-dd. Numeric d/m/y is
 * day-first (the locale this software is built for); a first part
 * above 12 forces day-first, a second part above 12 forces
 * month-first. Returns null for impossible dates.
 */
export function normaliseTxnDate(raw: string): string | null {
  const s = raw.trim();
  let m: RegExpMatchArray | null;
  if ((m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/))) {
    return isoDate(Number(m[1]), Number(m[2]), Number(m[3]));
  }
  if ((m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/))) {
    let [, a, b, y] = m;
    let year = Number(y);
    if (year < 100) year += 2000;
    const first = Number(a);
    const second = Number(b);
    // Day-first unless that is impossible.
    if (first <= 12 && second > 12) return isoDate(year, first, second);
    return isoDate(year, second, first);
  }
  if ((m = s.match(/^(\d{1,2})[-\s]([a-z]{3,9})\.?[-\s,]+(\d{4})$/i))) {
    const mon = MONTHS[m[2].slice(0, 4).toLowerCase()] ?? MONTHS[m[2].slice(0, 3).toLowerCase()];
    return mon ? isoDate(Number(m[3]), mon, Number(m[1])) : null;
  }
  if ((m = s.match(/^([a-z]{3,9})\.?[-\s](\d{1,2})(?:st|nd|rd|th)?[-\s,]+(\d{4})$/i))) {
    const mon = MONTHS[m[1].slice(0, 4).toLowerCase()] ?? MONTHS[m[1].slice(0, 3).toLowerCase()];
    return mon ? isoDate(Number(m[3]), mon, Number(m[2])) : null;
  }
  return null;
}

const DATE_SRC =
  String.raw`\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}|\d{1,2}[-\s](?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?[-\s,]+\d{4}|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?[-\s]\d{1,2}(?:st|nd|rd|th)?[-\s,]+\d{4}`;
const DATE_PREFIX = new RegExp(`^(${DATE_SRC})\\s*[,|;\\t]?\\s+|^(${DATE_SRC})\\s*[,|;\\t]\\s*`, "i");

// A strict amount token: grouped/plain/European, optional currency,
// parentheses, trailing minus or Cr/Dr. Never spans a separator into
// the next column.
const AMOUNT_SRC = String.raw`\(?\s*(?:rs\.?|pkr|usd|eur|gbp|\$|€|£)?\s*-?[0-9OoIl|]{1,3}(?:,[0-9OoIl|]{3})+(?:\.[0-9OoIl|]+)?\s*\)?(?:\s*(?:cr|dr))?|\(?\s*(?:rs\.?|pkr|usd|eur|gbp|\$|€|£)?\s*-?[0-9OoIl|]{1,3}(?:\.[0-9OoIl|]{3})+(?:,[0-9OoIl|]+)?\s*\)?(?:\s*(?:cr|dr))?|\(?\s*(?:rs\.?|pkr|usd|eur|gbp|\$|€|£)?\s*-?(?:[0-9OoIl|]+(?:\.[0-9OoIl|]+)?|[0-9OoIl|]+,[0-9OoIl|]{1,2})\s*\)?(?:\s*(?:cr|dr))?|\(?\s*(?:rs\.?|pkr|usd|eur|gbp|\$|€|£)?\s*-?[0-9OoIl|][[0-9OoIl|]\s.,]*\s*(?:million|billion|thousand|lakhs?|crores?)\s*\)?`;

function parseSignedAmount(raw: string): number | null {
  let s = raw.trim().replace(/\/-$/, "").trim();
  let sign = 1;
  const crdr = s.match(/\b(cr|dr)\.?$/i);
  if (crdr) {
    sign = crdr[1].toLowerCase() === "dr" ? -1 : 1;
    s = s.slice(0, crdr.index).trim();
  }
  const n = parseLooseNumber(s);
  if (n === null) return null;
  // An explicit minus/parentheses already carries the sign; Cr/Dr
  // sets it from the magnitude.
  return crdr ? sign * Math.abs(n) : n;
}

type HeaderMap = {
  date: number;
  desc: number;
  amount: number;
  debit: number;
  credit: number;
};

function headerMap(cells: string[]): HeaderMap | null {
  const norm = cells.map((c) => c.trim().toLowerCase());
  const find = (re: RegExp) => norm.findIndex((c) => re.test(c));
  const date = find(/^(date|transaction date|value date|posting date)$/);
  const desc = find(/^(description|particulars|details|narration|transaction|remarks)$/);
  const amount = find(/^(amount|value|transaction amount)$/);
  const debit = find(/^(debit|withdrawal|withdrawals|money out|paid out|dr)$/);
  const credit = find(/^(credit|deposit|deposits|money in|paid in|cr)$/);
  if (date < 0 || (amount < 0 && debit < 0 && credit < 0)) return null;
  return { date, desc, amount, debit, credit };
}

export function parseTransactionLines(
  text: string,
  prefix = "txn",
): { txns: Txn[]; errors: string[] } {
  const txns: Txn[] = [];
  const errors: string[] = [];
  const lines = text.split("\n");

  // Header-mapped table (CSV/TSV/semicolon/pipe export with
  // Debit/Credit/Balance columns). Only when the first non-empty
  // line really is such a header; otherwise line parsing below.
  const firstIdx = lines.findIndex((l) => l.trim() !== "");
  // Mixed-delimiter pastes (comma header, pipe rows) go through the
  // line parser, which understands each line's own separators.
  const mixedDelimiters =
    firstIdx >= 0 &&
    lines.some(
      (l, i) =>
        i > firstIdx &&
        ((l.includes("|") && !lines[firstIdx].includes("|")) ||
          (l.includes("\t") && !lines[firstIdx].includes("\t"))),
    );
  if (firstIdx >= 0 && !mixedDelimiters && /[,;\t|]/.test(lines[firstIdx])) {
    let rows: string[][] | null = null;
    try {
      rows = parseDelimitedText(text);
    } catch {
      rows = null;
    }
    const map = rows && rows.length ? headerMap(rows[0]) : null;
    if (rows && map) {
      const width = rows[0].length;
      rows.slice(1).forEach((rawRow, ri) => {
        // Unquoted grouped amounts ("Rs 1,250,000") and comma dates
        // ("Jan 5, 2026") split into extra cells; rejoin them so
        // columns line up with the header again.
        let row = [...rawRow];
        if (row.length > width) {
          for (let k = 2; k <= row.length - width + 1; k++) {
            const candidate = row.slice(0, k).join(", ");
            if (normaliseTxnDate(candidate)) {
              row = [candidate, ...row.slice(k)];
              break;
            }
          }
          let guard = 0;
          while (row.length > width && guard++ < 20) {
            const idx = row.findIndex(
              (c, i) => i > 0 && /^\d{3}(\.\d+)?\)?$/.test(String(c).trim()) && /\d$/.test(String(row[i - 1]).trim()),
            );
            if (idx < 0) break;
            row.splice(idx - 1, 2, `${row[idx - 1]},${row[idx]}`);
          }
          if (row.length > width && map.desc >= 0) {
            const excess = row.length - width;
            row.splice(map.desc, excess + 1, row.slice(map.desc, map.desc + excess + 1).join(", "));
          }
        }
        const lineNo = ri + 2;
        const rawDate = (row[map.date] ?? "").trim();
        if (!rawDate && row.every((c) => !String(c).trim())) return;
        const date = normaliseTxnDate(rawDate);
        if (!date) {
          errors.push(`Line ${lineNo}: "${rawDate}" is not a valid date.`);
          return;
        }
        const description = map.desc >= 0 ? String(row[map.desc] ?? "").trim() : "";
        let amount: number | null = null;
        if (map.amount >= 0) {
          amount = parseSignedAmount(String(row[map.amount] ?? ""));
        } else {
          const debit = map.debit >= 0 ? parseSignedAmount(String(row[map.debit] ?? "")) : null;
          const credit = map.credit >= 0 ? parseSignedAmount(String(row[map.credit] ?? "")) : null;
          if (debit !== null || credit !== null) {
            amount = (credit !== null ? Math.abs(credit) : 0) - (debit !== null ? Math.abs(debit) : 0);
          }
        }
        if (amount === null) {
          errors.push(`Line ${lineNo}: amount is missing or not a valid number.`);
          return;
        }
        txns.push({ id: `${prefix}-${lineNo}`, date, description, amount });
      });
      return { txns, errors };
    }
  }

  lines.forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    // Header rows from exports are skipped, not errors.
    if (/^(date|transaction date)\b/i.test(line) && /amount|description|particulars|debit|credit/i.test(line)) return;
    // OCR date repair: "O1/12/2026" / "l2/01/2026" at line start.
    const ocrLine = line.replace(/^[0-9OoIl|]{1,4}(?=[-/.])/, (t) =>
      t.replace(/[Oo]/g, "0").replace(/[lI|]/g, "1"),
    );
    const dateMatch = ocrLine.match(DATE_PREFIX);
    if (!dateMatch) {
      errors.push(`Line ${i + 1}: expected "date,description,amount" — got "${line}".`);
      return;
    }
    const date = normaliseTxnDate(dateMatch[1] ?? dateMatch[2]);
    if (!date) {
      errors.push(`Line ${i + 1}: "${dateMatch[1] ?? dateMatch[2]}" is not a valid date.`);
      return;
    }
    const rest = ocrLine.slice(dateMatch[0].length);
    // Description (may be empty — audit flags it) + trailing amount.
    // "Client payment 120,000.00" (PDF line: comma is grouping) vs
    // "Payment 100,200" (CSV: description ends in a number, amount
    // 200). Prefer the separator form, unless its "amount" is just
    // the tail of a grouped number ("…120" + ",000.00" / ",000"),
    // in which case the space-separated trailing amount is real.
    const sepMatch = rest.match(
      new RegExp(`^(.*?)\\s*[,|;\\t]\\s*(${AMOUNT_SRC})\\s*(?:/-)?$`, "i"),
    );
    const spaceMatch = rest.match(
      new RegExp(`^(.*?)\\s+(${AMOUNT_SRC})\\s*(?:/-)?$`, "i"),
    );
    const sepIsFragment =
      sepMatch !== null &&
      /\d$/.test(sepMatch[1].trim()) &&
      (/^0{3}(\.\d+)?$/.test(sepMatch[2].trim()) ||
        /^\d{3}\.\d+$/.test(sepMatch[2].trim()));
    const m = sepIsFragment && spaceMatch ? spaceMatch : (sepMatch ?? spaceMatch);
    if (!m) {
      errors.push(`Line ${i + 1}: expected "date,description,amount" — got "${line}".`);
      return;
    }
    const description = m[1].trim().replace(/^"|"$/g, "").replace(/[,|;\t]+$/, "").trim();
    // An extra numeric column before the amount (e.g. a balance
    // column with no header) must not be silently treated as part
    // of the description while the balance becomes the amount.
    if (/[,|;\t]\s*\(?\s*(?:rs\.?|pkr|\$|€|£)?\s*-?\d[\d,]*(\.\d+)?\s*\)?\s*$/.test(m[1].trim()) && /[,|;\t]/.test(m[1])) {
      errors.push(
        `Line ${i + 1}: extra numeric column before the amount — include the header row (e.g. Date,Description,Debit,Credit,Balance) so columns can be mapped, or remove the extra column. Got "${line}".`,
      );
      return;
    }
    const amount = parseSignedAmount(m[2]);
    if (amount === null) {
      errors.push(`Line ${i + 1}: amount "${m[2].trim()}" is not a valid number.`);
      return;
    }
    txns.push({
      id: `${prefix}-${i + 1}`,
      date,
      description,
      amount,
    });
  });
  return { txns, errors };
}
