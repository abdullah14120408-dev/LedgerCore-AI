// LedgerCore AI — narrative bank-reconciliation case handling.
//
// Real practice problems / statements are prose, not label:value data:
//   "Cash Book (bank column) showed a debit balance of $14,850.00,
//    whereas the Bank Statement reflected a credit balance of
//    $15,820.00. 1. Deposits in Transit: ... totaling $3,450.00 ...
//    2. Outstanding Cheques: Cheque #412 for $1,120.00, ..."
// This parser pulls the reconciling items out of OCR/extracted text
// and computes the Adjusted Cash Book and the Bank Reconciliation
// Statement deterministically. If the two adjusted balances differ,
// the difference is reported honestly — never forced to match.
import { parseLooseNumber } from "./extract-values.ts";
import { round2 } from "./formulas.ts";

export type OutstandingCheque = { ref?: string; amount: number };

export type BankReconCase = {
  cashBookBalance?: number;
  bankStatementBalance?: number;
  depositsInTransit?: number;
  outstandingCheques: OutstandingCheque[];
  directCollection?: number;
  collectionInterest?: number;
  nsfCheque?: number;
  nsfFee?: number;
  bankCharges?: number;
  standingOrder?: number;
  recordingError?: { ref?: string; correct: number; recorded: number };
  /** Names of items actually found in the document. */
  found: string[];
};

export type BankReconResult = {
  adjustedCashBook: number | null;
  adjustedBankStatement: number | null;
  difference: number | null;
  matches: boolean;
  cashBookWorkings: { label: string; amount: number }[];
  bankWorkings: { label: string; amount: number }[];
};

const AMOUNT_SRC = String.raw`\$?\s*\d{1,3}(?:,\d{3})+(?:\.\d+)?|\$\s*\d+(?:\.\d+)?|\d+\.\d{2}`;

function amountsIn(segment: string): number[] {
  const out: number[] = [];
  for (const m of segment.matchAll(new RegExp(AMOUNT_SRC, "g"))) {
    const n = parseLooseNumber(m[0]);
    if (n !== null) out.push(n);
  }
  return out;
}

/** Text from a keyword up to the next numbered reconciling item. */
function segmentAfter(text: string, keyword: RegExp, maxLen = 500): string | null {
  const m = keyword.exec(text);
  if (!m) return null;
  let seg = text.slice(m.index, m.index + maxLen);
  const next = seg.slice(m[0].length).search(/\n\s*\d+\.\s+[A-Z]/);
  if (next >= 0) seg = seg.slice(0, m[0].length + next);
  return seg;
}

function firstAmountAfter(text: string, pattern: RegExp): number | undefined {
  const m = pattern.exec(text);
  if (!m) return undefined;
  const seg = text.slice(m.index + m[0].length, m.index + m[0].length + 160);
  const amounts = amountsIn(seg);
  return amounts.length ? amounts[0] : undefined;
}

