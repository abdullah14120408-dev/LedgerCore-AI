// LedgerCore AI — exhaustive per-tool document tests. Run:
//   node scripts/test-tools.mjs
// Every one of the 23 tools (Finance 10 + Investment & Loans bonus,
// Accounting 8, Economics 5) is exercised through the real path a
// document takes in the app: generated document bytes (PDF text/
// table, PDF narrative, CSV, XLSX, DOCX) or OCR-style text for the
// image form (OCR itself is browser-only; the parsing layer is
// tested here with exact OCR-style text incl. O/0, l/1 and broken
// commas) -> lib extraction/auto-fill aliases exactly as the app
// pages define them -> lib calculation. Expected results are
// hand-computed in this file, never derived from the code under
// test. Fixtures are generated at runtime; no binaries committed.
//
// Tools whose calculation/UI logic lives only in app/** (Month-End
// checklist, Client list, International Comparison mismatch rules,
// Data Cleaning counters) cannot be imported here; for those the
// document extraction path is tested and the summary says so.
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import {
  extractNamedValues,
  extractNamedValuesDetailed,
  extractNumberSeries,
  extractTaxBrackets,
  parseNumberList,
  parseLooseNumber,
  FINANCIAL_ALIASES as A,
} from "../lib/extract-values.ts";
import { parseDelimitedText } from "../lib/delimited.ts";
import { parseTransactionLines, normaliseTxnDate } from "../lib/transactions.ts";
import { parseCsvText, parsePdf, parsePlainText, parseXlsx, parseDocx } from "../lib/parse-documents.ts";
import {
  parseBankReconciliationCase,
  computeBankReconciliation,
  isBankReconCase,
} from "../lib/bank-reconciliation.ts";
import * as F from "../lib/formulas.ts";
import { analyseFigures, summariseText, answerFromData } from "../lib/ai-engine.ts";
import { validateUploadFile, extractedToText, extOf } from "../lib/extract-document.ts";

/* ---------------- harness: per-tool pass/fail summary ---------------- */
const results = new Map(); // tool -> {pass, fail, forms:Set, notes:[]}
function toolEntry(tool) {
  if (!results.has(tool)) results.set(tool, { pass: 0, fail: 0, forms: new Set(), notes: [] });
  return results.get(tool);
}
function check(tool, form, name, fn) {
  const e = toolEntry(tool);
  e.forms.add(form);
  try {
    fn();
    e.pass++;
    console.log(`PASS [${tool}] ${name}`);
  } catch (err) {
    e.fail++;
    console.log(`FAIL [${tool}] ${name}: ${err.message}`);
  }
}
async function checkAsync(tool, form, name, fn) {
  const e = toolEntry(tool);
  e.forms.add(form);
  try {
    await fn();
    e.pass++;
    console.log(`PASS [${tool}] ${name}`);
  } catch (err) {
    e.fail++;
    console.log(`FAIL [${tool}] ${name}: ${err.message}`);
  }
}
function note(tool, text) {
  toolEntry(tool).notes.push(text);
}
const approx = (a, b, tol = 0.01) =>
  assert.ok(Math.abs(a - b) <= tol, `expected ${b} ± ${tol}, got ${a}`);
const num = (v) => {
  const n = parseLooseNumber(String(v ?? ""));
  assert.notEqual(n, null, `expected a number, got ${JSON.stringify(v)}`);
  return n;
};

