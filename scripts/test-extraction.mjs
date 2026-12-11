// LedgerCore AI — document extraction tests. Run: npm test
// Covers lib/extract-values.ts, lib/delimited.ts, lib/transactions.ts
// and server parsing in lib/parse-documents.ts with generated
// fixtures (large CSV/XLSX, multi-page PDF, scanned-style PDF).
// Browser-only paths (pdf.js rendering + tesseract OCR of scanned
// PDFs/images) cannot run in Node; they are covered by build + the
// scanned-PDF detection test below.
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import {
  extractNamedValues,
  extractNamedValuesDetailed,
  parseAmountString,
  parseLooseNumber,
  FINANCIAL_ALIASES,
} from "../lib/extract-values.ts";
import { parseDelimitedText } from "../lib/delimited.ts";
import { parseTransactionLines } from "../lib/transactions.ts";
import { parseCsvText, parsePdf, parsePlainText, parseXlsx } from "../lib/parse-documents.ts";
import {
  parseBankReconciliationCase,
  computeBankReconciliation,
  isBankReconCase,
} from "../lib/bank-reconciliation.ts";

let passed = 0, failed = 0;
function check(name, fn) {
  try { fn(); passed++; console.log(`PASS ${name}`); }
  catch (e) { failed++; console.log(`FAIL ${name}: ${e.message}`); }
}
async function checkAsync(name, fn) {
  try { await fn(); passed++; console.log(`PASS ${name}`); }
  catch (e) { failed++; console.log(`FAIL ${name}: ${e.message}`); }
}
const A = FINANCIAL_ALIASES;

// ---------- amount formats ----------
check("accounting parentheses negative", () =>
  assert.equal(extractNamedValues({ text: "Revenue (1,250,000)" }, A).revenue, "-1250000"));
check("European grouping 1.250.000 and decimal comma", () => {
  const v = extractNamedValues({ text: "Assets 1.250.000\nExpenses 1.250.000,50" }, A);
  assert.equal(v.assets, "1250000");
  assert.equal(v.expenses, "1250000.5");
});
check("Pakistani grouping 12,50,000", () =>
  assert.equal(extractNamedValues({ text: "Assets 12,50,000" }, A).assets, "1250000"));
check("million / lakh / crore multipliers", () => {
  const v = extractNamedValues(
    { text: "Revenue 1.25 million\nEquity 12.5 lakh\nLiabilities 2 crore" }, A);
  assert.equal(v.revenue, "1250000");
  assert.equal(v.equity, "1250000");
  assert.equal(v.liabilities, "20000000");
});
check("currency prefixes and suffixes Rs/PKR/$/€/£", () => {
  const v = extractNamedValues(
    { text: "Revenue Rs. 1,250,000/-\nExpenses 400000 PKR\nAssets $3,400,000\nLiabilities €900,000\nEquity £2,500,000" }, A);
  assert.deepEqual(v, { revenue: "1250000", expenses: "400000", assets: "3400000", liabilities: "900000", equity: "2500000" });
});
check("percentages, years, dates, phones are not amounts", () => {
  const v = extractNamedValues(
    { text: "Revenue growth 12%\nRevenue in 2026 was 1,250,000\nPhone 0300-1234567\nStatement date 12/05/2026\nExpenses for the year 2026" }, A);
  assert.equal(v.revenue, "1250000");
  assert.equal(v.expenses, undefined);
});
check("label variations turnover/costs/capital", () => {
  const v = extractNamedValues({ text: "Turnover: 1,250,000\nTotal costs 400,000\nCapital 2,500,000" }, A);
  assert.equal(v.revenue, "1250000");
  assert.equal(v.expenses, "400000");
  assert.equal(v.equity, "2500000");
});
check("total wins over plain and ambiguity is reported", () => {
  const r = extractNamedValuesDetailed({ text: "Revenue 900,000\nTotal Revenue 1,250,000" }, A);
  assert.equal(r.values.revenue, "1250000");
  assert.deepEqual(r.ambiguities.revenue, ["900000"]);
});
check("prior-period figure does not fill plain field", () =>
  assert.equal(
    extractNamedValues({ text: "Prior-period revenue 900,000\nRevenue 1,250,000" }, A).revenue,
    "1250000"));