export function parseBankReconciliationCase(rawText: string): BankReconCase {
  // OCR text: collapse line breaks inside sentences, keep structure.
  const text = rawText.replace(/[ \t]+/g, " ");
  const flat = text.replace(/\s*\n\s*/g, " ");
  const result: BankReconCase = { outstandingCheques: [], found: [] };
  const mark = (name: string) => result.found.push(name);

  // Balances — narrative form first, then summary-table row form
  // (label ... date ... reference ... amount: take the last amount).
  result.cashBookBalance =
    firstAmountAfter(flat, /cash book[^.]{0,90}?debit balance of/i) ??
    (() => {
      const seg = segmentAfter(text, /unadjusted cash book balance/i, 160);
      const amounts = seg ? amountsIn(seg) : [];
      return amounts.length ? amounts[amounts.length - 1] : undefined;
    })();
  if (result.cashBookBalance !== undefined) mark("cash book balance");

  result.bankStatementBalance =
    firstAmountAfter(flat, /bank statement[^.]{0,110}?credit balance of/i) ??
    (() => {
      const seg = segmentAfter(text, /unadjusted bank statement balance/i, 160);
      const amounts = seg ? amountsIn(seg) : [];
      return amounts.length ? amounts[amounts.length - 1] : undefined;
    })();
  if (result.bankStatementBalance !== undefined) mark("bank statement balance");

  const depositsSeg = segmentAfter(flat, /deposits? in transit/i, 260);
  if (depositsSeg) {
    const amounts = amountsIn(depositsSeg);
    if (amounts.length) {
      result.depositsInTransit = amounts[0];
      mark("deposits in transit");
    }
  }

  // Outstanding cheques — every "Cheque #412 for $1,120.00" and table
  // row "Outstanding Cheques — Cheque #412 1,120.00", de-duplicated
  // (solution workspaces repeat them).
  const seenCheques = new Set<string>();
  for (const m of flat.matchAll(
    /(?:cheque|check)\s*#?\s*(\d+)\s*(?:for|:|—|–|-)?\s*(\$?\s*\d{1,3}(?:,\d{3})+(?:\.\d+)?|\$\s*\d+(?:\.\d+)?)/gi,
  )) {
    const amount = parseLooseNumber(m[2]);
    if (amount === null) continue;
    const key = `${m[1]}:${amount}`;
    if (seenCheques.has(key)) continue;
    // The recording-error cheque is not an outstanding cheque.
    const ctx = flat.slice(Math.max(0, m.index - 60), m.index).toLowerCase();
    if (/recording error|bookkeeping/.test(ctx)) continue;
    seenCheques.add(key);
    result.outstandingCheques.push({ ref: m[1], amount });
  }
  // Only keep cheques that belong to an outstanding-cheques context,
  // when such a context exists.
  if (/outstanding (cheques|checks)/i.test(flat) && result.outstandingCheques.length) {
    mark("outstanding cheques");
  } else if (!/outstanding (cheques|checks)/i.test(flat)) {
    result.outstandingCheques = [];
  }

  const collectionSeg = segmentAfter(flat, /direct (customer )?collection|note receivable/i, 320);
  if (collectionSeg) {
    const amounts = amountsIn(collectionSeg);
    if (amounts.length) {
      result.directCollection = amounts[0];
      mark("direct collection");
      const interest = firstAmountAfter(collectionSeg, /plus/i);
      if (interest !== undefined && /interest/i.test(collectionSeg)) {
        result.collectionInterest = interest;
        mark("collection interest");
      }
    }
  }

  const nsfSeg = segmentAfter(flat, /dishonou?red|nsf|insufficient funds/i, 360);
  if (nsfSeg) {
    const amounts = amountsIn(nsfSeg);
    if (amounts.length) {
      result.nsfCheque = amounts[0];
      mark("dishonoured cheque");
      const fee =
        firstAmountAfter(nsfSeg, /along with/i) ??
        (amounts.length > 1 ? amounts[amounts.length - 1] : undefined);
      if (fee !== undefined && fee !== result.nsfCheque) {
        result.nsfFee = fee;
        mark("return fee");
      }
    }
  }

  const chargesSeg = segmentAfter(flat, /bank service charges|service charges|maintenance fees/i, 360);
  if (chargesSeg) {
    const charges =
      firstAmountAfter(chargesSeg, /maintenance fees? of|service charges? of|charges? of/i) ??
      amountsIn(chargesSeg)[0];
    if (charges !== undefined) {
      result.bankCharges = charges;
      mark("bank charges");
    }
    const standing = firstAmountAfter(chargesSeg, /standing order payment of|standing order of/i);
    if (standing !== undefined) {
      result.standingOrder = standing;
      mark("standing order");
    }
  }
  if (result.standingOrder === undefined) {
    const standing = firstAmountAfter(flat, /standing order payment of|standing order of/i);
    if (standing !== undefined) {
      result.standingOrder = standing;
      mark("standing order");
    }
  }

  const errorSeg = segmentAfter(flat, /recording error|bookkeeping error|erroneously recorded/i, 420);
  if (errorSeg) {
    const correct =
      firstAmountAfter(errorSeg, /written for|correct amount of|should have been/i) ??
      amountsIn(errorSeg)[0];
    const recorded = firstAmountAfter(errorSeg, /recorded in the cash book as|recorded as|entered as/i);
    const ref = errorSeg.match(/(?:cheque|check)\s*#?\s*(\d+)/i)?.[1];
    if (correct !== undefined && recorded !== undefined) {
      result.recordingError = { ref, correct, recorded };
      mark("recording error");
    }
  }

  return result;
}

/** True when the document looks like a narrative reconciliation case. */
export function isBankReconCase(c: BankReconCase): boolean {
  return (
    c.cashBookBalance !== undefined &&
    c.bankStatementBalance !== undefined &&
    c.found.length >= 4
  );
}

export function computeBankReconciliation(c: BankReconCase): BankReconResult {
  const cashBookWorkings: { label: string; amount: number }[] = [];
  const bankWorkings: { label: string; amount: number }[] = [];
  let adjustedCashBook: number | null = null;
  let adjustedBankStatement: number | null = null;

  if (c.cashBookBalance !== undefined) {
    let total = c.cashBookBalance;
    cashBookWorkings.push({ label: "Balance as per Cash Book (unadjusted)", amount: c.cashBookBalance });
    const add = (label: string, amount: number | undefined) => {
      if (amount === undefined) return;
      cashBookWorkings.push({ label, amount });
      total += amount;
    };
    add("Add: Direct collection by bank", c.directCollection);
    add("Add: Interest collected by bank", c.collectionInterest);
    add("Less: Dishonoured (NSF) cheque", c.nsfCheque === undefined ? undefined : -c.nsfCheque);
    add("Less: Cheque return fee", c.nsfFee === undefined ? undefined : -c.nsfFee);
    add("Less: Bank service charges", c.bankCharges === undefined ? undefined : -c.bankCharges);
    add("Less: Standing order payment", c.standingOrder === undefined ? undefined : -c.standingOrder);
    if (c.recordingError) {
      // Payment recorded for less than written => Cash Book balance is
      // overstated by the difference (and vice versa).
      const adj = -(c.recordingError.correct - c.recordingError.recorded);
      add(
        `Recording error${c.recordingError.ref ? ` (Cheque #${c.recordingError.ref})` : ""}: written ${c.recordingError.correct}, recorded ${c.recordingError.recorded}`,
        adj,
      );
    }
    adjustedCashBook = round2(total);
  }

  if (c.bankStatementBalance !== undefined) {
    let total = c.bankStatementBalance;
    bankWorkings.push({ label: "Balance as per Bank Statement (unadjusted)", amount: c.bankStatementBalance });
    if (c.depositsInTransit !== undefined) {
      bankWorkings.push({ label: "Add: Deposits in transit", amount: c.depositsInTransit });
      total += c.depositsInTransit;
    }
    for (const cheque of c.outstandingCheques) {
      bankWorkings.push({
        label: `Less: Outstanding cheque${cheque.ref ? ` #${cheque.ref}` : ""}`,
        amount: -cheque.amount,
      });
      total -= cheque.amount;
    }
    adjustedBankStatement = round2(total);
  }

  const difference =
    adjustedCashBook !== null && adjustedBankStatement !== null
      ? round2(adjustedBankStatement - adjustedCashBook)
      : null;
  return {
    adjustedCashBook,
    adjustedBankStatement,
    difference,
    matches: difference === 0,
    cashBookWorkings,
    bankWorkings,
  };
}
