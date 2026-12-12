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

// Amounts in narrative cases: "$3,450.00", "Rs 3,450", "Rs 450",
// "3,450", "450.00" and bare "45" / "600" (bank charges, standing
// orders) are all real amounts. Dates, years, cheque numbers,
// percentages and long account/phone numbers are not.
const AMOUNT_SRC = String.raw`(?:rs\.?|pkr|usd|\$|€|£)\s*(?:[0-9OoIl|]{1,3}(?:,[0-9OoIl|]{3})+(?:\.[0-9OoIl|]+)?|[0-9OoIl|]+(?:\.[0-9OoIl|]+)?)|[0-9OoIl|]{1,3}(?:,[0-9OoIl|]{3})+(?:\.[0-9OoIl|]+)?|[0-9OoIl|]+\.[0-9OoIl|]{2}|[0-9OoIl|]+`;
const DATE_SPAN_RE =
  /\b\d{4}-\d{1,2}-\d{1,2}\b|\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4}\b|\b\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?,?\s+\d{4}\b/gi;

function amountsIn(segment: string): number[] {
  const dateSpans: [number, number][] = [];
  for (const m of segment.matchAll(DATE_SPAN_RE)) {
    dateSpans.push([m.index, m.index + m[0].length]);
  }
  const out: number[] = [];
  for (const m of segment.matchAll(new RegExp(AMOUNT_SRC, "gi"))) {
    const end = m.index + m[0].length;
    if (dateSpans.some(([a, b]) => m.index < b && end > a)) continue;
    const before = segment.slice(Math.max(0, m.index - 24), m.index).toLowerCase();
    // Cheque/reference numbers, percentages, years, account numbers.
    // A bare integer right after "cheque"/"#" is a cheque number;
    // "dishonoured cheque $1,450" is an amount.
    if (/^\d+$/.test(m[0]) && /(cheque|check|ref|no\.?|#)\s*$/.test(before)) continue;
    if (/^\s*(%|percent)/i.test(segment.slice(end, end + 9))) continue;
    if (/^(19|20)\d{2}$/.test(m[0])) continue;
    if (/^\d{10,}$/.test(m[0].replace(/,/g, ""))) continue;
    const n = parseLooseNumber(m[0]);
    if (n !== null) out.push(n);
  }
  return out;
}

// Item-start keywords that end the previous item's segment.
// Synonyms of the same item (note receivable = direct collection,
// maintenance fees = bank charges, direct debit = standing order)
// are deliberately absent so a segment is not cut in half.
const ITEM_KEYWORDS =
  /deposits? in transit|uncleared (deposits?|lodgements?)|uncredited deposits?|outstanding (cheques|checks)|unpresented (cheques|checks)|direct (customer )?collection|dishonou?red|bank service charges|bank charges|service charges|standing order|direct debit|recording error|bookkeeping error|required\s*:/i;

/**
 * Text from a keyword up to the next reconciling item — numbered,
 * or simply the next item keyword in flowing prose, so one item's
 * segment never swallows the next item's amounts.
 */
function segmentAfter(text: string, keyword: RegExp, maxLen = 500): string | null {
  const m = keyword.exec(text);
  if (!m) return null;
  let seg = text.slice(m.index, m.index + maxLen);
  const rest = seg.slice(m[0].length);
  // A stop keyword only ends the segment once this item's amount has
  // appeared, or after a sentence/numbered boundary — headings like
  // "Bank Service Charges & Standing Order:" mention the next item
  // before any amount and must not cut the segment in half.
  const stopAt: number[] = [];
  for (const sm of rest.matchAll(new RegExp(ITEM_KEYWORDS.source, "gi"))) {
    const beforeStop = rest.slice(0, sm.index);
    if (amountsIn(seg.slice(0, m[0].length + sm.index)).length || /\.\s+[A-Z]|\.\s*$/.test(beforeStop)) {
      stopAt.push(sm.index);
      break;
    }
  }
  const numbered = rest.search(/\n\s*\d+\.\s+[A-Z]/);
  if (numbered >= 0) stopAt.push(numbered);
  if (stopAt.length) seg = seg.slice(0, m[0].length + Math.min(...stopAt));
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
  // A credit balance in the cash book / debit balance on the bank
  // statement is an overdraft: negative.
  const signedBalance = (
    narrative: RegExp,
    summary: RegExp,
    overdraftWord: string,
  ): number | undefined => {
    const m = narrative.exec(flat);
    if (m) {
      const seg = flat.slice(m.index + m[0].length, m.index + m[0].length + 160);
      const amounts = amountsIn(seg);
      if (amounts.length) {
        return m[0].toLowerCase().includes(overdraftWord) ? -amounts[0] : amounts[0];
      }
    }
    const seg = segmentAfter(text, summary, 160);
    const amounts = seg ? amountsIn(seg) : [];
    return amounts.length ? amounts[amounts.length - 1] : undefined;
  };
  result.cashBookBalance = signedBalance(
    /cash book[^.]{0,90}?(debit|credit) balance of/i,
    /unadjusted cash book balance|balance as per cash book/i,
    "credit",
  );
  if (result.cashBookBalance !== undefined) mark("cash book balance");

  result.bankStatementBalance = signedBalance(
    /bank statement[^.]{0,110}?(credit|debit) balance of/i,
    /unadjusted bank statement balance|balance as per bank statement/i,
    "debit",
  );
  if (result.bankStatementBalance !== undefined) mark("bank statement balance");

  const depositsSeg = segmentAfter(
    flat,
    /deposits? in transit|uncleared (deposits?|lodgements?)|uncredited deposits?|lodgements? in transit/i,
    260,
  );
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
    /(?:cheque|check)\s*(?:no\.?)?\s*#?\s*(\d+)\s*(?:for|amounting to|:|—|–|-)?\s*((?:rs\.?|pkr|\$)?\s*[0-9OoIl|]{1,3}(?:,[0-9OoIl|]{3})+(?:\.[0-9OoIl|]+)?|(?:rs\.?|pkr|\$)\s*[0-9OoIl|]+(?:\.[0-9OoIl|]+)?)/gi,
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
  const outstandingSeg = segmentAfter(
    flat,
    /outstanding (cheques|checks)|unpresented (cheques|checks)/i,
    420,
  );
  if (outstandingSeg && result.outstandingCheques.length) {
    mark("outstanding cheques");
  } else if (!outstandingSeg) {
    result.outstandingCheques = [];
  } else if (outstandingSeg && !result.outstandingCheques.length) {
    // No cheque numbers: "Outstanding cheques of $600, $300 and $100"
    // or "Unpresented cheques totalled $1,200: $700 and $500" (a
    // leading total is not itself a cheque).
    let amounts = amountsIn(outstandingSeg);
    if (
      amounts.length > 1 &&
      /total/i.test(outstandingSeg.slice(0, outstandingSeg.indexOf(String(amounts[0])) + 12))
    ) {
      amounts = amounts.slice(1);
    }
    if (amounts.length) {
      result.outstandingCheques = amounts.map((amount) => ({ amount }));
      mark("outstanding cheques");
    }
  }

  const collectionSeg = segmentAfter(
    flat,
    /direct (customer )?collection|note receivable|bank collected|direct credit/i,
    320,
  );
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

  const nsfSeg = segmentAfter(
    flat,
    /dishonou?red|nsf|insufficient funds|returned unpaid|cheque returned|check returned|bounced/i,
    360,
  );
  if (nsfSeg) {
    let amounts = amountsIn(nsfSeg);
    if (!amounts.length) {
      // "A customer cheque of $500 was returned unpaid" — the amount
      // sits just before the keyword.
      const at = flat.search(/returned unpaid|dishonou?red|bounced/i);
      if (at > 0) amounts = amountsIn(flat.slice(Math.max(0, at - 120), at)).slice(-1);
    }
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

  const chargesSeg = segmentAfter(
    flat,
    /bank service charges|bank charges|service charges|maintenance fees/i,
    360,
  );
  if (chargesSeg) {
    const charges =
      firstAmountAfter(chargesSeg, /maintenance fees? of|service charges? of|bank charges? of|charges? of/i) ??
      amountsIn(chargesSeg)[0];
    if (charges !== undefined) {
      result.bankCharges = charges;
      mark("bank charges");
    }
    const standing = firstAmountAfter(chargesSeg, /standing order payment of|standing order of|direct debit of/i);
    if (standing !== undefined) {
      result.standingOrder = standing;
      mark("standing order");
    }
  }
  if (result.standingOrder === undefined) {
    const standing =
      firstAmountAfter(flat, /standing order payment of|standing order of|direct debit of/i) ??
      (() => {
        const seg = segmentAfter(flat, /direct debit/i, 200);
        const amounts = seg ? amountsIn(seg) : [];
        return amounts.length ? amounts[0] : undefined;
      })();
    if (standing !== undefined) {
      result.standingOrder = standing;
      mark("standing order");
    }
  }

  // Expand to the start of the sentence: "Cheque #409 written for
  // Rs 540 was erroneously recorded … as Rs 450" puts the correct
  // amount before the keyword.
  const errorSeg = (() => {
    const seg = segmentAfter(flat, /recording error|bookkeeping error|erroneously recorded|recorded as/i, 420);
    if (!seg) return null;
    const at = flat.indexOf(seg);
    const sentenceStart = flat.lastIndexOf(". ", Math.max(0, at - 1));
    return flat.slice(sentenceStart >= 0 ? sentenceStart + 2 : Math.max(0, at - 200), at + seg.length);
  })();
  if (errorSeg) {
    const correct =
      firstAmountAfter(errorSeg, /written for|correct amount of|should have been|instead of/i) ??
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