check("parseLooseNumber accepts tool-input formats", () => {
  assert.equal(parseLooseNumber("1,250,000"), 1250000);
  assert.equal(parseLooseNumber("(20,000)"), -20000);
  assert.equal(parseLooseNumber("Rs 500"), 500);
  assert.equal(parseLooseNumber("12.5%"), 12.5);
  assert.equal(parseLooseNumber("2 crore"), 20000000);
  assert.equal(parseLooseNumber("abc"), null);
  assert.equal(parseAmountString("2026 report"), null);
});

// ---------- delimited text ----------
check("quoted CSV, semicolon and TSV delimiters", () => {
  assert.deepEqual(parseDelimitedText('name,amount\n"Rent, office","1,250,000"')[1], ["Rent, office", "1,250,000"]);
  assert.deepEqual(parseDelimitedText("revenue;1250000\nexpenses;400000")[0], ["revenue", "1250000"]);
  assert.deepEqual(parseDelimitedText("revenue\t1250000")[0], ["revenue", "1250000"]);
});
check("large CSV 5000 rows: values extracted from full data, not preview", () => {
  const lines = ["field,value"];
  for (let i = 0; i < 4998; i++) lines.push(`item${i},${i}`);
  lines.push("Total Revenue,1250000", "Total Assets,3400000");
  const parsed = parseCsvText(lines.join("\n"));
  assert.equal(parsed.rows.length, 5001);
  const v = extractNamedValues({ rows: parsed.rows }, A);
  assert.equal(v.revenue, "1250000");
  assert.equal(v.assets, "3400000");
});
check("plain text file parses to text + rows", () => {
  const parsed = parsePlainText("Revenue 1250000\nExpenses 400000");
  assert.equal(extractNamedValues({ text: parsed.text }, A).revenue, "1250000");
});

// ---------- transactions ----------
check("transaction lines with grouped/currency/parenthesised amounts", () => {
  const { txns, errors } = parseTransactionLines(
    [
      "date,description,amount",
      "2026-01-05,Rent,50000",
      "05/01/2026, Rent payment, Rs 1,250,000",
      "Jan 5, 2026, Salary, (250,000)",
      "2026-01-06 | Utilities | -12,500.50",
    ].join("\n"));
  assert.deepEqual(errors, []);
  assert.deepEqual(txns.map((t) => t.amount), [50000, 1250000, -250000, -12500.5]);
});

// ---------- XLSX (all sheets, large) ----------
check("large multi-sheet XLSX: figures on later sheet are found", () => {
  const wb = XLSX.utils.book_new();
  const big = [["field", "value"]];
  for (let i = 0; i < 5000; i++) big.push([`item${i}`, i]);
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(big), "Data");
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([["Total Revenue", 1250000], ["Total Assets", 3400000]]),
    "Summary");
  const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
  const parsed = parseXlsx(buffer);
  assert.ok(parsed.rows.length > 5000);
  const v = extractNamedValues({ rows: parsed.rows }, A);
  assert.equal(v.revenue, "1250000");
  assert.equal(v.assets, "3400000");
});

// ---------- PDF fixtures ----------
function makePdf(pages) {
  // Minimal uncompressed PDF; each page is an array of text lines
  // (empty array = image-only/scanned-style page with no text layer).
  const objects = [];
  const pageIds = pages.map((_, i) => 3 + i * 2);
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>`;
  pages.forEach((lines, i) => {
    const contentId = 4 + i * 2;
    const stream = lines.length
      ? "BT /F1 12 Tf 50 750 Td " +
        lines.map((l) => `(${l.replace(/[()\\]/g, "")}) Tj 0 -20 Td`).join(" ") +
        " ET"
      : "0 0 0 rg 50 50 500 700 re f"; // drawn rectangle, no text
    objects[pageIds[i]] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${contentId} 0 R /Resources << /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >> >> >>`;
    objects[contentId] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  });
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (let id = 1; id < objects.length; id++) {
    offsets[id] = pdf.length;
    pdf += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id++) {
    pdf += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(pdf, "latin1");
}

await checkAsync("multi-page text PDF extracts values from every page", async () => {
  const pdf = makePdf([
    ["LedgerCore Statement", "Total Revenue 1,250,000"],
    ["Operating Expenses 400,000", "Total Assets 3,400,000"],
    ["Total Liabilities 900,000", "Equity 2,500,000"],
  ]);
  const parsed = await parsePdf(pdf);
  assert.equal(parsed.totalPages, 3);
  const v = extractNamedValues({ text: parsed.text }, A);
  assert.deepEqual(v, {
    revenue: "1250000", expenses: "400000", assets: "3400000",
    liabilities: "900000", equity: "2500000",
  });
});

