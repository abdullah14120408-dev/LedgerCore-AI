// LedgerCore AI — lenient transaction-line parsing shared by the
// reconciliation / categorisation / audit tools. Accepts the formats
// real bank exports and extracted documents use:
//   2026-01-05,Rent,50000
//   05/01/2026, Rent payment, Rs 1,250,000
//   Jan 5, 2026, Salary, (250,000)        (accounting negative)
//   2026-01-05 | Utilities | -12,500.50   (pipe or tab separated)
// Grouped amounts keep all their digits — the amount is the trailing
// numeric token, never just the last comma segment.
import { parseLooseNumber } from "./extract-values.ts";
import type { Txn } from "./formulas.ts";

const DATE_PREFIX =
  /^(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4}|\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?,?\s+\d{4})\s*[,|\t]\s*/i;

export function parseTransactionLines(
  text: string,
  prefix = "txn",
): { txns: Txn[]; errors: string[] } {
  const txns: Txn[] = [];
  const errors: string[] = [];
  text.split("\n").forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    // Header rows from exports are skipped, not errors.
    if (/^(date|transaction date)\b/i.test(line) && /amount|description|particulars/i.test(line)) return;
    const dateMatch = line.match(DATE_PREFIX);
    if (!dateMatch) {
      errors.push(`Line ${i + 1}: expected "date,description,amount" — got "${line}".`);
      return;
    }
    const date = dateMatch[1];
    const rest = line.slice(dateMatch[0].length);
    // Description (lazy) + trailing amount in any common format.
    const m = rest.match(
      /^(.*?)\s*[,|\t]\s*(\(?\s*(?:rs\.?|pkr|usd|\$|€|£)?\s*-?\d[\d\s.,]*\s*(?:million|billion|thousand|lakhs?|crores?)?\s*\)?\s*(?:\/-)?)$/i,
    );
    if (!m || !m[1].trim()) {
      errors.push(`Line ${i + 1}: expected "date,description,amount" — got "${line}".`);
      return;
    }
    const amount = parseLooseNumber(m[2].replace(/\/-$/, ""));
    if (amount === null) {
      errors.push(`Line ${i + 1}: amount "${m[2].trim()}" is not a valid number.`);
      return;
    }
    txns.push({
      id: `${prefix}-${i + 1}`,
      date,
      description: m[1].trim().replace(/^"|"$/g, ""),
      amount,
    });
  });
  return { txns, errors };
}