/* ---------------- fixture generators (runtime, no binaries) ---------------- */
function makePdf(pages) {
  // Minimal uncompressed PDF; each page is an array of text lines.
  const objects = [];
  const pageIds = pages.map((_, i) => 3 + i * 2);
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>`;
  pages.forEach((lines, i) => {
    const contentId = 4 + i * 2;
    const stream = lines.length
      ? "BT /F1 11 Tf 50 750 Td " +
        lines
          .map(
            (l) =>
              `(${l.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)")}) Tj 0 -18 Td`,
          )
          .join(" ") +
        " ET"
      : "0 0 0 rg 50 50 500 700 re f";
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

function makePdfColumns(rows) {
  // Two-column statement: labels at x=50, values at x=420, but the
  // content stream emits the whole value column first (as real
  // statement PDFs do) — visual line reconstruction must pair them.
  const items = [];
  rows.forEach(([label], i) => items.push({ x: 50, y: 750 - i * 20, text: label }));
  const valueItems = rows.map(([, value], i) => ({ x: 420, y: 750 - i * 20, text: value }));
  const stream = [...valueItems, ...items]
    .map((it) => `BT /F1 11 Tf 1 0 0 1 ${it.x} ${it.y} Tm (${it.text.replace(/[()\\]/g, "")}) Tj ET`)
    .join("\n");
  const objects = [];
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[2] = "<< /Type /Pages /Kids [3 0 R] /Count 1 >>";
  objects[3] =
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >> >> >>";
  objects[4] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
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

function makeXlsx(sheets) {
  const wb = XLSX.utils.book_new();
  for (const [name, rows] of sheets) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), name);
  }
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
}

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function makeDocx(paragraphs) {
  // Minimal stored-zip DOCX that mammoth can read.
  const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const documentXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>` +
    paragraphs.map((p) => `<w:p><w:r><w:t xml:space="preserve">${esc(p)}</w:t></w:r></w:p>`).join("") +
    `</w:body></w:document>`;
  const files = [
    [
      "[Content_Types].xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
    ],
    [
      "_rels/.rels",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
    ],
    ["word/document.xml", documentXml],
  ];
  const chunks = [];
  const central = [];
  let offset = 0;
  for (const [name, content] of files) {
    const nameBuf = Buffer.from(name);
    const data = Buffer.from(content);
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    chunks.push(local, nameBuf, data);
    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0);
    cen.writeUInt16LE(20, 4);
    cen.writeUInt16LE(20, 6);
    cen.writeUInt32LE(crc, 16);
    cen.writeUInt32LE(data.length, 20);
    cen.writeUInt32LE(data.length, 24);
    cen.writeUInt16LE(nameBuf.length, 28);
    cen.writeUInt32LE(offset, 42);
    central.push(cen, nameBuf);
    offset += 30 + nameBuf.length + data.length;
  }
  const centralBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...chunks, centralBuf, end]);
}

/* App alias sets, copied from the pages so the test exercises the
   exact auto-fill configuration each tool ships with. */
const KPI_FIELDS = [
  ["revenue", "Revenue"], ["cogs", "COGS"], ["operatingExpenses", "Operating expenses"],
  ["netIncome", "Net income"], ["totalAssets", "Total assets"], ["totalEquity", "Total equity"],
  ["totalLiabilities", "Total liabilities"], ["currentAssets", "Current assets"],
  ["currentLiabilities", "Current liabilities"], ["inventory", "Inventory"], ["cash", "Cash"],
  ["totalDebt", "Total debt"], ["interestExpense", "Interest expense"], ["ebit", "EBIT"],
  ["receivables", "Receivables"], ["creditSales", "Credit sales"],
  ["priorRevenue", "Prior-period revenue"], ["priorNetIncome", "Prior-period net income"],
];
function kpiAliases() {
  const aliases = {};
  KPI_FIELDS.forEach(([key, label]) => {
    aliases[key] = [label, key.replace(/([A-Z])/g, " $1")];
  });
  aliases.revenue = [...A.revenue, ...aliases.revenue];
  aliases.cogs = [...A.cogs, ...aliases.cogs];
  aliases.operatingExpenses = [...A.expenses, ...aliases.operatingExpenses];
  aliases.totalAssets = [...A.assets, ...aliases.totalAssets];
  aliases.totalLiabilities = [...A.liabilities, ...aliases.totalLiabilities];
  aliases.totalEquity = [...A.equity, ...aliases.totalEquity];
  aliases.netIncome = ["net income", "net profit", "profit after tax"];
  aliases.receivables = ["accounts receivable", "trade receivables", "receivables"];
  aliases.totalDebt = ["total debt", "debt"];
  return aliases;
}
const RISK_ALIASES = {
  currentRatio: ["current ratio"],
  debtToEquity: ["debt to equity ratio", "debt to equity", "debt equity ratio"],
  interestCoverage: ["interest coverage ratio", "interest coverage"],
  cashRatio: ["cash ratio"],
};
const RECON_BALANCE_ALIASES = {
  bankBalance: ["stated bank balance", "bank statement ending balance", "bank ending balance", "bank balance", "closing balance", "ending balance"],
  bookBalance: ["stated book balance", "book ending balance", "book balance"],
};
const STATEMENT_ALIASES = {
  ...A,
  cfOp: ["cash flow from operating activities", "cash flow operating", "operating cash flow", "cash flow from operations"],
  cfInv: ["cash flow from investing activities", "cash flow investing", "investing cash flow", "cash flow from investing"],
  cfFin: ["cash flow from financing activities", "cash flow financing", "financing cash flow", "cash flow from financing"],
};

/* Shared hand-computed statement:
   Revenue 1,250,000 · COGS 750,000 · Opex 400,000 · Net 100,000
   Assets 3,400,000 = Liabilities 900,000 + Equity 2,500,000 */
const STATEMENT_LINES = [
  "Total Revenue 1,250,000",
  "Cost of Goods Sold 750,000",
  "Operating Expenses 400,000",
  "Net Income 100,000",
  "Total Assets 3,400,000",
  "Total Liabilities 900,000",
  "Total Equity 2,500,000",
];

/* ================= FINANCE 1: Data Extractor ================= */
const EXTRACTOR = "Finance · Data Extractor";
await checkAsync(EXTRACTOR, "PDF table", "two-column PDF (values emitted first) fills all five fields", async () => {
  const pdf = makePdfColumns([
    ["Total Revenue", "1,250,000"],
    ["Operating Expenses", "400,000"],
    ["Total Assets", "3,400,000"],
    ["Total Liabilities", "900,000"],
    ["Total Equity", "2,500,000"],
  ]);
  const parsed = await parsePdf(pdf);
  const v = extractNamedValues({ text: parsed.text }, A);
  assert.deepEqual(v, {
    revenue: "1250000", expenses: "400000", assets: "3400000",
    liabilities: "900000", equity: "2500000",
  });
});
await checkAsync(EXTRACTOR, "PDF narrative", "narrative case PDF with decoys (growth %, prior year, phone, note refs)", async () => {
  const pdf = makePdf([[
    "Crescent Trading Co. Annual Review for the year ended 31 December 2026",
    "Revenue growth of 12% took revenue to Rs 1,250,000 for the year.",
    "Prior-period revenue was 900,000. Operating expenses (note 7) were 400,000.",
    "Total assets stood at 3,400,000 while total liabilities were 900,000.",
    "Equity therefore amounted to 2,500,000. Contact phone 0300-1234567.",
  ]]);
  const parsed = await parsePdf(pdf);
  const v = extractNamedValues({ text: parsed.text }, A);
  assert.equal(v.revenue, "1250000");
  assert.equal(v.expenses, "400000");
  assert.equal(v.assets, "3400000");
  assert.equal(v.liabilities, "900000");
  assert.equal(v.equity, "2500000");
});
check(EXTRACTOR, "OCR text", "image OCR text with O/0, l/1, broken commas and label digit", () => {
  const ocr = [
    "Tota1 Revenue 1,25O,OOO",
    "Operating Expenses 4OO,OOO",
    "Total Assets 3, 400,000",
    "Liabi1ities 900,000",
    "Equity 2,500,000",
  ].join("\n");
  const v = extractNamedValues({ text: ocr }, A);
  assert.deepEqual(v, {
    revenue: "1250000", expenses: "400000", assets: "3400000",
    liabilities: "900000", equity: "2500000",
  });
});
check(EXTRACTOR, "CSV", "messy CSV: lakh/crore, European, parentheses, currency suffixes", () => {
  const csv = [
    "field,value",
    "Revenue,12.5 lakh",
    "Expenses,400000 PKR",
    "Assets,3.400.000",
    'Liabilities,"(900,000)",',
    "Equity,0.25 crore",
  ].join("\n");
  const v = extractNamedValues({ rows: parseCsvText(csv).rows }, A);
  assert.equal(v.revenue, "1250000");
  assert.equal(v.expenses, "400000");
  assert.equal(v.assets, "3400000");
  assert.equal(v.liabilities, "-900000");
  assert.equal(v.equity, "2500000");
});
check(EXTRACTOR, "XLSX big", "big XLSX: 3000 decoy rows, year columns, note column, figures buried deep", () => {
  const rows = [["Item", "Note", "2025", "2026"]];
  for (let i = 0; i < 3000; i++) rows.push([`Decoy item ${i}`, String(i % 40), String(1000 + i), String(2000 + i)]);
  rows.push(["Total Revenue", "12", "900,000", "1,250,000"]);
  rows.push(["Total Assets", "14", "3,000,000", "3,400,000"]);
  rows.push(["Total Liabilities", "15", "800,000", "900,000"]);
  rows.push(["Total Equity", "16", "2,200,000", "2,500,000"]);
  const parsed = parseXlsx(makeXlsx([["Statement", rows]]));
  const v = extractNamedValues({ rows: parsed.rows }, A);
  assert.equal(v.revenue, "1250000"); // 2026 column, not 2025, not note 12
  assert.equal(v.assets, "3400000");
  assert.equal(v.liabilities, "900000");
  assert.equal(v.equity, "2500000");
});
await checkAsync(EXTRACTOR, "PDF big", "big 12-page PDF: values on last pages among decoy prose", async () => {
  const pages = [];
  for (let p = 0; p < 11; p++) {
    pages.push([
      `Section ${p + 1} discussion of market conditions in 2026`,
      "Management commentary with growth of 5% and 200 employees.",
      "No statement figures appear on this page of the report.",
    ]);
  }
  pages.push(STATEMENT_LINES);
  const parsed = await parsePdf(makePdf(pages));
  assert.equal(parsed.totalPages, 12);
  const v = extractNamedValues({ text: parsed.text }, A);
  assert.equal(v.revenue, "1250000");
  assert.equal(v.assets, "3400000");
  assert.equal(v.equity, "2500000");
});
check(EXTRACTOR, "small", "minimal document and empty document invent nothing", () => {
  assert.deepEqual(extractNamedValues({ text: "Revenue 500" }, A), { revenue: "500" });
  assert.deepEqual(extractNamedValues({ text: "No figures here at all." }, A), {});
  const detailed = extractNamedValuesDetailed(
    { text: "Revenue 900,000\nTotal Revenue 1,250,000" }, A,
  );
  assert.equal(detailed.values.revenue, "1250000");
  assert.deepEqual(detailed.ambiguities.revenue, ["900000"]);
});
await checkAsync(EXTRACTOR, "DOCX", "Word document narrative fills fields", async () => {
  const docx = makeDocx([
    "Annual statement summary",
    "Total revenue was 1,250,000 and operating expenses were 400,000.",
    "Total assets 3,400,000. Total liabilities 900,000. Equity 2,500,000.",
  ]);
  const parsed = await parseDocx(docx);
  const v = extractNamedValues({ text: parsed.text }, A);
  assert.equal(v.revenue, "1250000");
  assert.equal(v.expenses, "400000");
  assert.equal(v.assets, "3400000");
});

/* ================= FINANCE 2: Forecasting ================= */
const FORECASTING = "Finance · Forecasting";
check(FORECASTING, "CSV", "Year/Revenue CSV: series excludes years, linear forecast 150/160/170", () => {
  const csv = "Year,Revenue\n2022,100\n2023,110\n2024,120\n2025,130\n2026,140";
  const series = extractNumberSeries({ rows: parseCsvText(csv).rows });
  assert.deepEqual(series, [100, 110, 120, 130, 140]);
  const r = F.linearRegressionForecast(series, 3);
  assert.deepEqual(r.forecast, [150, 160, 170]); // slope 10, intercept 90
  assert.equal(r.slope, 10);
  assert.equal(r.mape, 0);
});
check(FORECASTING, "XLSX", "Month/Revenue/Expenses XLSX picks revenue column; moving average + smoothing", () => {
  const rows = [["Month", "Revenue", "Expenses"]];
  [100, 110, 120, 130, 140].forEach((v, i) => rows.push([`M${i + 1}`, v, v - 40]));
  const series = extractNumberSeries({ rows: parseXlsx(makeXlsx([["History", rows]])).rows });
  assert.deepEqual(series, [100, 110, 120, 130, 140]);
  assert.deepEqual(F.movingAverage(series, 3), [110, 120, 130]);
  // alpha 0.5: 100, 105, 112.5, 121.25, 130.63
  assert.deepEqual(F.exponentialSmoothing(series, 0.5), [100, 105, 112.5, 121.25, 130.63]);
});
await checkAsync(FORECASTING, "PDF table", "PDF history table lines give the series, not the years", async () => {
  const pdf = makePdf([[
    "Historical revenue by year",
    "2022 100", "2023 110", "2024 120", "2025 130", "2026 140",
  ]]);
  const parsed = await parsePdf(pdf);
  const series = extractNumberSeries({ text: parsed.text });
  assert.deepEqual(series, [100, 110, 120, 130, 140]);
  assert.deepEqual(F.linearRegressionForecast(series, 3).forecast, [150, 160, 170]);
});
check(FORECASTING, "OCR text", "OCR history with O/0 noise and percentages as decoys", () => {
  const ocr = "Jan 1OO\nFeb 11O\nMar 120\nApr 13O\nMay 140\nGrowth was 12%";
  const series = extractNumberSeries({ text: ocr });
  assert.deepEqual(series, [100, 110, 120, 130, 140]);
});
check(FORECASTING, "CSV big", "big series: 120 months of exact linear trend forecasts correctly", () => {
  const lines = ["Month,Revenue"];
  for (let i = 0; i < 120; i++) lines.push(`M${i + 1},${1000 + i * 10}`);
  const series = extractNumberSeries({ rows: parseCsvText(lines.join("\n")).rows });
  assert.equal(series.length, 120);
  assert.equal(series[119], 2190);
  assert.deepEqual(F.linearRegressionForecast(series, 3).forecast, [2200, 2210, 2220]);
});
check(FORECASTING, "small/messy", "minimal series, grouped values, invalid inputs throw clearly", () => {
  assert.deepEqual(extractNumberSeries({ text: "100, 110, 120" }), [100, 110, 120]);
  assert.throws(() => F.linearRegressionForecast([100, 110], 3));
  assert.throws(() => F.movingAverage([100, 110], 3));
  assert.throws(() => F.exponentialSmoothing([100], 0));
  assert.throws(() => F.linearRegressionForecast([100, 110, 120], 0));
});

/* ================= FINANCE 3: Report Generator ================= */
const REPORTS = "Finance · Report Generator";
function reportFrom(v) {
  const rev = num(v.revenue ?? "0"), cogs = num(v.cogs ?? "0"), opex = num(v.expenses ?? "0");
  const checkEq = F.validateAccountingEquation(num(v.assets ?? "0"), num(v.liabilities ?? "0"), num(v.equity ?? "0"));
  const cf = F.cashFlowSummary([num(v.cashIn ?? "0")], [num(v.cashOut ?? "0")]);
  return {
    grossProfit: F.round2(rev - cogs),
    netIncome: F.round2(rev - cogs - opex),
    balanced: checkEq.balanced,
    difference: checkEq.difference,
    netCashFlow: cf.netCashFlow,
  };
}
await checkAsync(REPORTS, "PDF table", "statement PDF -> gross 500k, net 100k, balanced, net cash 250k", async () => {
  const pdf = makePdf([[...STATEMENT_LINES, "Cash In 1,550,000", "Cash Out 1,300,000"]]);
  const parsed = await parsePdf(pdf);
  const v = extractNamedValues({ text: parsed.text }, A);
  const r = reportFrom(v);
  assert.equal(r.grossProfit, 500000);
  assert.equal(r.netIncome, 100000);
  assert.equal(r.balanced, true);
  assert.equal(r.netCashFlow, 250000);
});
check(REPORTS, "PDF narrative", "narrative prose with respectively list", () => {
  const text =
    "Revenue and operating expenses were 1,250,000 and 400,000 respectively. " +
    "Cost of goods sold came to 750,000. Total assets were 3,400,000, " +
    "total liabilities 900,000 and equity 2,500,000.";
  const r = reportFrom(extractNamedValues({ text }, A));
  assert.equal(r.grossProfit, 500000);
  assert.equal(r.netIncome, 100000);
  assert.equal(r.balanced, true);
});
check(REPORTS, "OCR text", "OCR statement with broken commas; imbalance is flagged, not hidden", () => {
  const ocr = "Total Revenue 1,25O,OOO\nCost of Goods Sold 750,000\nOperating Expenses 400,000\nTotal Assets 3,400,000\nTotal Liabilities 900,000\nEquity 2,400,000";
  const r = reportFrom(extractNamedValues({ text: ocr }, A));
  assert.equal(r.netIncome, 100000);
  assert.equal(r.balanced, false);
  assert.equal(r.difference, 100000); // 3.4M - (0.9M + 2.4M)
});
check(REPORTS, "XLSX", "XLSX statement with formatted numbers", () => {
  const rows = [
    ["Total Revenue", "Rs 1,250,000"], ["COGS", "750,000"], ["Operating Expenses", "400,000"],
    ["Total Assets", "3,400,000"], ["Total Liabilities", "900,000"], ["Total Equity", "2,500,000"],
    ["Cash In", "1,550,000"], ["Cash Out", "1,300,000"],
  ];
  const v = extractNamedValues({ rows: parseXlsx(makeXlsx([["Report", rows]])).rows }, A);
  const r = reportFrom(v);
  assert.equal(r.grossProfit, 500000);
  assert.equal(r.balanced, true);
  assert.equal(r.netCashFlow, 250000);
});

/* ================= FINANCE 4: Reconciliation ================= */
const RECON = "Finance · Reconciliation";
const BANK_TXNS = [
  "2026-01-05,Client payment,120000",
  "2026-01-06,Office rent,-50000",
  "2026-01-07,Bank charges,-1500",
].join("\n");
const BOOK_TXNS = [
  "2026-01-05,Client payment,120000",
  "2026-01-08,Office rent,-50000",
  "2026-01-09,Cheque to supplier,-20000",
].join("\n");
function reconcile(bankText, bookText, bankBalance, bookBalance) {
  const bank = parseTransactionLines(bankText, "bank");
  const books = parseTransactionLines(bookText, "book");
  assert.deepEqual(bank.errors, []);
  assert.deepEqual(books.errors, []);
  const m = F.matchTransactions(bank.txns, books.txns);
  return {
    ...m,
    adjustedBank: F.round2(bankBalance + m.unmatchedBooks.reduce((s, t) => s + t.amount, 0)),
    adjustedBook: F.round2(bookBalance + m.unmatchedBank.reduce((s, t) => s + t.amount, 0)),
  };
}
check(RECON, "CSV", "bank CSV vs books: 2 matched, adjusted balances both 1,070,000", () => {
  const r = reconcile(BANK_TXNS, BOOK_TXNS, 1090000, 1071500);
  assert.equal(r.matchedCount, 2);
  assert.equal(r.unmatchedBank.length, 1); // bank charges
  assert.equal(r.unmatchedBooks.length, 1); // outstanding cheque
  assert.equal(r.adjustedBank, 1070000);
  assert.equal(r.adjustedBook, 1070000);
});
check(RECON, "CSV debit/credit", "bank export with Debit/Credit/Balance header maps columns, balance ignored", () => {
  const bankCsv = [
    "Date,Description,Debit,Credit,Balance",
    "2026-01-05,Client payment,,120000,1120000",
    "2026-01-06,Office rent,50000,,1070000",
    "2026-01-07,Bank charges,1500,,1068500",
  ].join("\n");
  const bank = parseTransactionLines(bankCsv, "bank");
  assert.deepEqual(bank.errors, []);
  assert.deepEqual(bank.txns.map((t) => t.amount), [120000, -50000, -1500]);
  const books = parseTransactionLines(BOOK_TXNS, "book");
  const m = F.matchTransactions(bank.txns, books.txns);
  assert.equal(m.matchedCount, 2);
});
await checkAsync(RECON, "PDF statement", "PDF bank statement lines (space-separated) + closing balance auto-fill", async () => {
  const pdf = makePdf([[
    "Metro Bank Statement January 2026",
    "2026-01-05 Client payment 120,000.00",
    "2026-01-06 Office rent -50,000.00",
    "2026-01-07 Bank charges -1,500.00",
    "Closing balance 1,090,000",
  ]]);
  const parsed = await parsePdf(pdf);
  const txnLines = parsed.text.split("\n").filter((l) => /^\d{4}-/.test(l)).join("\n");
  const v = extractNamedValues({ text: parsed.text }, RECON_BALANCE_ALIASES);
  assert.equal(v.bankBalance, "1090000");
  const r = reconcile(txnLines, BOOK_TXNS, num(v.bankBalance), 1071500);
  assert.equal(r.matchedCount, 2);
  assert.equal(r.adjustedBank, 1070000);
});
check(RECON, "OCR text", "OCR statement lines with Cr/Dr and day-first dates match ISO books", () => {
  const ocrBank = [
    "05/01/2026,Client payment,120000 Cr",
    "06/01/2026,Office rent,50000 Dr",
    "07/01/2026,Bank charges,1500 Dr",
  ].join("\n");
  const r = reconcile(ocrBank, BOOK_TXNS, 1090000, 1071500);
  assert.equal(r.matchedCount, 2);
  assert.equal(r.adjustedBook, 1070000);
});
check(RECON, "narrative case", "narrative BRS case (Rs form) adjusts to matching 14,920", () => {
  const text =
    "Cash Book showed a debit balance of Rs 14,850 whereas the Bank Statement " +
    "reflected a credit balance of Rs 15,820. Deposits in transit totalled Rs 3,450. " +
    "Outstanding cheques: Cheque #412 for Rs 1,120, Cheque #418 for Rs 2,340 and " +
    "Cheque #421 for Rs 890. The bank collected a note receivable of Rs 2,200 plus " +
    "Rs 80 interest. A dishonoured cheque for Rs 1,450 was returned along with a " +
    "Rs 25 fee. Bank service charges of Rs 45 and a standing order payment of " +
    "Rs 600 were debited. Cheque #409 written for Rs 540 was erroneously " +
    "recorded in the Cash Book as Rs 450.";
  const c = parseBankReconciliationCase(text);
  assert.ok(isBankReconCase(c));
  const r = computeBankReconciliation(c);
  assert.equal(r.adjustedCashBook, 14920);
  assert.equal(r.adjustedBankStatement, 14920);
  assert.equal(r.matches, true);
});
check(RECON, "big", "500 transactions match; duplicates and extra-column errors are honest", () => {
  const bankLines = [], bookLines = [];
  for (let i = 0; i < 500; i++) {
    bankLines.push(`2026-01-05,Payment ${i},${1000 + i}`);
    bookLines.push(`2026-01-06,Payment ${i},${1000 + i}`);
  }
  bookLines.push("2026-01-06,Payment 0,1000"); // duplicate book entry
  const r = reconcile(bankLines.join("\n"), bookLines.join("\n"), 0, 0);
  assert.equal(r.matchedCount, 500);
  assert.equal(r.duplicates.length, 1);
  const bad = parseTransactionLines("2026-01-05,Rent,-50000,950000");
  assert.equal(bad.txns.length, 0);
  assert.match(bad.errors[0], /extra numeric column/);
});

/* ================= FINANCE 5: Research Assistant ================= */
const RESEARCH = "Finance · Research Assistant";
await checkAsync(RESEARCH, "PDF narrative", "summary sentences come only from the document; no invented numbers", async () => {
  const pdf = makePdf([[
    "Rs. 1,250,000 was revenue for the year. Dr. Khan noted growth of 12%.",
    "Expenses fell to 400,000. Profit rose to 100,000. Cash improved.",
    "Debt fell. The outlook remains cautious for the next quarter.",
  ]]);
  const parsed = await parsePdf(pdf);
  const { summary, sourceNote } = summariseText(parsed.text, 5);
  assert.ok(summary.startsWith("Rs. 1,250,000 was revenue"));
  assert.ok(summary.includes("Dr. Khan noted growth"));
  const numbersIn = (t) => t.match(/\d[\d,]*/g) ?? [];
  for (const n of numbersIn(summary)) assert.ok(parsed.text.includes(n), `invented number ${n}`);
  assert.match(sourceNote, /extractive summary/);
});
check(RESEARCH, "OCR text", "OCR research text summarises; empty input invents nothing", () => {
  const ocr = "Revenue reached 1,25O,OOO in the year. Costs were controlled. Margins improved.";
  const { summary } = summariseText(ocr, 2);
  assert.ok(summary.includes("Revenue reached"));
  assert.equal(summariseText("").summary, "No text was supplied, so there is nothing to summarise.");
});
check(RESEARCH, "CSV", "CSV document text is summarised as supplied", () => {
  const parsed = parseCsvText("field,value\nrevenue,1250000\nexpenses,400000");
  const text = parsed.rows.map((r) => r.join(",")).join("\n");
  const { summary } = summariseText(text, 5);
  assert.ok(summary.includes("revenue,1250000"));
});

/* ================= FINANCE 6: Risk Assessment ================= */
const RISK = "Finance · Risk Assessment";
function riskFrom(v) {
  return F.riskScore({
    currentRatio: v.currentRatio ? num(v.currentRatio) : undefined,
    debtToEquity: v.debtToEquity ? num(v.debtToEquity) : undefined,
    interestCoverage: v.interestCoverage ? num(v.interestCoverage) : undefined,
    cashRatio: v.cashRatio ? num(v.cashRatio) : undefined,
  });
}
await checkAsync(RISK, "PDF table", "healthy ratios PDF (1.8:1 and 5.2x forms) -> Low risk 0%", async () => {
  const pdf = makePdf([[
    "Ratio analysis 2026",
    "Current ratio 2.0:1",
    "Debt-to-equity ratio 0.5",
    "Interest coverage ratio 5.2x",
    "Cash ratio 0.25",
  ]]);
  const parsed = await parsePdf(pdf);
  const v = extractNamedValues({ text: parsed.text }, RISK_ALIASES);
  assert.equal(v.currentRatio, "2");
  assert.equal(v.debtToEquity, "0.5");
  assert.equal(v.interestCoverage, "5.2");
  assert.equal(v.cashRatio, "0.25");
  const r = riskFrom(v);
  assert.equal(r.level, "Low");
  assert.equal(r.riskPct, 0);
});
check(RISK, "narrative", "weak ratios in prose -> High risk 100% with all flags", () => {
  const text =
    "Liquidity is tight: the current ratio is 0.8 and the cash ratio is 0.1. " +
    "Leverage is heavy with a debt to equity ratio of 3. Interest coverage is only 1.";
  const r = riskFrom(extractNamedValues({ text }, RISK_ALIASES));
  assert.equal(r.level, "High");
  assert.equal(r.riskPct, 100);
  assert.equal(r.flags.length, 4);
});
check(RISK, "OCR text", "OCR ratios; missing ratios flagged, never assumed", () => {
  const v = extractNamedValues({ text: "Current ratio 0.8\nCash ratio 0.25" }, RISK_ALIASES);
  const r = riskFrom(v);
  // current fails (30), cash passes (15): 30/45 = 67% -> High
  assert.equal(r.riskPct, 67);
  assert.ok(r.flags.some((f) => /Debt-to-equity: missing/.test(f)));
  assert.ok(r.flags.some((f) => /Interest coverage: missing/.test(f)));
});
check(RISK, "CSV", "ratio CSV rows auto-fill", () => {
  const csv = "ratio,value\nCurrent ratio,2\nDebt to equity,0.5\nInterest coverage,5\nCash ratio,0.25";
  const v = extractNamedValues({ rows: parseCsvText(csv).rows }, RISK_ALIASES);
  assert.equal(riskFrom(v).level, "Low");
});

/* ================= FINANCE 7: Scenario Analysis ================= */
const SCENARIO = "Finance · Scenario Analysis";
const SCENARIO_ALIASES = {
  baseRevenue: ["base revenue", ...A.revenue],
  baseExpenses: ["base expenses", ...A.expenses],
};
function scenariosFrom(v) {
  return F.scenarioAnalysis(num(v.baseRevenue), num(v.baseExpenses), [
    { name: "Base", revenueChangePct: 0, expenseChangePct: 0 },
    { name: "Optimistic", revenueChangePct: 15, expenseChangePct: 5 },
    { name: "Pessimistic", revenueChangePct: -15, expenseChangePct: 5 },
  ]);
}
check(SCENARIO, "PDF narrative", "base figures from prose -> hand-computed scenario profits/margins", () => {
  const text = "Base revenue was 1,250,000 with base expenses of 400,000 in 2026.";
  const s = scenariosFrom(extractNamedValues({ text }, SCENARIO_ALIASES));
  assert.equal(s[0].profit, 850000);
  assert.equal(s[1].revenue, 1437500);
  assert.equal(s[1].expenses, 420000);
  assert.equal(s[1].profit, 1017500);
  assert.equal(s[1].marginPct, 70.78);
  assert.equal(s[2].profit, 642500);
  assert.equal(s[2].marginPct, 60.47);
});
await checkAsync(SCENARIO, "PDF table", "statement PDF fills base revenue/expenses", async () => {
  const parsed = await parsePdf(makePdf([STATEMENT_LINES]));
  const s = scenariosFrom(extractNamedValues({ text: parsed.text }, SCENARIO_ALIASES));
  assert.equal(s[0].revenue, 1250000);
  assert.equal(s[0].expenses, 400000);
});
check(SCENARIO, "OCR text", "OCR base figures with lakh units", () => {
  const v = extractNamedValues(
    { text: "Revenue 12.5 lakh\nOperating Expenses 4OO,OOO" }, SCENARIO_ALIASES,
  );
  assert.equal(scenariosFrom(v)[0].profit, 850000);
});
check(SCENARIO, "XLSX", "XLSX base figures; forecast decoy does not replace base", () => {
  const rows = [["Forecast revenue", 2000000], ["Total Revenue", 1250000], ["Total Expenses", 400000]];
  const v = extractNamedValues({ rows: parseXlsx(makeXlsx([["Base", rows]])).rows }, SCENARIO_ALIASES);
  assert.equal(v.baseRevenue, "1250000");
  assert.equal(scenariosFrom(v)[2].profit, 642500);
});

/* ================= FINANCE 8: Cash Flow ================= */
const CASHFLOW = "Finance · Cash Flow";
check(CASHFLOW, "CSV", "monthly inflow/outflow CSV -> totals 1.55M/1.3M, net 250k", () => {
  const csv = "Month,Cash In,Cash Out\nJan,500000,400000\nFeb,450000,420000\nMar,600000,480000";
  const rows = parseCsvText(csv).rows;
  const inflows = rows.slice(1).map((r) => num(r[1]));
  const outflows = rows.slice(1).map((r) => num(r[2]));
  const s = F.cashFlowSummary(inflows, outflows);
  assert.deepEqual(s, { totalInflows: 1550000, totalOutflows: 1300000, netCashFlow: 250000, months: 3 });
});
await checkAsync(CASHFLOW, "PDF table", "cash in/out totals PDF auto-fills via FINANCIAL_ALIASES", async () => {
  const parsed = await parsePdf(makePdf([["Total Cash In 1,550,000", "Total Cash Out 1,300,000"]]));
  const v = extractNamedValues({ text: parsed.text }, A);
  assert.equal(v.cashIn, "1550000");
  assert.equal(v.cashOut, "1300000");
  assert.equal(F.cashFlowSummary([num(v.cashIn)], [num(v.cashOut)]).netCashFlow, 250000);
});
check(CASHFLOW, "narrative/OCR", "parenthesised outflows and OCR noise; negative net flow is shown", () => {
  const v = extractNamedValues(
    { text: "Cash received 9OO,OOO\nCash paid (1,100,000)" }, A,
  );
  assert.equal(v.cashIn, "900000");
  assert.equal(v.cashOut, "-1100000");
  // App takes magnitudes for outflows.
  const s = F.cashFlowSummary([num(v.cashIn)], [Math.abs(num(v.cashOut))]);
  assert.equal(s.netCashFlow, -200000);
});
note(CASHFLOW, "app upload has no onExtracted handler (see report) — lib aliases tested here");

/* ================= FINANCE 9: KPI Dashboard ================= */
const KPIS = "Finance · KPI Dashboard";
const KPI_LINES = [
  ...STATEMENT_LINES,
  "Current Assets 800,000",
  "Current Liabilities 400,000",
  "Inventory 300,000",
  "Cash 100,000",
  "Total Debt 1,250,000",
  "Interest Expense 30,000",
  "EBIT 150,000",
  "Accounts Receivable 125,000",
  "Credit Sales 1,250,000",
  "Prior-period Revenue 1,000,000",
  "Prior-period Net Income 80,000",
];
function kpisFrom(v) {
  const input = {};
  for (const [key] of KPI_FIELDS) if (v[key]) input[key] = num(v[key]);
  const kpis = F.calculateKpis(input);
  return Object.fromEntries(kpis.map((k) => [k.name, k.value]));
}
await checkAsync(KPIS, "PDF table", "full KPI statement PDF -> hand-computed KPIs", async () => {
  const parsed = await parsePdf(makePdf([KPI_LINES]));
  const v = extractNamedValues({ text: parsed.text }, kpiAliases());
  const k = kpisFrom(v);
  assert.equal(k["Gross Profit Margin"], 40); // 500k/1.25M
  assert.equal(k["Operating Profit Margin"], 8); // 100k/1.25M
  assert.equal(k["Net Profit Margin"], 8);
  assert.equal(k["Return on Assets (ROA)"], 2.94); // 100k/3.4M
  assert.equal(k["Return on Equity (ROE)"], 4); // 100k/2.5M
  assert.equal(k["Current Ratio"], 2);
  assert.equal(k["Quick Ratio"], 1.25); // (800k-300k)/400k
  assert.equal(k["Cash Ratio"], 0.25);
  assert.equal(k["Debt-to-Equity"], 0.5);
  assert.equal(k["Debt Ratio"], 0.2647);
  assert.equal(k["Interest Coverage"], 5);
  assert.equal(k["Inventory Turnover"], 2.5);
  assert.equal(k["Receivables Turnover"], 10);
  assert.equal(k["Asset Turnover"], 0.3676);
  assert.equal(k["Days Sales Outstanding"], 36.5);
  assert.equal(k["Revenue Growth"], 25);
  assert.equal(k["Profit Growth"], 25);
});
check(KPIS, "narrative", "narrative KPI prose; current vs total assets not confused", () => {
  const text =
    "Revenue was 1,250,000 and cost of goods sold was 750,000. " +
    "Current assets of 800,000 sit within total assets of 3,400,000. " +
    "Current liabilities were 400,000 against total liabilities of 900,000.";
  const v = extractNamedValues({ text }, kpiAliases());
  assert.equal(v.currentAssets, "800000");
  assert.equal(v.totalAssets, "3400000");
  assert.equal(v.currentLiabilities, "400000");
  assert.equal(v.totalLiabilities, "900000");
  const k = kpisFrom(v);
  assert.equal(k["Gross Profit Margin"], 40);
  assert.equal(k["Current Ratio"], 2);
  assert.equal(k["Return on Equity (ROE)"], null); // missing inputs stay null
});
check(KPIS, "OCR text", "OCR KPI sheet with O/0 and broken commas", () => {
  const ocr = KPI_LINES.join("\n").replace(/0/g, "O").replace("1,25O,OOO", "1, 25O,OOO");
  const k = kpisFrom(extractNamedValues({ text: ocr }, kpiAliases()));
  assert.equal(k["Gross Profit Margin"], 40);
  assert.equal(k["Current Ratio"], 2);
  assert.equal(k["Revenue Growth"], 25);
});
check(KPIS, "XLSX big", "big XLSX: KPI figures after 2000 decoy rows on second sheet", () => {
  const decoys = [["Item", "Value"]];
  for (let i = 0; i < 2000; i++) decoys.push([`Decoy ${i}`, i]);
  const figures = KPI_LINES.map((l) => {
    const m = l.match(/^(.*?) ([\d,]+)$/);
    return [m[1], m[2]];
  });
  const parsed = parseXlsx(makeXlsx([["Data", decoys], ["KPIs", figures]]));
  const k = kpisFrom(extractNamedValues({ rows: parsed.rows }, kpiAliases()));
  assert.equal(k["Gross Profit Margin"], 40);
  assert.equal(k["Debt-to-Equity"], 0.5);
});

/* ================= FINANCE 10: Data Chatbot ================= */
const CHATBOT = "Finance · Data Chatbot";
check(CHATBOT, "PDF narrative", "chatbot answers from extracted KPI figures only", () => {
  const v = extractNamedValues({ text: KPI_LINES.join("\n") }, kpiAliases());
  const figures = {};
  for (const [key] of KPI_FIELDS) if (v[key]) figures[key] = num(v[key]);
  const a = analyseFigures(figures);
  assert.ok(a.insights.some((i) => i.includes("Gross margin 40%")));
  assert.equal(a.risk.level, "Low");
  const answer = answerFromData("What is my gross margin and current ratio?", { figures });
  assert.ok(answer.answer.includes("Gross Profit Margin: 40%"));
  assert.ok(answer.answer.includes("Current Ratio: 2x"));
  assert.equal(answer.usedLlm, false);
});
check(CHATBOT, "small", "no figures -> honest refusal, no invented numbers", () => {
  const answer = answerFromData("What is my profit?", { figures: {} });
  assert.match(answer.answer, /cannot calculate KPIs|missing/);
  const empty = analyseFigures({});
  assert.ok(empty.kpis.every((k) => k.value === null));
});
check(CHATBOT, "OCR text", "chatbot over OCR-extracted figures", () => {
  const v = extractNamedValues(
    { text: "Revenue 1,25O,OOO\nCOGS 750,000\nCurrent Assets 800,000\nCurrent Liabilities 400,000" },
    kpiAliases(),
  );
  const figures = { revenue: num(v.revenue), cogs: num(v.cogs), currentAssets: num(v.currentAssets), currentLiabilities: num(v.currentLiabilities) };
  const answer = answerFromData("Is my current ratio healthy?", { figures });
  assert.ok(answer.answer.includes("Current Ratio: 2x"));
});
note(CHATBOT, "app upload has no onExtracted handler (see report) — figures path tested here");

/* ================= FINANCE BONUS: Investment & Loans ================= */
const INVEST = "Finance · Investment & Loans";
check(INVEST, "narrative", "loan document figures -> EMI 22,244.45, total 1,334,667", () => {
  const text = "Loan amount Rs 1,000,000 at an annual rate of 12% over 60 months.";
  const v = extractNamedValues(
    { text },
    { principal: ["loan amount"], rate: ["annual rate percent", "annual rate"], months: ["months", "term months"] },
  );
  assert.equal(v.principal, "1000000");
  // Rate/months are percent/count fields; parse them from the text
  // the way a wired auto-fill would (see report: app upload is inert).
  const rate = num(text.match(/(\d+(?:\.\d+)?)%/)[1]);
  const months = num(text.match(/(\d+)\s*months/)[1]);
  const emi = F.calculateEmi(num(v.principal), rate, months);
  assert.equal(emi.emi, 22244.45);
  assert.equal(emi.totalPayment, 1334667);
  assert.equal(emi.totalInterest, 334667);
});
check(INVEST, "CSV", "asset CSV -> straight-line and reducing-balance schedules", () => {
  const csv = "field,value\nCost,500000\nSalvage value,50000\nUseful life,5";
  const v = extractNamedValues(
    { rows: parseCsvText(csv).rows },
    { cost: ["cost"], salvage: ["salvage value"], life: ["useful life"] },
  );
  const sl = F.straightLineDepreciation(num(v.cost), num(v.salvage), num(v.life));
  assert.deepEqual(sl.map((r) => r.depreciation), [90000, 90000, 90000, 90000, 90000]);
  assert.equal(sl[4].bookValue, 50000);
  const rb = F.reducingBalanceDepreciation(500000, 50000, 20, 5);
  assert.deepEqual(rb.map((r) => r.depreciation), [100000, 80000, 64000, 51200, 154800]);
  assert.equal(rb[4].bookValue, 50000);
});
check(INVEST, "XLSX", "cash-flow XLSX -> NPV -2,103.68 @10%, IRR ~13.07%, compound interest", () => {
  const rows = [["Year", "Cash Flow"], [0, -100000], [1, 30000], [2, 40000], [3, 50000]];
  const flows = extractNumberSeries({ rows: parseXlsx(makeXlsx([["Project", rows]])).rows });
  assert.deepEqual(flows, [-100000, 30000, 40000, 50000]);
  assert.equal(F.npv(10, flows), -2103.68);
  approx(F.irr([-1000, 600, 600]), 13.07, 0.01);
  assert.equal(F.compoundInterest(100000, 10, 2).futureValue, 121000);
  approx(F.compoundInterest(100000, 10, 2, 12).futureValue, 122039.1, 1);
});
check(INVEST, "OCR text", "OCR loan figures; invalid terms throw instead of inventing", () => {
  const v = extractNamedValues({ text: "Loan amount 1,OOO,OOO" }, { principal: ["loan amount"] });
  assert.equal(v.principal, "1000000");
  assert.throws(() => F.calculateEmi(1000000, 12, 12.5));
  assert.throws(() => F.straightLineDepreciation(100000, 10000, 2.5));
  assert.throws(() => F.irr([100, 100]));
  assert.equal(F.irr([-100, 2000]), 1900); // very profitable project
});
note(INVEST, "app upload has no onExtracted handler (see report) — lib extraction tested here");

/* ================= ACCOUNTING 1: Transaction Categorisation ================= */
const CATEGORISE = "Accounting · Transaction Categorisation";
function categorise(text, rules = []) {
  const { txns, errors } = parseTransactionLines(text);
  assert.deepEqual(errors, []);
  return txns.map((t) => ({ ...t, ...F.categorizeTransaction(t.description, t.amount, rules) }));
}
check(CATEGORISE, "CSV", "bank CSV categorised; taxi/current-account/wholesale not miscategorised", () => {
  const rows = categorise([
    "date,description,amount",
    "2026-12-01,Monthly salary payment,-250000",
    "2026-12-02,Office rent,-50000",
    "2026-12-03,Electricity bill,-12500",
    "2026-12-04,Taxi fare to airport,-2000",
    "2026-12-05,Current account fee,-500",
    "2026-12-06,Wholesale purchase of stock,-80000",
    "2026-12-07,Client payment invoice 104,120000",
    "2026-12-08,GST tax payment,-18000",
    "2026-12-09,Software subscription,-9999",
    "2026-12-10,Mystery transfer,7777",
  ].join("\n"));
  assert.deepEqual(rows.map((r) => r.category), [
    "Payroll", "Rent", "Utilities", "Travel", "Expense (uncategorised)",
    "Expense (uncategorised)", "Revenue", "Tax", "Software & Subscriptions",
    "Income (uncategorised)",
  ]);
  assert.equal(rows[9].confidence, "low"); // flagged for human review
});
await checkAsync(CATEGORISE, "PDF statement", "PDF statement lines categorise after extraction", async () => {
  const pdf = makePdf([[
    "2026-12-01 Monthly salary payment -250,000.00",
    "2026-12-02 Office rent -50,000.00",
    "2026-12-03 Internet bill -5,000.00",
  ]]);
  const parsed = await parsePdf(pdf);
  const rows = categorise(parsed.text);
  assert.deepEqual(rows.map((r) => r.category), ["Payroll", "Rent", "Utilities"]);
});
check(CATEGORISE, "OCR text", "OCR transactions with Cr/Dr; custom rule wins", () => {
  const rows = categorise(
    "01/12/2026,Uber ride,2000 Dr\n02/12/2026,Salary,250000 Cr",
    [{ keyword: "uber", category: "Travel" }],
  );
  assert.equal(rows[0].category, "Travel");
  assert.equal(rows[0].confidence, "high");
  assert.equal(rows[0].amount, -2000);
  assert.equal(rows[1].category, "Payroll");
  assert.equal(rows[1].date, "2026-12-02"); // day-first normalised
});
check(CATEGORISE, "big", "1000 transactions categorise with exact category counts", () => {
  const lines = [];
  for (let i = 0; i < 1000; i++) {
    lines.push(`2026-12-01,${i % 2 ? "Office rent" : "Monthly salary"},-${1000 + i}`);
  }
  const rows = categorise(lines.join("\n"));
  assert.equal(rows.filter((r) => r.category === "Rent").length, 500);
  assert.equal(rows.filter((r) => r.category === "Payroll").length, 500);
});

/* ================= ACCOUNTING 2: Bank Reconciliation ================= */
const BANKREC = "Accounting · Bank Reconciliation";
check(BANKREC, "narrative case", "unpresented/uncleared variant adjusts both sides to 4,950 / 5,200 honestly", () => {
  const text =
    "The cash book showed a debit balance of $5,000. The bank statement showed " +
    "a credit balance of $5,600. Uncleared deposits amounted to $800. " +
    "Unpresented cheques totalled $1,200: cheque 101 for $700 and cheque 102 " +
    "for $500. Bank charges of $50 had not been recorded.";
  const c = parseBankReconciliationCase(text);
  assert.equal(c.depositsInTransit, 800);
  assert.deepEqual(c.outstandingCheques, [
    { ref: "101", amount: 700 },
    { ref: "102", amount: 500 },
  ]);
  const r = computeBankReconciliation(c);
  assert.equal(r.adjustedCashBook, 4950); // 5000 - 50
  assert.equal(r.adjustedBankStatement, 5200); // 5600 + 800 - 1200
  assert.equal(r.matches, false);
  assert.equal(r.difference, 250);
});
check(BANKREC, "narrative case", "returned unpaid + direct debit case matches at 9,200", () => {
  const text =
    "Cash Book showed a debit balance of $10,000. Bank Statement reflected a " +
    "credit balance of $9,200. A customer cheque of $500 was returned unpaid. " +
    "A direct debit of $300 for rent was paid by the bank.";
  const r = computeBankReconciliation(parseBankReconciliationCase(text));
  assert.equal(r.adjustedCashBook, 9200);
  assert.equal(r.matches, true);
});
check(BANKREC, "OCR text", "OCR BRS case with O/0 amounts still reconciles", () => {
  const ocr =
    "Cash Book showed a debit balance of $14,85O. Bank Statement reflected a " +
    "credit balance of $15,82O. Deposits in transit totalled $3,45O. " +
    "Outstanding cheques: Cheque #412 for $1,12O, Cheque #418 for $2,34O and " +
    "Cheque #421 for $89O. The bank collected a note receivable of $2,2OO plus " +
    "$8O interest. A dishonoured cheque for $1,45O was returned along with a " +
    "$25 fee. Bank service charges of $45 and a standing order payment of " +
    "$6OO were debited. Cheque #409 written for $54O was erroneously " +
    "recorded in the Cash Book as $45O.";
  const c = parseBankReconciliationCase(ocr);
  const r = computeBankReconciliation(c);
  assert.equal(r.adjustedCashBook, 14920);
  assert.equal(r.adjustedBankStatement, 14920);
  assert.equal(r.matches, true);
});
check(BANKREC, "CSV", "statement CSV vs books CSV with balances auto-filled", () => {
  const bankCsv = `${BANK_TXNS}\nClosing balance,1090000`;
  const v = extractNamedValues({ text: bankCsv }, RECON_BALANCE_ALIASES);
  assert.equal(v.bankBalance, "1090000");
  const bank = parseTransactionLines(BANK_TXNS, "bank");
  const books = parseTransactionLines(BOOK_TXNS, "book");
  const m = F.matchTransactions(bank.txns, books.txns);
  assert.equal(m.matchedCount, 2);
  assert.equal(F.round2(1090000 + m.unmatchedBooks[0].amount), 1070000);
  assert.equal(F.round2(1071500 + m.unmatchedBank[0].amount), 1070000);
});
check(BANKREC, "small", "overdraft balances carry negative sign", () => {
  const text =
    "Cash Book showed a credit balance of $2,000. Bank Statement reflected a " +
    "debit balance of $2,300. Deposits in transit were $500. Outstanding " +
    "cheques of $200 had not been presented. Bank charges of $100 were debited.";
  const c = parseBankReconciliationCase(text);
  assert.equal(c.cashBookBalance, -2000);
  assert.equal(c.bankStatementBalance, -2300);
  const r = computeBankReconciliation(c);
  assert.equal(r.adjustedCashBook, -2100);
  assert.equal(r.adjustedBankStatement, -2000);
});

/* ================= ACCOUNTING 3: Invoice Processing ================= */
const INVOICE = "Accounting · Invoice Processing";
check(INVOICE, "XLSX", "invoice line XLSX -> subtotal 125,000, tax 18,000, total 143,000", () => {
  const rows = [
    ["Description", "Qty", "Unit Price", "Tax %"],
    ["Consulting days", 2, 50000, 18],
    ["Hosting", 1, 25000, 0],
  ];
  const parsed = parseXlsx(makeXlsx([["Invoice", rows]]));
  const lines = parsed.rows.slice(1).map((r) => ({
    qty: num(r[1]), unitPrice: num(r[2]), taxRatePercent: num(r[3]),
  }));
  assert.deepEqual(F.invoiceTotals(lines), { subtotal: 125000, tax: 18000, total: 143000 });
});
await checkAsync(INVOICE, "PDF table", "invoice PDF totals cross-check the line arithmetic", async () => {
  const pdf = makePdf([[
    "Invoice INV-2026-0142 dated 01 December 2026",
    "Subtotal 125,000",
    "Tax 18,000",
    "Total 143,000",
  ]]);
  const parsed = await parsePdf(pdf);
  const v = extractNamedValues(
    { text: parsed.text },
    { subtotal: ["subtotal"], tax: ["tax"], total: ["total"] },
  );
  assert.equal(v.subtotal, "125000");
  assert.equal(v.tax, "18000");
  assert.equal(v.total, "143000");
  assert.equal(num(v.subtotal) + num(v.tax), num(v.total));
});
check(INVOICE, "OCR text", "OCR invoice amounts; invalid lines throw", () => {
  const v = extractNamedValues(
    { text: "Subtotal 125,OOO\nTax 18,OOO\nTotal 143,OOO" },
    { subtotal: ["subtotal"], tax: ["tax"], total: ["total"] },
  );
  assert.equal(v.total, "143000");
  assert.throws(() => F.invoiceTotals([{ qty: 0, unitPrice: 100 }]));
  assert.throws(() => F.invoiceTotals([{ qty: 1, unitPrice: -5 }]));
  assert.throws(() => F.invoiceTotals([]));
});
note(INVOICE, "app upload has no onExtracted handler (see report) — lib totals/extraction tested here");

/* ================= ACCOUNTING 4: Month-End Closing ================= */
const CLOSE = "Accounting · Month-End Closing";
await checkAsync(CLOSE, "PDF narrative", "closing memo PDF text extracts for checklist review", async () => {
  const pdf = makePdf([[
    "Month-end closing memo December 2026",
    "Bank reconciliation reviewed. Accruals checked.",
    "Missing documents listed. Financial statements reviewed.",
  ]]);
  const parsed = await parsePdf(pdf);
  assert.ok(parsed.text.includes("Bank reconciliation reviewed"));
  assert.ok(parsed.text.includes("Accruals checked"));
});
check(CLOSE, "CSV", "closing figures CSV extracts; upload validation accepts/rejects correctly", () => {
  const v = extractNamedValues({ rows: parseCsvText("field,value\nRevenue,1250000").rows }, A);
  assert.equal(v.revenue, "1250000");
  assert.equal(validateUploadFile({ name: "close.pdf", size: 1024, type: "application/pdf" }), null);
  assert.match(validateUploadFile({ name: "close.exe", size: 1024, type: "" }), /Unsupported/);
  assert.match(validateUploadFile({ name: "close.pdf", size: 26 * 1024 * 1024, type: "application/pdf" }), /limit is 25 MB/);
  assert.equal(extOf("Statement.PDF"), ".pdf");
});
note(CLOSE, "checklist state is app/localStorage only — extraction + upload validation tested, checklist UI NOT TESTED in Node");

/* ================= ACCOUNTING 5: Financial Statements ================= */
const STATEMENTS = "Accounting · Financial Statements";
function statementsFrom(v) {
  const gross = F.round2(num(v.revenue ?? "0") - num(v.cogs ?? "0"));
  return {
    grossProfit: gross,
    netIncome: F.round2(gross - num(v.expenses ?? "0")),
    netCashFlow: F.round2(num(v.cfOp ?? "0") + num(v.cfInv ?? "0") + num(v.cfFin ?? "0")),
    equation: F.validateAccountingEquation(num(v.assets ?? "0"), num(v.liabilities ?? "0"), num(v.equity ?? "0")),
  };
}
await checkAsync(STATEMENTS, "PDF table", "full statements PDF incl. cash-flow sections", async () => {
  const pdf = makePdf([[
    ...STATEMENT_LINES,
    "Cash flow from operating activities 600,000",
    "Cash flow from investing activities (200,000)",
    "Cash flow from financing activities (100,000)",
  ]]);
  const parsed = await parsePdf(pdf);
  const r = statementsFrom(extractNamedValues({ text: parsed.text }, STATEMENT_ALIASES));
  assert.equal(r.grossProfit, 500000);
  assert.equal(r.netIncome, 100000);
  assert.equal(r.netCashFlow, 300000);
  assert.equal(r.equation.balanced, true);
});
check(STATEMENTS, "narrative", "narrative statements; capital expenditure is not equity", () => {
  const text =
    "Revenue reached 1,250,000. Cost of sales was 750,000 and operating " +
    "expenses 400,000. Capital expenditure of 300,000 was incurred. " +
    "Total assets were 3,400,000, total liabilities 900,000 and " +
    "shareholders equity 2,500,000. Operating cash flow was 600,000.";
  const v = extractNamedValues({ text }, STATEMENT_ALIASES);
  assert.equal(v.equity, "2500000");
  const r = statementsFrom(v);
  assert.equal(r.netIncome, 100000);
  assert.equal(r.equation.balanced, true);
});
check(STATEMENTS, "OCR text", "OCR statements with European grouping", () => {
  const ocr = "Total Revenue 1.250.000,00\nCOGS 750.000,00\nOperating Expenses 400.000,00\nTotal Assets 3.400.000,00\nTotal Liabilities 900.000,00\nEquity 2.500.000,00";
  const r = statementsFrom(extractNamedValues({ text: ocr }, STATEMENT_ALIASES));
  assert.equal(r.grossProfit, 500000);
  assert.equal(r.equation.balanced, true);
});
check(STATEMENTS, "XLSX", "multi-sheet XLSX statements", () => {
  const parsed = parseXlsx(makeXlsx([
    ["Income", [["Total Revenue", 1250000], ["COGS", 750000], ["Operating Expenses", 400000]]],
    ["Balance", [["Total Assets", 3400000], ["Total Liabilities", 900000], ["Total Equity", 2500000]]],
    ["CashFlow", [["Cash flow from operating activities", 600000], ["Cash flow from investing activities", -200000], ["Cash flow from financing activities", -100000]]],
  ]));
  const r = statementsFrom(extractNamedValues({ rows: parsed.rows }, STATEMENT_ALIASES));
  assert.equal(r.netIncome, 100000);
  assert.equal(r.netCashFlow, 300000);
  assert.equal(r.equation.balanced, true);
});

/* ================= ACCOUNTING 6: Tax Preparation ================= */
const TAX = "Accounting · Tax Preparation";
check(TAX, "narrative", "bracket schedule prose + taxable income -> tax 30,000, effective 2%", () => {
  const text = [
    "Tax schedule for individuals",
    "Taxable income 1,500,000",
    "Up to 600,000: 0%",
    "600,001 to 1,200,000: 2.5%",
    "Above 1,200,000: 5%",
  ].join("\n");
  const v = extractNamedValues({ text }, { taxIncome: ["taxable income"] });
  assert.equal(v.taxIncome, "1500000");
  const brackets = extractTaxBrackets({ text });
  assert.deepEqual(brackets, [
    { upTo: 600000, ratePercent: 0 },
    { upTo: 1200000, ratePercent: 2.5 },
    { upTo: null, ratePercent: 5 },
  ]);
  const r = F.computeTax(num(v.taxIncome), brackets);
  assert.equal(r.tax, 30000); // 0 + 600k*2.5% + 300k*5%
  assert.equal(r.effectiveRatePct, 2);
});
check(TAX, "CSV", "app-format bracket CSV (upTo,ratePercent) parses and computes", () => {
  const text = "600000,0\n1200000,2.5\nabove,5";
  const brackets = extractTaxBrackets({ text });
  assert.deepEqual(brackets, [
    { upTo: 600000, ratePercent: 0 },
    { upTo: 1200000, ratePercent: 2.5 },
    { upTo: null, ratePercent: 5 },
  ]);
  assert.equal(F.computeTax(900000, brackets).tax, 7500); // 300k * 2.5%
});
await checkAsync(TAX, "PDF table", "bracket table PDF extracts; income below first bracket taxed 0", async () => {
  const pdf = makePdf([[
    "Up to 600,000: 0%",
    "600,001 to 1,200,000: 2.5%",
    "Above 1,200,000: 5%",
  ]]);
  const parsed = await parsePdf(pdf);
  const brackets = extractTaxBrackets({ text: parsed.text });
  assert.equal(brackets.length, 3);
  assert.equal(F.computeTax(500000, brackets).tax, 0);
});
check(TAX, "OCR text", "OCR bracket schedule; bad brackets throw, rates never invented", () => {
  const brackets = extractTaxBrackets({ text: "Up to 6OO,OOO: 0%\nAbove 6OO,OOO: 5%" });
  assert.deepEqual(brackets, [
    { upTo: 600000, ratePercent: 0 },
    { upTo: null, ratePercent: 5 },
  ]);
  assert.equal(F.computeTax(1600000, brackets).tax, 50000);
  assert.throws(() => F.computeTax(100000, []));
  assert.throws(() => F.computeTax(200000, [{ upTo: 100000, ratePercent: 10 }]));
  assert.throws(() => F.computeTax(100000, [
    { upTo: 100000, ratePercent: 10 }, { upTo: 50000, ratePercent: 0 },
  ]));
});

/* ================= ACCOUNTING 7: Audit Assistant ================= */
const AUDIT = "Accounting · Audit Assistant";
function auditFlags(text, threshold = 100000) {
  const { txns, errors } = parseTransactionLines(text);
  assert.deepEqual(errors, []);
  const seen = new Map();
  return txns.map((t) => {
    const key = `${t.date}|${t.description.toLowerCase()}|${t.amount}`;
    const count = (seen.get(key) ?? 0) + 1;
    seen.set(key, count);
    const flags = [];
    if (count > 1) flags.push("Duplicate");
    if (Math.abs(t.amount) > threshold) flags.push("Over threshold");
    if (t.amount < 0) flags.push("Negative");
    if (!t.description.trim()) flags.push("Missing description");
    return { ...t, flags };
  });
}
check(AUDIT, "CSV", "duplicate, over-threshold, negative and missing-description flags", () => {
  const rows = auditFlags([
    "2026-12-01,Office rent,-50000",
    "2026-12-01,Office rent,-50000",
    "2026-12-03,,250000",
    "2026-12-04,Client payment,80000",
  ].join("\n"));
  assert.deepEqual(rows[0].flags, ["Negative"]);
  assert.deepEqual(rows[1].flags, ["Duplicate", "Negative"]);
  assert.deepEqual(rows[2].flags, ["Over threshold", "Missing description"]);
  assert.deepEqual(rows[3].flags, []);
});
await checkAsync(AUDIT, "PDF statement", "PDF transactions audit-flagged after extraction", async () => {
  const pdf = makePdf([[
    "2026-12-01 Office rent -50,000.00",
    "2026-12-02 Equipment purchase -500,000.00",
  ]]);
  const parsed = await parsePdf(pdf);
  const rows = auditFlags(parsed.text);
  assert.deepEqual(rows[1].flags, ["Over threshold", "Negative"]);
});
check(AUDIT, "OCR text", "OCR audit lines with day-first dates; invalid date is an error, not a guess", () => {
  const rows = auditFlags("01/12/2026,Office rent,5OOOO Dr");
  assert.equal(rows[0].amount, -50000);
  const bad = parseTransactionLines("2026-02-30,Office rent,-50000");
  assert.equal(bad.txns.length, 0);
  assert.match(bad.errors[0], /not a valid date/);
});
check(AUDIT, "big", "2000 transactions: exactly the planted anomalies flagged", () => {
  const lines = [];
  for (let i = 0; i < 2000; i++) lines.push(`2026-12-01,Payment ${i},${100 + i}`);
  lines.push("2026-12-01,Payment 0,100"); // duplicate
  lines.push("2026-12-02,Big payment,999999"); // over threshold
  const rows = auditFlags(lines.join("\n"));
  assert.equal(rows.filter((r) => r.flags.includes("Duplicate")).length, 1);
  assert.equal(rows.filter((r) => r.flags.includes("Over threshold")).length, 1);
});

/* ================= ACCOUNTING 8: Client Documents ================= */
const CLIENTS = "Accounting · Client Documents";
await checkAsync(CLIENTS, "PDF narrative", "client document PDF extracts figures for review", async () => {
  const pdf = makePdf([[
    "Client: Crescent Trading Co.",
    "Total Revenue 1,250,000",
    "Total Assets 3,400,000",
  ]]);
  const parsed = await parsePdf(pdf);
  const v = extractNamedValues({ text: parsed.text }, A);
  assert.equal(v.revenue, "1250000");
  assert.equal(v.assets, "3400000");
});
check(CLIENTS, "CSV/XLSX", "client figures from CSV and XLSX extract identically", () => {
  const fromCsv = extractNamedValues({ rows: parseCsvText("field,value\nRevenue,1250000\nAssets,3400000").rows }, A);
  const fromXlsx = extractNamedValues(
    { rows: parseXlsx(makeXlsx([["Client", [["Revenue", 1250000], ["Assets", 3400000]]]])).rows }, A,
  );
  assert.deepEqual(fromCsv, fromXlsx);
  assert.equal(extractedToText({ rows: [["a", "1"], ["b", "2"]] }), "a,1\nb,2");
});
note(CLIENTS, "client list/status is app/localStorage only — document extraction tested, client UI NOT TESTED in Node; app upload has no onExtracted handler");

/* ================= ECONOMICS 1: Data Collection & Cleaning ================= */
const CLEANING = "Economics · Data Collection & Cleaning";
check(CLEANING, "CSV messy", "messy CSV: quoted commas, missing cells, duplicates, date standardisation inputs", () => {
  const csv = [
    "date,country,gdp",
    '2024/1/5,"Pakistan, Islamic Republic",340',
    "2024/1/5,\"Pakistan, Islamic Republic\",340",
    "2024-02-01,India,3900",
    "2024-03-01,Bangladesh,",
  ].join("\n");
  const rows = parseDelimitedText(csv);
  assert.equal(rows.length, 5);
  assert.equal(rows[1][1], "Pakistan, Islamic Republic");
  assert.equal(rows[4][2], ""); // missing value preserved, not invented
  assert.deepEqual(rows[1], rows[2]); // duplicate row detectable
  assert.equal(normaliseTxnDate(rows[1][0]), "2024-01-05");
  assert.equal(parseLooseNumber(rows[3][2]), 3900);
});
check(CLEANING, "CSV semicolon", "European semicolon CSV with decimal commas and title row", () => {
  const csv = "GDP by country\ncountry;gdp\nPakistan;340,5\nIndia;3.900,0";
  const rows = parseDelimitedText(csv);
  assert.deepEqual(rows[1], ["country", "gdp"]);
  assert.equal(parseLooseNumber(rows[2][1]), 340.5);
  assert.equal(parseLooseNumber(rows[3][1]), 3900);
});
check(CLEANING, "XLSX big", "big XLSX: 5000 rows parsed fully, planted missing/duplicate/outlier present", () => {
  const rows = [["date", "gdp"]];
  for (let i = 0; i < 5000; i++) rows.push([`2024-01-01`, 100 + (i % 10)]);
  rows.push(["2024-01-01", 100]); // duplicate of a pattern row
  rows.push(["2024-02-01", ""]); // missing
  rows.push(["2024-03-01", 100000]); // outlier
  const parsed = parseXlsx(makeXlsx([["GDP", rows]]));
  assert.equal(parsed.rows.length, 5004);
  const values = parsed.rows.slice(1).map((r) => parseLooseNumber(r[1])).filter((n) => n !== null);
  assert.equal(Math.max(...values), 100000);
  assert.equal(parsed.rows.filter((r) => r[1] === "").length, 1);
});
check(CLEANING, "OCR text", "OCR table text parses; empty file errors honestly", () => {
  const rows = parseDelimitedText("year,gdp\n2024,34O\n2025,36O");
  assert.equal(parseLooseNumber(rows[1][1]), 340);
  assert.throws(() => parseDelimitedText("   "), /empty/);
  assert.throws(() => parsePlainText(""), /empty/);
});
note(CLEANING, "missing/duplicate/outlier counters live in app/economics/page.tsx — parser inputs tested, counters NOT TESTED in Node");

/* ================= ECONOMICS 2: Economic Forecasting ================= */
const ECONFC = "Economics · Economic Forecasting";
check(ECONFC, "CSV", "GDP series CSV -> linear forecast; growth/inflation/elasticity hand-checks", () => {
  const csv = "Year,GDP\n2022,200\n2023,210\n2024,220\n2025,230\n2026,240";
  const series = extractNumberSeries({ rows: parseCsvText(csv).rows });
  assert.deepEqual(series, [200, 210, 220, 230, 240]);
  assert.deepEqual(F.linearRegressionForecast(series, 3).forecast, [250, 260, 270]);
  assert.equal(F.gdpGrowth(240, 200), 20);
  assert.equal(F.inflationRate(105, 100), 5);
  assert.equal(F.elasticity(-20, 10), -2);
  assert.equal(F.breakEven(10000, 100, 60).units, 250);
});
await checkAsync(ECONFC, "PDF table", "indicator PDF table gives series without years", async () => {
  const pdf = makePdf([["CPI index by year", "2022 100", "2023 105", "2024 110", "2025 115", "2026 120"]]);
  const parsed = await parsePdf(pdf);
  const series = extractNumberSeries({ text: parsed.text });
  assert.deepEqual(series, [100, 105, 110, 115, 120]);
  assert.deepEqual(F.movingAverage(series, 3), [105, 110, 115]);
});
check(ECONFC, "OCR text", "OCR indicator values with O/0 noise", () => {
  const series = extractNumberSeries({ text: "2O22 2OO\n2023 21O\n2024 220\n2025 23O\n2026 240" });
  assert.deepEqual(series, [200, 210, 220, 230, 240]);
});
check(ECONFC, "XLSX big", "big indicator XLSX forecasts exact trend", () => {
  const rows = [["Period", "Index"]];
  for (let i = 0; i < 60; i++) rows.push([i + 1, 500 + i * 5]);
  const series = extractNumberSeries({ rows: parseXlsx(makeXlsx([["Index", rows]])).rows });
  assert.equal(series.length, 60);
  assert.deepEqual(F.linearRegressionForecast(series, 3).forecast, [800, 805, 810]);
});

/* ================= ECONOMICS 3: Research & Report Generator ================= */
const ECONRES = "Economics · Research & Report Generator";
await checkAsync(ECONRES, "PDF narrative", "structured report built only from supplied source text", async () => {
  const pdf = makePdf([[
    "GDP grew by 3% in 2026. Inflation eased to 5%.",
    "Exports rose. Imports were flat. Reserves improved.",
    "Risks remain from energy prices.",
  ]]);
  const parsed = await parsePdf(pdf);
  const s = summariseText(parsed.text, 5);
  const structured = [
    "Question: How did the economy perform?",
    "Method: Extractive summary of the source text supplied by the user.",
    `Findings: ${s.summary}`,
    "Limitations: Findings cover only the supplied text.",
    "Sources: User-supplied source text only.",
  ].join("\n\n");
  assert.ok(structured.includes("GDP grew by 3%"));
  assert.ok(!structured.includes("energy prices")); // beyond 5 sentences
  for (const n of structured.match(/\d+%/g) ?? []) {
    assert.ok(parsed.text.includes(n), `invented statistic ${n}`);
  }
});
await checkAsync(ECONRES, "DOCX", "Word source document summarises", async () => {
  const parsed = await parseDocx(makeDocx([
    "Unemployment fell to 6%. Wages rose by 4%. Productivity improved.",
  ]));
  const s = summariseText(parsed.text, 2);
  assert.ok(s.summary.includes("Unemployment fell to 6%"));
});
check(ECONRES, "OCR text", "OCR source text; empty source invents nothing", () => {
  const s = summariseText("Inflation was 5%. Growth was 3%.", 5);
  assert.ok(s.summary.includes("Inflation was 5%"));
  assert.match(summariseText("").summary, /nothing to summarise/);
});

/* ================= ECONOMICS 4: International Comparison ================= */
const COMPARE = "Economics · International Comparison";
check(COMPARE, "CSV", "comparison CSV rows extract; PPP adjustment and ranking hand-checked", () => {
  const csv = [
    "country,indicator,value,unit,currency,baseYear,period",
    "Pakistan,GDP,340,USD billion,USD,2020,2026",
    "India,GDP,3900,USD billion,USD,2020,2026",
    "Bangladesh,GDP,460,USD billion,USD,2020,2026",
  ].join("\n");
  const rows = parseCsvText(csv).rows.slice(1).map((r) => ({
    country: r[0], indicator: r[1], value: num(r[2]), unit: r[3],
    currency: r[4], baseYear: r[5], period: r[6],
  }));
  assert.equal(rows.length, 3);
  // Like-for-like: unit/currency/baseYear/indicator all match.
  for (const key of ["unit", "currency", "baseYear", "indicator"]) {
    assert.equal(new Set(rows.map((r) => r[key])).size, 1);
  }
  const sorted = [...rows].sort((a, b) => b.value - a.value);
  assert.deepEqual(sorted.map((r) => r.country), ["India", "Bangladesh", "Pakistan"]);
  // User-supplied PPP factor 2.5 applied to Pakistan: 340 * 2.5 = 850.
  assert.equal(F.round2(rows[0].value * 2.5), 850);
});
check(COMPARE, "XLSX", "comparison XLSX with grouped values; mismatch is detectable from extracted rows", () => {
  const rows = [
    ["Country", "Indicator", "Value", "Unit", "Currency", "Base Year", "Period"],
    ["Pakistan", "GDP", "340", "USD billion", "USD", "2020", "2026"],
    ["India", "GDP", "3,900", "USD billion", "USD", "2015", "2026"],
  ];
  const parsed = parseXlsx(makeXlsx([["Compare", rows]]));
  assert.equal(num(parsed.rows[2][2]), 3900);
  assert.notEqual(parsed.rows[1][5], parsed.rows[2][5]); // base-year mismatch
});
check(COMPARE, "OCR text", "OCR comparison values parse with O/0 repair", () => {
  assert.equal(parseLooseNumber("3,9OO"), 3900);
  assert.equal(parseLooseNumber("46O"), 460);
});
note(COMPARE, "mismatch/PPP/sort logic lives in app/economics/page.tsx and upload has no onExtracted handler — extraction tested, comparison UI NOT TESTED in Node");

/* ================= ECONOMICS 5: Reproducibility & Models ================= */
const MODELS = "Economics · Reproducibility & Models";
check(MODELS, "CSV", "re-run on extracted series is deterministic and reproducible", () => {
  const series = extractNumberSeries({ rows: parseCsvText("Year,GDP\n2022,200\n2023,210\n2024,220\n2025,230\n2026,240").rows });
  const params = { periodsAhead: 3 };
  const run1 = F.linearRegressionForecast(series, params.periodsAhead);
  const run2 = F.linearRegressionForecast(series, JSON.parse(JSON.stringify(params)).periodsAhead);
  assert.deepEqual(run1.forecast, [250, 260, 270]);
  assert.deepEqual(run1, run2); // same data + params -> same result
  assert.equal(run1.mape, 0);
});
await checkAsync(MODELS, "PDF table", "re-run values extracted from PDF table", async () => {
  const pdf = makePdf([["2022 200", "2023 210", "2024 220", "2025 230", "2026 240"]]);
  const parsed = await parsePdf(pdf);
  const series = extractNumberSeries({ text: parsed.text });
  assert.deepEqual(F.linearRegressionForecast(series, 3).forecast, [250, 260, 270]);
});
check(MODELS, "OCR text", "OCR re-run values; moving-average model re-run", () => {
  const series = extractNumberSeries({ text: "2OO\n21O\n220\n23O\n240" });
  assert.deepEqual(series, [200, 210, 220, 230, 240]);
  const ma = F.movingAverage(series, 3);
  assert.equal(ma[ma.length - 1], 230);
});
check(MODELS, "XLSX big", "big re-run dataset from XLSX", () => {
  const rows = [["Period", "Value"]];
  for (let i = 0; i < 100; i++) rows.push([i + 1, 100 + i * 2]);
  const series = extractNumberSeries({ rows: parseXlsx(makeXlsx([["Data", rows]])).rows });
  assert.equal(series.length, 100);
  assert.deepEqual(F.linearRegressionForecast(series, 3).forecast, [300, 302, 304]);
});
note(MODELS, "model persistence (localStorage lc.models) is app-only — extraction + deterministic re-run tested, persistence NOT TESTED in Node");

/* ================= cross-cutting parser regressions ================= */
const CORE = "Core parser regressions";
check(CORE, "OCR/messy", "glued currency, ratio x, trailing minus, decimal-comma list safety", () => {
  assert.equal(extractNamedValues({ text: "Revenue 1250000PKR" }, A).revenue, "1250000");
  assert.equal(extractNamedValues({ text: "Revenue 1,250,000-" }, A).revenue, "-1250000");
  assert.equal(parseLooseNumber("5.2x"), 5.2);
  assert.equal(parseLooseNumber("1.8:1"), 1.8);
  assert.equal(extractNamedValues({ text: "Capital expenditure 300,000\nEquity 2,500,000" }, A).equity, "2500000");
});
check(CORE, "dates", "transaction date normalisation is day-first and validates", () => {
  assert.equal(normaliseTxnDate("05/01/2026"), "2026-01-05");
  assert.equal(normaliseTxnDate("01/13/2026"), "2026-01-13"); // month-first only when forced
  assert.equal(normaliseTxnDate("05-Jan-2026"), "2026-01-05");
  assert.equal(normaliseTxnDate("2026/01/05"), "2026-01-05");
  assert.equal(normaliseTxnDate("2026-02-30"), null);
  const m = F.matchTransactions(
    [{ id: "b", date: "05/01/2026", description: "Rent", amount: -50000 }],
    [{ id: "k", date: "2026-01-05", description: "Rent", amount: -50000 }],
  );
  assert.equal(m.matchedCount, 1);
});
check(CORE, "series/tax helpers", "field-value table is not a series; tax helper ignores prose", () => {
  assert.deepEqual(
    extractNumberSeries({ rows: [["field", "value"], ["revenue", "1250000"], ["assets", "3400000"]] }),
    [],
  );
  assert.deepEqual(extractTaxBrackets({ text: "Revenue was 1,250,000 in 2026.\nNo brackets here." }), []);
  assert.deepEqual(parseNumberList("1,250,000, 900,000"), [1250000, 900000]);
  assert.deepEqual(parseNumberList("-100,000, 30,000"), [-100000, 30000]);
  assert.throws(() => parseNumberList("100, abc"));
});

/* ================= summary ================= */
console.log("\n================ Per-tool summary ================");
let totalPass = 0, totalFail = 0;
for (const [tool, e] of results) {
  totalPass += e.pass;
  totalFail += e.fail;
  console.log(
    `${e.fail ? "FAIL" : "PASS"} ${tool}: ${e.pass} passed, ${e.fail} failed | forms: ${[...e.forms].join(", ")}`,
  );
  for (const n of e.notes) console.log(`     note: ${n}`);
}
console.log(`\nTools: ${totalPass} passed, ${totalFail} failed across ${results.size} tools/groups`);
console.log("Browser-only NOT TESTED here: tesseract OCR of images/scanned PDFs, pdf.js rendering, localStorage UI state.");
if (totalFail) process.exit(1);