await checkAsync("scanned-style PDF has no text layer (browser OCR path triggers)", async () => {
  const parsed = await parsePdf(makePdf([[], []]));
  assert.equal(parsed.text, "");
  assert.equal(parsed.totalPages, 2);
});


// ---------- narrative bank reconciliation case (user's actual files) ----------
// Transcribed OCR-style text of the Crescent Trading Co. practice
// problem images (two versions: bank balance $15,820 and $16,420).
function brsCaseText(bank) {
  return `
Bank Reconciliation Statement
1. Case Scenario Crescent Trading Co. maintains a current bank account with Metro Commercial Bank. On October 31, 2026, the company's Cash Book (bank column) showed a debit balance of $14,850.00, whereas the Bank Statement received for the month ended October 31, 2026, reflected a credit balance of $${bank}.
2. Summary of Accounting Records Unadjusted Cash Book Balance (Debit) as of October 31, 2026 CB-10 14,850.00 Unadjusted Bank Statement Balance (Credit) as of October 31, 2026 BS-10 ${bank}
3. Reconciling Items Identified
1. Deposits in Transit: Cash and customer cheques totaling $3,450.00 were deposited into the night depository on October 30, 2026, but did not appear on the October Bank Statement.
2. Outstanding Cheques: Three cheques issued by Crescent Trading Co. during October had not yet been presented to the bank for payment by October 31: Cheque #412 for $1,120.00, Cheque #418 for $2,340.00, and Cheque #421 for $890.00.
3. Direct Customer Collection: The bank collected a note receivable of $2,200.00 plus $80.00 interest directly from a customer on October 28, 2026. No entry has been recorded in the Cash Book.
4. Dishonoured (NSF) Cheque: A cheque for $1,450.00 received from a customer, Apex Supplies, and deposited on October 22 was returned by the bank marked "Insufficient Funds" along with a $25.00 return processing fee.
5. Bank Service Charges & Standing Order: The bank debited the account for monthly account maintenance fees of $45.00 and processed an authorized standing order payment of $600.00 for commercial insurance. Neither item was entered in the Cash Book.
6. Bookkeeping Recording Error: Cheque #409, written for $540.00 to settle an account payable with Prime Logistics, cleared the bank for the correct amount of $540.00, but was erroneously recorded in the Cash Book as $450.00.
Required: (a) Prepare an Adjusted Cash Book (b) Prepare a Bank Reconciliation Statement
Balance as per Bank Statement (Unadjusted) ${bank} Add: Deposits in Transit (October 30 deposit) 3,450.00 Less: Outstanding Cheques — Cheque #412 1,120.00 Outstanding Cheques — Cheque #418 2,340.00 Outstanding Cheques — Cheque #421 890.00`;
}
check("BRS case $15,820: all items extracted, adjusted balance $14,920.00, matches", () => {
  const c = parseBankReconciliationCase(brsCaseText("15,820.00"));
  assert.ok(isBankReconCase(c));
  assert.equal(c.cashBookBalance, 14850);
  assert.equal(c.bankStatementBalance, 15820);
  assert.equal(c.depositsInTransit, 3450);
  assert.deepEqual(c.outstandingCheques, [
    { ref: "412", amount: 1120 },
    { ref: "418", amount: 2340 },
    { ref: "421", amount: 890 },
  ]);
  assert.equal(c.directCollection, 2200);
  assert.equal(c.collectionInterest, 80);
  assert.equal(c.nsfCheque, 1450);
  assert.equal(c.nsfFee, 25);
  assert.equal(c.bankCharges, 45);
  assert.equal(c.standingOrder, 600);
  assert.deepEqual(c.recordingError, { ref: "409", correct: 540, recorded: 450 });
  const r = computeBankReconciliation(c);
  assert.equal(r.adjustedCashBook, 14920);
  assert.equal(r.adjustedBankStatement, 14920);
  assert.equal(r.difference, 0);
  assert.equal(r.matches, true);
});
check("BRS case $16,420: difference reported honestly, never forced", () => {
  const c = parseBankReconciliationCase(brsCaseText("16,420.00"));
  const r = computeBankReconciliation(c);
  assert.equal(r.adjustedCashBook, 14920);
  assert.equal(r.adjustedBankStatement, 15520);
  assert.equal(r.difference, 600);
  assert.equal(r.matches, false);
});

console.log(`\nExtraction: ${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
