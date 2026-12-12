"use client";

import { useEffect, useState } from "react";
import {
  Card,
  Field,
  Num,
  Result,
  ErrorBox,
  Note,
  btnCls,
  btnGhostCls,
  inputCls,
  fmt,
} from "../../components/ui";
import {
  calculateEmi,
  compoundInterest,
  npv,
  irr,
  calculateKpis,
  type KpiInput,
  linearRegressionForecast,
  movingAverage,
  exponentialSmoothing,
  matchTransactions,
  type Txn,
  cashFlowSummary,
  scenarioAnalysis,
  riskScore,
  validateAccountingEquation,
  round2,
} from "../../lib/formulas";
import { saveCalculation, getCalculations, logActivity } from "../../lib/store";
import { analyseFigures, summariseText } from "../../lib/ai-engine";
import EmiCalculator from "../../components/EmiCalculator";
import DocumentUpload from "../../components/DocumentUpload";
import ExportBar from "../../components/ExportBar";
import AiInsights from "../../components/AiInsights";
import { flattenToRows } from "../../lib/export";
import { extractedToText } from "../../lib/extract-document";
import { extractNamedValues, extractNamedValuesDetailed, extractNumberSeries, parseLooseNumber, parseNumberList as parseNumberListLib, FINANCIAL_ALIASES } from "../../lib/extract-values";
import { parseTransactionLines } from "../../lib/transactions";
import BankReconCaseSection, { type BankReconCaseInput } from "../../components/BankReconCase";
import { parseBankReconciliationCase, isBankReconCase } from "../../lib/bank-reconciliation";

/** Numeric values from an extraction, in document order. Label cells
 * and other text are skipped, so a labelled table still fills a
 * history field with its figures. */
function numbersFromExtraction(r: { text?: string; rows?: string[][] }): string | null {
  const vals = extractNumberSeries(r);
  return vals.length ? vals.join(", ") : null;
}
import DepreciationCalculator from "../../components/DepreciationCalculator";

/* ---------- shared helpers ---------- */

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : "Something went wrong.";
}

function parseNumberList(text: string, label: string): number[] {
  try {
    return parseNumberListLib(text);
  } catch {
    throw new Error(`Enter valid ${label} values, separated by commas (grouped numbers like 1,250,000 are fine).`);
  }
}

/** Blank string -> undefined; non-numeric -> throws. */
function optNum(s: string, label: string): number | undefined {
  if (s.trim() === "") return undefined;
  const n = parseLooseNumber(s);
  if (n === null) throw new Error(`${label} must be a number.`);
  return n;
}

function reqNum(s: string, label: string): number {
  const n = optNum(s, label);
  if (n === undefined) throw new Error(`${label} is required.`);
  return n;
}

function numOrZero(s: string, label: string): number {
  return optNum(s, label) ?? 0;
}

function parseTxns(text: string, prefix: string): Txn[] {
  const { txns, errors } = parseTransactionLines(text, prefix);
  if (errors.length) throw new Error(errors.join(" "));
  if (!txns.length) throw new Error("Enter at least one transaction, one per line.");
  return txns;
}

function SaveButton({
  tool,
  title,
  inputs,
  result,
  disabled,
  onSaved,
}: {
  tool: string;
  title: string;
  inputs: Record<string, unknown>;
  result: Record<string, unknown> | string;
  disabled?: boolean;
  onSaved?: () => void;
}) {
  const [saved, setSaved] = useState(false);
  return (
    <>
    <div className="mt-4 flex flex-wrap items-center gap-3">
      <button
        type="button"
        className={btnGhostCls}
        disabled={disabled}
        onClick={() => {
          saveCalculation({ tool, workspace: "Finance", title, inputs, result });
          setSaved(true);
          onSaved?.();
        }}
      >
        Save result
      </button>
      {saved && <span className="text-sm text-green-700">Saved — see Reports &amp; Saved History.</span>}
      <ExportBar title={title} rows={[...flattenToRows(inputs, "Input"), ...flattenToRows(result, "Result")]} />
    </div>
    <AiInsights tool={tool} workspace="Finance" inputs={inputs} result={result} />
  </>
  );
}

const KPI_FIELDS: { key: keyof KpiInput; label: string }[] = [
  { key: "revenue", label: "Revenue" },
  { key: "cogs", label: "COGS" },
  { key: "operatingExpenses", label: "Operating expenses" },
  { key: "netIncome", label: "Net income" },
  { key: "totalAssets", label: "Total assets" },
  { key: "totalEquity", label: "Total equity" },
  { key: "totalLiabilities", label: "Total liabilities" },
  { key: "currentAssets", label: "Current assets" },
  { key: "currentLiabilities", label: "Current liabilities" },
  { key: "inventory", label: "Inventory" },
  { key: "cash", label: "Cash" },
  { key: "totalDebt", label: "Total debt" },
  { key: "interestExpense", label: "Interest expense" },
  { key: "ebit", label: "EBIT" },
  { key: "receivables", label: "Receivables" },
  { key: "creditSales", label: "Credit sales" },
  { key: "priorRevenue", label: "Prior-period revenue" },
  { key: "priorNetIncome", label: "Prior-period net income" },
];

function kpiInputFromStrings(values: Record<keyof KpiInput, string>): KpiInput {
  const out: KpiInput = {};
  (Object.keys(values) as (keyof KpiInput)[]).forEach((k) => {
    const v = optNum(values[k], k);
    if (v !== undefined) out[k] = v;
  });
  return out;
}

/* ---------- 1. Financial Data Extractor ---------- */

type ExtractedField = { field: string; value: number; source: string };

function normaliseField(raw: string): string {
  const k = raw.toLowerCase().trim();
  if (k.includes("revenue")) return "revenue";
  if (k.includes("expense")) return "expenses";
  if (k.includes("asset")) return "assets";
  if (k.includes("liabilit")) return "liabilities";
  if (k.includes("equity")) return "equity";
  return k;
}

function ExtractorTool({ onSaved }: { onSaved: () => void }) {
  const [csv, setCsv] = useState("");
  const [revenue, setRevenue] = useState("");
  const [expenses, setExpenses] = useState("");
  const [assets, setAssets] = useState("");
  const [liabilities, setLiabilities] = useState("");
  const [equity, setEquity] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [fields, setFields] = useState<ExtractedField[] | null>(null);

  const run = () => {
    try {
      const map = new Map<string, ExtractedField>();
      const manual: [string, string][] = [
        ["revenue", revenue],
        ["expenses", expenses],
        ["assets", assets],
        ["liabilities", liabilities],
        ["equity", equity],
      ];
      manual.forEach(([field, v]) => {
        const n = optNum(v, field);
        if (n !== undefined) map.set(field, { field, value: n, source: "Manual entry" });
      });
      const lines = csv.split("\n").map((l) => l.trim()).filter(Boolean);
      if (lines.length === 0 && map.size === 0) {
        throw new Error("Paste CSV text or type at least one figure manually.");
      }
      // Lenient parsing: the textarea may hold raw document text from
      // an uploaded file, not just CSV. Accept field,value[,source]
      // lines, silently skip lines that do not parse as CSV, and also
      // pull named values (revenue/expenses/assets/liabilities/equity)
      // out of the raw text. Never error on document text.
      lines.forEach((line, i) => {
        if (i === 0 && line.toLowerCase().startsWith("field")) return;
        const parts = line.split(",").map((p) => p.trim());
        if (parts.length < 2 || !parts[0]) return;
        // Only clean "field,value" lines count as CSV. Document text
        // like "Revenue Rs. 1,250,000/-" has digits in the first part;
        // skip it here — named-value extraction below handles it.
        if (!/^[a-zA-Z][a-zA-Z\s-]*$/.test(parts[0])) return;
        // Re-join thousands groups: "revenue,1,250,000,Q1" is one value.
        let valueText = parts[1];
        let consumed = 2;
        while (consumed < parts.length && /^\d{3}(\.\d+)?$/.test(parts[consumed])) {
          valueText += parts[consumed];
          consumed += 1;
        }
        const value = parseLooseNumber(valueText.replace(/\/-$/, ""));
        if (value === null) return;
        const field = normaliseField(parts[0]);
        if (!map.has(field)) {
          map.set(field, { field, value, source: parts.slice(consumed).join(",") || "CSV paste" });
        }
      });
      const named = extractNamedValues({ text: csv }, FINANCIAL_ALIASES);
      (["revenue", "expenses", "assets", "liabilities", "equity"] as const).forEach((field) => {
        const raw = named[field];
        if (raw !== undefined && !map.has(field)) {
          const value = Number(raw);
          if (Number.isFinite(value)) {
            map.set(field, { field, value, source: "Uploaded document" });
          }
        }
      });
      if (map.size === 0) {
        throw new Error(
          "Nothing could be extracted yet. Upload a document, paste CSV text (field,value,source), or type at least one figure manually — for example a line like \"Revenue 1250000\".",
        );
      }
      setFields([...map.values()]);
      setError("");
    } catch (e) {
      setError(errMsg(e));
      setFields(null);
    }
  };

  return (
    <Card
      title="Financial Data Extractor"
      desc="Upload a document, paste CSV text (columns: field,value,source) or document text, or type figures manually. Extracted values fill the fields below. Nothing is invented — only values actually found are shown, with their source."
    >
      <DocumentUpload sample="finance"
        onNoText={(detail) => setNotice(`No values could be filled from that file. ${detail}`)}
        onExtracted={(r) => {
          setCsv(extractedToText(r));
          const detailed = extractNamedValuesDetailed(r, FINANCIAL_ALIASES);
          const v = detailed.values;
          if (v.revenue) setRevenue(v.revenue);
          if (v.expenses) setExpenses(v.expenses);
          if (v.assets) setAssets(v.assets);
          if (v.liabilities) setLiabilities(v.liabilities);
          if (v.equity) setEquity(v.equity);
          const filled = (
            [
              ["Revenue", v.revenue],
              ["Expenses", v.expenses],
              ["Assets", v.assets],
              ["Liabilities", v.liabilities],
              ["Equity", v.equity],
            ] as [string, string | undefined][]
          ).filter(([, val]) => val);
          const ambiguous = Object.entries(detailed.ambiguities)
            .map(([k, others]) => `${k} also appears as ${others.join(", ")}`)
            .join("; ");
          setNotice(
            filled.length
              ? `Filled from ${r.fileName}: ${filled.map(([k, val]) => `${k} ${val}`).join(", ")}.${ambiguous ? ` Note: the document contains other values (${ambiguous}) — the total/final figure was used; check it matches your document.` : ""} Check the boxes below, then click Extract data.`
              : `Read ${r.fileName}, but no Revenue / Expenses / Assets / Liabilities / Equity values were found in it, so the boxes below were left as they were. The extracted text is in the box below — you can type the figures manually.`,
          );
        }}
      />
      {notice && (
        <p className="mb-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{notice}</p>
      )}
      <Field label="CSV text — one row per line, e.g. revenue,1250000,Q1 report">
        <textarea
          className={inputCls}
          rows={5}
          value={csv}
          onChange={(e) => setCsv(e.target.value)}
          placeholder={"field,value,source\nrevenue,1250000,Q1 report\nassets,3400000,Balance sheet"}
        />
      </Field>
      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Num label="Revenue (manual)" value={revenue} onChange={setRevenue} />
        <Num label="Expenses (manual)" value={expenses} onChange={setExpenses} />
        <Num label="Assets (manual)" value={assets} onChange={setAssets} />
        <Num label="Liabilities (manual)" value={liabilities} onChange={setLiabilities} />
        <Num label="Equity (manual)" value={equity} onChange={setEquity} />
      </div>
      <div className="mt-4 flex gap-3">
        <button type="button" className={btnCls} onClick={run}>Extract data</button>
        <button type="button" className={btnGhostCls} onClick={() => { setCsv(""); setRevenue(""); setExpenses(""); setAssets(""); setLiabilities(""); setEquity(""); setFields(null); setError(""); }}>Clear</button>
      </div>
      <ErrorBox msg={error} />
      {fields && (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-slate-500"><th className="py-2 pr-4">Field</th><th className="py-2 pr-4">Value</th><th className="py-2">Source</th></tr></thead>
            <tbody>
              {fields.map((f) => (
                <tr key={f.field} className="border-t border-slate-200">
                  <td className="py-2 pr-4 font-medium capitalize">{f.field}</td>
                  <td className="py-2 pr-4">{fmt(f.value)}</td>
                  <td className="py-2">{f.source}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <SaveButton tool="Financial Data Extractor" title="Extracted financial data" inputs={{ csv, revenue, expenses, assets, liabilities, equity }} result={{ fields }} disabled={!fields} onSaved={onSaved} />
        </div>
      )}
    </Card>
  );
}

/* ---------- 2. Forecasting ---------- */

type ForecastMethod = "moving-average" | "exponential-smoothing" | "linear-regression";
type ForecastResult = { method: string; forecast: number[]; mape?: number; slope?: number; intercept?: number; note: string };

function ForecastingTool({ onSaved }: { onSaved: () => void }) {
  const [history, setHistory] = useState("");
  const [method, setMethod] = useState<ForecastMethod>("linear-regression");
  const [windowSize, setWindowSize] = useState("3");
  const [alpha, setAlpha] = useState("0.3");
  const [error, setError] = useState("");
  const [result, setResult] = useState<ForecastResult | null>(null);

  const run = () => {
    try {
      const values = parseNumberList(history, "historical revenue");
      let res: ForecastResult;
      if (method === "moving-average") {
        const w = Math.floor(reqNum(windowSize, "Window"));
        if (w < 1) throw new Error("Window must be at least 1.");
        const fitted = movingAverage(values, w);
        const ext = [...values];
        const forecast: number[] = [];
        for (let k = 0; k < 3; k++) {
          const avg = round2(ext.slice(-w).reduce((a, b) => a + b, 0) / w);
          forecast.push(avg);
          ext.push(avg);
        }
        res = { method: "Moving average", forecast, note: `Each forecast is the average of the last ${w} period(s). Last fitted moving average: ${fmt(fitted[fitted.length - 1])}. A moving average lags turning points — treat it as a trend baseline, not a promise.` };
      } else if (method === "exponential-smoothing") {
        const a = reqNum(alpha, "Alpha");
        if (a <= 0 || a > 1) throw new Error("Alpha must be between 0 and 1.");
        const smoothed = exponentialSmoothing(values, a);
        const last = smoothed[smoothed.length - 1];
        res = { method: "Exponential smoothing", forecast: [last, last, last], note: `Alpha ${a}: recent periods weigh more heavily. The next-3 forecast holds the last smoothed value (${fmt(last)}), so it assumes no new trend — use linear regression if a trend is visible.` };
      } else {
        const lr = linearRegressionForecast(values, 3);
        res = { method: "Linear regression", forecast: lr.forecast, mape: lr.mape, slope: lr.slope, intercept: lr.intercept, note: lr.note };
      }
      setResult(res);
      setError("");
    } catch (e) {
      setError(errMsg(e));
      setResult(null);
    }
  };

  return (
    <Card title="Forecasting" desc="Forecast revenue for the next 3 periods from the historical values you enter. No external data is used.">
      <DocumentUpload sample="finance" onExtracted={(r) => { const n = numbersFromExtraction(r); if (n) setHistory(n); }} />
      <Field label="Historical revenue values (comma-separated, oldest first)">
        <input className={inputCls} value={history} onChange={(e) => setHistory(e.target.value)} placeholder="100000, 120000, 115000, 140000, 155000" />
      </Field>
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <Field label="Method">
          <select className={inputCls} value={method} onChange={(e) => setMethod(e.target.value as ForecastMethod)}>
            <option value="moving-average">Moving average</option>
            <option value="exponential-smoothing">Exponential smoothing</option>
            <option value="linear-regression">Linear regression</option>
          </select>
        </Field>
        {method === "moving-average" && <Num label="Window (periods)" value={windowSize} onChange={setWindowSize} />}
        {method === "exponential-smoothing" && <Num label="Alpha (0–1)" value={alpha} onChange={setAlpha} />}
      </div>
      <div className="mt-4 flex gap-3">
        <button type="button" className={btnCls} onClick={run}>Forecast next 3 periods</button>
        <button type="button" className={btnGhostCls} onClick={() => { setHistory(""); setResult(null); setError(""); }}>Clear</button>
      </div>
      <ErrorBox msg={error} />
      {result && (
        <div className="mt-4">
          <div className="grid gap-3 sm:grid-cols-3">
            {result.forecast.map((v, i) => (
              <Result key={i} label={`Period +${i + 1} (${result.method})`} value={fmt(v)} />
            ))}
          </div>
          {result.mape !== undefined && (
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <Result label="MAPE (held-out test)" value={`${result.mape}%`} />
              <Result label="Trend slope / period" value={result.slope !== undefined ? fmt(result.slope) : "—"} />
              <Result label="Intercept" value={result.intercept !== undefined ? fmt(result.intercept) : "—"} />
            </div>
          )}
          <Note>{result.note} Train/test note: for linear regression the last 20% of your values (min 1) are held out as test data and MAPE is measured on them.</Note>
          <SaveButton tool="Forecasting" title={`Forecast — ${result.method}`} inputs={{ history, method, windowSize, alpha }} result={{ method: result.method, forecast: result.forecast, mape: result.mape ?? null, note: result.note }} disabled={!result} onSaved={onSaved} />
        </div>
      )}
    </Card>
  );
}

/* ---------- 3. Report Generator ---------- */

type ReportResult = {
  grossProfit: number;
  operatingIncome: number;
  netIncome: number;
  balanced: boolean;
  difference: number;
  totalInflows: number;
  totalOutflows: number;
  netCashFlow: number;
};

function ReportTool({ onSaved }: { onSaved: () => void }) {
  const [revenue, setRevenue] = useState("");
  const [cogs, setCogs] = useState("");
  const [opex, setOpex] = useState("");
  const [assets, setAssets] = useState("");
  const [liabilities, setLiabilities] = useState("");
  const [equity, setEquity] = useState("");
  const [cashIn, setCashIn] = useState("");
  const [cashOut, setCashOut] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<ReportResult | null>(null);

  const run = () => {
    try {
      const rev = numOrZero(revenue, "Revenue");
      const c = numOrZero(cogs, "COGS");
      const o = numOrZero(opex, "Operating expenses");
      const a = numOrZero(assets, "Assets");
      const l = numOrZero(liabilities, "Liabilities");
      const e = numOrZero(equity, "Equity");
      const ci = numOrZero(cashIn, "Cash in");
      const co = numOrZero(cashOut, "Cash out");
      const check = validateAccountingEquation(a, l, e);
      const cf = cashFlowSummary([ci], [co]);
      setResult({
        grossProfit: round2(rev - c),
        operatingIncome: round2(rev - c - o),
        netIncome: round2(rev - c - o),
        balanced: check.balanced,
        difference: check.difference,
        totalInflows: cf.totalInflows,
        totalOutflows: cf.totalOutflows,
        netCashFlow: cf.netCashFlow,
      });
      setError("");
    } catch (e) {
      setError(errMsg(e));
      setResult(null);
    }
  };

  return (
    <Card title="Report Generator" desc="Generate an Income Statement, Balance Sheet and Cash Flow summary from the figures you enter. Blank fields count as 0.">
      <DocumentUpload sample="finance" onExtracted={(r) => {
        const v = extractNamedValues(r, FINANCIAL_ALIASES);
        if (v.revenue) setRevenue(v.revenue);
        if (v.cogs) setCogs(v.cogs);
        if (v.expenses) setOpex(v.expenses);
        if (v.assets) setAssets(v.assets);
        if (v.liabilities) setLiabilities(v.liabilities);
        if (v.equity) setEquity(v.equity);
        if (v.cashIn) setCashIn(v.cashIn);
        if (v.cashOut) setCashOut(v.cashOut);
      }} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Num label="Revenue" value={revenue} onChange={setRevenue} />
        <Num label="COGS" value={cogs} onChange={setCogs} />
        <Num label="Operating expenses" value={opex} onChange={setOpex} />
        <Num label="Total assets" value={assets} onChange={setAssets} />
        <Num label="Total liabilities" value={liabilities} onChange={setLiabilities} />
        <Num label="Total equity" value={equity} onChange={setEquity} />
        <Num label="Cash in" value={cashIn} onChange={setCashIn} />
        <Num label="Cash out" value={cashOut} onChange={setCashOut} />
      </div>
      <div className="mt-4 flex gap-3">
        <button type="button" className={btnCls} onClick={run}>Generate report</button>
        <button type="button" className={btnGhostCls} onClick={() => { setRevenue(""); setCogs(""); setOpex(""); setAssets(""); setLiabilities(""); setEquity(""); setCashIn(""); setCashOut(""); setResult(null); setError(""); }}>Clear</button>
      </div>
      <ErrorBox msg={error} />
      {result && (
        <div className="mt-4 space-y-4">
          <div>
            <h3 className="font-semibold">Income Statement</h3>
            <div className="mt-2 grid gap-3 sm:grid-cols-3">
              <Result label="Gross profit (Revenue − COGS)" value={fmt(result.grossProfit)} />
              <Result label="Operating income" value={fmt(result.operatingIncome)} />
              <Result label="Net income (before tax)" value={fmt(result.netIncome)} />
            </div>
            <Note>Net income here is before tax — no tax rate is assumed. Enter your tax separately in the Accounting workspace.</Note>
          </div>
          <div>
            <h3 className="font-semibold">Balance Sheet — Assets = Liabilities + Equity</h3>
            <div className="mt-2 grid gap-3 sm:grid-cols-3">
              <Result label="Assets" value={fmt(numOrZero(assets, "Assets"))} />
              <Result label="Liabilities + Equity" value={fmt(numOrZero(liabilities, "Liabilities") + numOrZero(equity, "Equity"))} />
              <Result label="Difference" value={fmt(result.difference)} />
            </div>
            {result.balanced ? (
              <p className="mt-2 text-sm text-green-700">Balanced: Assets equal Liabilities + Equity.</p>
            ) : (
              <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">
                Imbalance flagged: Assets differ from Liabilities + Equity by {fmt(result.difference)}. Check the figures you entered — the equation must balance.
              </p>
            )}
          </div>
          <div>
            <h3 className="font-semibold">Cash Flow Summary</h3>
            <div className="mt-2 grid gap-3 sm:grid-cols-3">
              <Result label="Total cash in" value={fmt(result.totalInflows)} />
              <Result label="Total cash out" value={fmt(result.totalOutflows)} />
              <Result label="Net cash flow" value={fmt(result.netCashFlow)} />
            </div>
          </div>
          <SaveButton tool="Report Generator" title="Financial report" inputs={{ revenue, cogs, opex, assets, liabilities, equity, cashIn, cashOut }} result={{ grossProfit: result.grossProfit, operatingIncome: result.operatingIncome, netIncome: result.netIncome, balanced: result.balanced, difference: result.difference, netCashFlow: result.netCashFlow }} disabled={!result} onSaved={onSaved} />
        </div>
      )}
    </Card>
  );
}

/* ---------- 4. Reconciliation ---------- */

type ReconResult = ReturnType<typeof matchTransactions> & {
  bankBalance: number;
  bookBalance: number;
  adjustedBank: number;
  adjustedBook: number;
};

function ReconTool({ onSaved }: { onSaved: () => void }) {
  const [bankText, setBankText] = useState("");
  const [bookText, setBookText] = useState("");
  const [bankBalance, setBankBalance] = useState("");
  const [bookBalance, setBookBalance] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<ReconResult | null>(null);
  const [reconCase, setReconCase] = useState<BankReconCaseInput>(null);

  const run = () => {
    try {
      const bank = parseTxns(bankText, "bank");
      const books = parseTxns(bookText, "book");
      const bb = numOrZero(bankBalance, "Bank balance");
      const kb = numOrZero(bookBalance, "Book balance");
      const m = matchTransactions(bank, books);
      const unmatchedBookTotal = m.unmatchedBooks.reduce((s, t) => s + t.amount, 0);
      const unmatchedBankTotal = m.unmatchedBank.reduce((s, t) => s + t.amount, 0);
      setResult({
        ...m,
        bankBalance: bb,
        bookBalance: kb,
        adjustedBank: round2(bb + unmatchedBookTotal),
        adjustedBook: round2(kb + unmatchedBankTotal),
      });
      setError("");
    } catch (e) {
      setError(errMsg(e));
      setResult(null);
    }
  };

  const txnTable = (title: string, rows: Txn[]) => (
    <div className="mt-3">
      <h4 className="font-semibold text-sm">{title} ({rows.length})</h4>
      {rows.length === 0 ? (
        <p className="mt-1 text-sm text-slate-500">None.</p>
      ) : (
        <div className="mt-1 overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-slate-500"><th className="py-1 pr-4">Date</th><th className="py-1 pr-4">Description</th><th className="py-1">Amount</th></tr></thead>
            <tbody>
              {rows.map((t) => (
                <tr key={t.id} className="border-t border-slate-200">
                  <td className="py-1 pr-4">{t.date}</td>
                  <td className="py-1 pr-4">{t.description}</td>
                  <td className="py-1">{fmt(t.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );

  return (
    <Card title="Reconciliation" desc="Match bank transactions against book transactions. A match needs the same amount and a date within 3 days. One transaction per line: date,description,amount.">
      <DocumentUpload sample="finance" label="Upload a bank statement or reconciliation case document" onExtracted={(r) => {
        const caseData = parseBankReconciliationCase(extractedToText(r));
        if (isBankReconCase(caseData)) {
          setReconCase({ data: caseData, nonce: Date.now() });
          if (caseData.bankStatementBalance !== undefined) setBankBalance(String(caseData.bankStatementBalance));
          if (caseData.cashBookBalance !== undefined) setBookBalance(String(caseData.cashBookBalance));
          return;
        }
        setBankText(extractedToText(r));
        const v = extractNamedValues(r, {
          bankBalance: ["stated bank balance", "bank statement ending balance", "bank ending balance", "bank balance", "closing balance", "ending balance"],
          bookBalance: ["stated book balance", "book ending balance", "book balance"],
        });
        if (v.bankBalance) setBankBalance(v.bankBalance);
        if (v.bookBalance) setBookBalance(v.bookBalance);
      }} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Bank transactions">
          <textarea className={inputCls} rows={6} value={bankText} onChange={(e) => setBankText(e.target.value)} placeholder={"2026-01-05,Client payment,50000\n2026-01-06,Office rent,-20000"} />
        </Field>
        <Field label="Book transactions">
          <textarea className={inputCls} rows={6} value={bookText} onChange={(e) => setBookText(e.target.value)} placeholder={"2026-01-05,Client payment,50000\n2026-01-07,Office rent,-20000"} />
        </Field>
        <Num label="Stated bank balance" value={bankBalance} onChange={setBankBalance} />
        <Num label="Stated book balance" value={bookBalance} onChange={setBookBalance} />
      </div>
      <div className="mt-4">
        <BankReconCaseSection input={reconCase} />
      </div>
      <div className="mt-4 flex gap-3">
        <button type="button" className={btnCls} onClick={run}>Reconcile transactions</button>
        <button type="button" className={btnGhostCls} onClick={() => { setBankText(""); setBookText(""); setBankBalance(""); setBookBalance(""); setResult(null); setError(""); }}>Clear</button>
      </div>
      <ErrorBox msg={error} />
      {result && (
        <div className="mt-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Result label="Matched pairs" value={String(result.matchedCount)} />
            <Result label="Unmatched bank" value={String(result.unmatchedBank.length)} />
            <Result label="Unmatched books" value={String(result.unmatchedBooks.length)} />
            <Result label="Duplicate book entries" value={String(result.duplicates.length)} />
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Result label="Adjusted bank balance" value={fmt(result.adjustedBank)} />
            <Result label="Adjusted book balance" value={fmt(result.adjustedBook)} />
          </div>
          <Note>Adjusted bank = stated bank balance + unmatched book items; adjusted book = stated book balance + unmatched bank items (amounts carry their sign). If the two adjusted balances differ, review the unmatched items below — the difference is the amount still to explain.</Note>
          {result.duplicates.length > 0 && (
            <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
              {result.duplicates.length} duplicate book entr{result.duplicates.length === 1 ? "y" : "ies"} found (same date, description and amount). Review before posting.
            </p>
          )}
          {txnTable("Matched — bank side", result.matched.map((m) => m.bank))}
          {txnTable("Unmatched bank transactions", result.unmatchedBank)}
          {txnTable("Unmatched book transactions", result.unmatchedBooks)}
          {txnTable("Duplicate book transactions", result.duplicates)}
          <SaveButton tool="Reconciliation" title="Bank reconciliation" inputs={{ bankText, bookText, bankBalance, bookBalance }} result={{ matchedCount: result.matchedCount, unmatchedBank: result.unmatchedBank.length, unmatchedBooks: result.unmatchedBooks.length, duplicates: result.duplicates.length, adjustedBank: result.adjustedBank, adjustedBook: result.adjustedBook }} disabled={!result} onSaved={onSaved} />
        </div>
      )}
    </Card>
  );
}

/* ---------- 5. Investment Research Assistant ---------- */

function ResearchTool({ onSaved }: { onSaved: () => void }) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ summary: string; sourceNote: string } | null>(null);

  const run = () => {
    try {
      if (!text.trim()) throw new Error("Paste the document text to summarise first.");
      setResult(summariseText(text, 5));
      setError("");
    } catch (e) {
      setError(errMsg(e));
      setResult(null);
    }
  };

  return (
    <Card title="Investment Research Assistant" desc="Summarises only the document text you paste below. It never invents market prices, quotes, or external facts — if a price is not in your text, it will not appear in the summary.">
      <DocumentUpload sample="finance" onExtracted={(r) => setText(extractedToText(r))} />
      <Field label="Document text (paste your report, filing, or notes here)">
        <textarea className={inputCls} rows={8} value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste the document text here…" />
      </Field>
      <div className="mt-4 flex gap-3">
        <button type="button" className={btnCls} onClick={run}>Summarise document</button>
        <button type="button" className={btnGhostCls} onClick={() => { setText(""); setResult(null); setError(""); }}>Clear</button>
      </div>
      <ErrorBox msg={error} />
      {result && (
        <div className="mt-4">
          <h3 className="font-semibold">Summary</h3>
          <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">{result.summary}</p>
          <Note>{result.sourceNote}</Note>
          <SaveButton tool="Investment Research Assistant" title="Document summary" inputs={{ textLength: text.length }} result={result.summary} disabled={!result} onSaved={onSaved} />
        </div>
      )}
    </Card>
  );
}

/* ---------- 6. Risk Assessment ---------- */

function RiskTool({ onSaved }: { onSaved: () => void }) {
  const [currentRatio, setCurrentRatio] = useState("");
  const [debtToEquity, setDebtToEquity] = useState("");
  const [interestCoverage, setInterestCoverage] = useState("");
  const [cashRatio, setCashRatio] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<ReturnType<typeof riskScore> | null>(null);

  const run = () => {
    try {
      const input = {
        currentRatio: optNum(currentRatio, "Current ratio"),
        debtToEquity: optNum(debtToEquity, "Debt-to-equity"),
        interestCoverage: optNum(interestCoverage, "Interest coverage"),
        cashRatio: optNum(cashRatio, "Cash ratio"),
      };
      if (Object.values(input).every((v) => v === undefined)) {
        throw new Error("Enter at least one ratio to assess risk.");
      }
      setResult(riskScore(input));
      setError("");
    } catch (e) {
      setError(errMsg(e));
      setResult(null);
    }
  };

  return (
    <Card title="Risk Assessment" desc="A deterministic, rule-based risk score from the ratios you supply. Missing ratios are flagged, never assumed.">
      <DocumentUpload sample="finance" onExtracted={(r) => {
        const v = extractNamedValues(r, {
          currentRatio: ["current ratio"],
          debtToEquity: ["debt to equity ratio", "debt to equity", "debt equity ratio"],
          interestCoverage: ["interest coverage ratio", "interest coverage"],
          cashRatio: ["cash ratio"],
        });
        if (v.currentRatio) setCurrentRatio(v.currentRatio);
        if (v.debtToEquity) setDebtToEquity(v.debtToEquity);
        if (v.interestCoverage) setInterestCoverage(v.interestCoverage);
        if (v.cashRatio) setCashRatio(v.cashRatio);
      }} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Num label="Current ratio" value={currentRatio} onChange={setCurrentRatio} />
        <Num label="Debt-to-equity" value={debtToEquity} onChange={setDebtToEquity} />
        <Num label="Interest coverage" value={interestCoverage} onChange={setInterestCoverage} />
        <Num label="Cash ratio" value={cashRatio} onChange={setCashRatio} />
      </div>
      <div className="mt-4 flex gap-3">
        <button type="button" className={btnCls} onClick={run}>Assess risk</button>
        <button type="button" className={btnGhostCls} onClick={() => { setCurrentRatio(""); setDebtToEquity(""); setInterestCoverage(""); setCashRatio(""); setResult(null); setError(""); }}>Clear</button>
      </div>
      <ErrorBox msg={error} />
      {result && (
        <div className="mt-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Result label="Risk score" value={`${result.riskPct}%`} />
            <Result label="Risk level" value={result.level} />
          </div>
          <h3 className="mt-4 font-semibold">Flags</h3>
          {result.flags.length === 0 ? (
            <p className="mt-1 text-sm text-green-700">No risk flags — all supplied ratios pass the thresholds.</p>
          ) : (
            <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
              {result.flags.map((f) => <li key={f}>{f}</li>)}
            </ul>
          )}
          <Note>{result.note}</Note>
          <SaveButton tool="Risk Assessment" title={`Risk assessment — ${result.level}`} inputs={{ currentRatio, debtToEquity, interestCoverage, cashRatio }} result={{ riskPct: result.riskPct, level: result.level, flags: result.flags }} disabled={!result} onSaved={onSaved} />
        </div>
      )}
    </Card>
  );
}

/* ---------- 7. Scenario Analysis ---------- */

function ScenarioTool({ onSaved }: { onSaved: () => void }) {
  const [baseRevenue, setBaseRevenue] = useState("");
  const [baseExpenses, setBaseExpenses] = useState("");
  const [optRev, setOptRev] = useState("15");
  const [optExp, setOptExp] = useState("5");
  const [pessRev, setPessRev] = useState("-15");
  const [pessExp, setPessExp] = useState("5");
  const [error, setError] = useState("");
  const [result, setResult] = useState<ReturnType<typeof scenarioAnalysis> | null>(null);

  const run = () => {
    try {
      const rev = reqNum(baseRevenue, "Base revenue");
      const exp = reqNum(baseExpenses, "Base expenses");
      setResult(
        scenarioAnalysis(rev, exp, [
          { name: "Base", revenueChangePct: 0, expenseChangePct: 0 },
          { name: "Optimistic", revenueChangePct: reqNum(optRev, "Optimistic revenue change"), expenseChangePct: reqNum(optExp, "Optimistic expense change") },
          { name: "Pessimistic", revenueChangePct: reqNum(pessRev, "Pessimistic revenue change"), expenseChangePct: reqNum(pessExp, "Pessimistic expense change") },
        ])
      );
      setError("");
    } catch (e) {
      setError(errMsg(e));
      setResult(null);
    }
  };

  return (
    <Card title="Scenario Analysis" desc="Compare base, optimistic and pessimistic cases. Enter the % change in revenue and expenses for each scenario relative to the base case.">
      <DocumentUpload sample="finance" onExtracted={(r) => {
        const v = extractNamedValues(r, {
          baseRevenue: ["base revenue", ...FINANCIAL_ALIASES.revenue],
          baseExpenses: ["base expenses", ...FINANCIAL_ALIASES.expenses],
        });
        if (v.baseRevenue) setBaseRevenue(v.baseRevenue);
        if (v.baseExpenses) setBaseExpenses(v.baseExpenses);
      }} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Num label="Base revenue" value={baseRevenue} onChange={setBaseRevenue} />
        <Num label="Base expenses" value={baseExpenses} onChange={setBaseExpenses} />
        <Num label="Optimistic — revenue change %" value={optRev} onChange={setOptRev} />
        <Num label="Optimistic — expense change %" value={optExp} onChange={setOptExp} />
        <Num label="Pessimistic — revenue change %" value={pessRev} onChange={setPessRev} />
        <Num label="Pessimistic — expense change %" value={pessExp} onChange={setPessExp} />
      </div>
      <div className="mt-4 flex gap-3">
        <button type="button" className={btnCls} onClick={run}>Compare scenarios</button>
        <button type="button" className={btnGhostCls} onClick={() => { setBaseRevenue(""); setBaseExpenses(""); setResult(null); setError(""); }}>Clear</button>
      </div>
      <ErrorBox msg={error} />
      {result && (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-slate-500"><th className="py-2 pr-4">Scenario</th><th className="py-2 pr-4">Revenue Δ</th><th className="py-2 pr-4">Expenses Δ</th><th className="py-2 pr-4">Revenue</th><th className="py-2 pr-4">Expenses</th><th className="py-2 pr-4">Profit</th><th className="py-2">Margin</th></tr></thead>
            <tbody>
              {result.map((s) => (
                <tr key={s.name} className="border-t border-slate-200">
                  <td className="py-2 pr-4 font-medium">{s.name}</td>
                  <td className="py-2 pr-4">{s.revenueChangePct}%</td>
                  <td className="py-2 pr-4">{s.expenseChangePct}%</td>
                  <td className="py-2 pr-4">{fmt(s.revenue)}</td>
                  <td className="py-2 pr-4">{fmt(s.expenses)}</td>
                  <td className="py-2 pr-4">{fmt(s.profit)}</td>
                  <td className="py-2">{s.marginPct === null ? "—" : `${s.marginPct}%`}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <SaveButton tool="Scenario Analysis" title="Scenario comparison" inputs={{ baseRevenue, baseExpenses, optRev, optExp, pessRev, pessExp }} result={{ scenarios: result }} disabled={!result} onSaved={onSaved} />
        </div>
      )}
    </Card>
  );
}

/* ---------- 8. Cash Flow Management ---------- */

function CashFlowTool({ onSaved }: { onSaved: () => void }) {
  const [inflows, setInflows] = useState("");
  const [outflows, setOutflows] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<ReturnType<typeof cashFlowSummary> | null>(null);

  const run = () => {
    try {
      const inList = parseNumberList(inflows, "inflows");
      const outList = parseNumberList(outflows, "outflows");
      // Extracted outflows often arrive as negatives "(400,000)";
      // their magnitude is the outflow, not a validation error.
      setResult(cashFlowSummary(inList.map(Math.abs), outList.map(Math.abs)));
      setError("");
    } catch (e) {
      setError(errMsg(e));
      setResult(null);
    }
  };

  return (
    <Card title="Cash Flow Management" desc="Enter inflows and outflows as positive amounts, comma-separated (one value per period).">
      <DocumentUpload sample="finance" onExtracted={(r) => {
        const v = extractNamedValues(r, FINANCIAL_ALIASES);
        if (v.cashIn) setInflows(v.cashIn);
        if (v.cashOut) setOutflows(v.cashOut);
        if (!v.cashIn && !v.cashOut) {
          const n = numbersFromExtraction(r);
          if (n) setInflows(n);
        }
      }} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Cash inflows (comma-separated)">
          <input className={inputCls} value={inflows} onChange={(e) => setInflows(e.target.value)} placeholder="500000, 450000, 600000" />
        </Field>
        <Field label="Cash outflows (comma-separated)">
          <input className={inputCls} value={outflows} onChange={(e) => setOutflows(e.target.value)} placeholder="400000, 420000, 480000" />
        </Field>
      </div>
      <div className="mt-4 flex gap-3">
        <button type="button" className={btnCls} onClick={run}>Summarise cash flow</button>
        <button type="button" className={btnGhostCls} onClick={() => { setInflows(""); setOutflows(""); setResult(null); setError(""); }}>Clear</button>
      </div>
      <ErrorBox msg={error} />
      {result && (
        <div className="mt-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Result label="Total inflows" value={fmt(result.totalInflows)} />
            <Result label="Total outflows" value={fmt(result.totalOutflows)} />
            <Result label="Net cash flow" value={fmt(result.netCashFlow)} />
          </div>
          {result.netCashFlow < 0 ? (
            <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">
              Warning: net cash flow is negative ({fmt(result.netCashFlow)}). Outflows exceed inflows over the periods entered — review spending or timing before committing to new outgoings.
            </p>
          ) : (
            <p className="mt-3 text-sm text-green-700">Net cash flow is positive over the periods entered.</p>
          )}
          <SaveButton tool="Cash Flow Management" title="Cash flow summary" inputs={{ inflows, outflows }} result={{ totalInflows: result.totalInflows, totalOutflows: result.totalOutflows, netCashFlow: result.netCashFlow }} disabled={!result} onSaved={onSaved} />
        </div>
      )}
    </Card>
  );
}

/* ---------- 9. KPI Dashboard (state lifted to the page, shared with the chatbot) ---------- */

function fillKpiFromExtraction(
  r: { text?: string; rows?: string[][] },
  onChange: (key: keyof KpiInput, value: string) => void,
) {
  const aliases: Record<string, string[]> = {};
  KPI_FIELDS.forEach((f) => { aliases[f.key] = [f.label, f.key.replace(/([A-Z])/g, " $1")]; });
  aliases.revenue = [...FINANCIAL_ALIASES.revenue, ...aliases.revenue];
  aliases.cogs = [...FINANCIAL_ALIASES.cogs, ...aliases.cogs];
  aliases.operatingExpenses = [...FINANCIAL_ALIASES.expenses, ...aliases.operatingExpenses];
  aliases.totalAssets = [...FINANCIAL_ALIASES.assets, ...aliases.totalAssets];
  aliases.totalLiabilities = [...FINANCIAL_ALIASES.liabilities, ...aliases.totalLiabilities];
  aliases.totalEquity = [...FINANCIAL_ALIASES.equity, ...aliases.totalEquity];
  const v = extractNamedValues(r, aliases);
  KPI_FIELDS.forEach((f) => { if (v[f.key]) onChange(f.key, v[f.key]); });
}

function KpiTool({
  values,
  onChange,
  onSaved,
}: {
  values: Record<keyof KpiInput, string>;
  onChange: (key: keyof KpiInput, value: string) => void;
  onSaved: () => void;
}) {
  const [error, setError] = useState("");
  const [result, setResult] = useState<ReturnType<typeof calculateKpis> | null>(null);

  const run = () => {
    try {
      const input = kpiInputFromStrings(values);
      if (Object.keys(input).length === 0) throw new Error("Enter at least one figure to calculate KPIs.");
      setResult(calculateKpis(input));
      setError("");
    } catch (e) {
      setError(errMsg(e));
      setResult(null);
    }
  };

  const shown = result?.filter((k) => k.value !== null) ?? [];
  const missing = result?.filter((k) => k.value === null) ?? [];

  return (
    <Card title="KPI Dashboard" desc="Enter the figures you have. Only KPIs whose inputs are complete are shown; the rest are listed below with the inputs they still need. These same figures power the Financial Data Chatbot.">
      <DocumentUpload sample="finance"
        onExtracted={(r) => {
          const aliases: Record<string, string[]> = {};
          KPI_FIELDS.forEach((f) => { aliases[f.key] = [f.label, f.key.replace(/([A-Z])/g, " $1")]; });
          aliases.revenue = [...FINANCIAL_ALIASES.revenue, ...aliases.revenue];
          aliases.cogs = [...FINANCIAL_ALIASES.cogs, ...aliases.cogs];
          aliases.operatingExpenses = [...FINANCIAL_ALIASES.expenses, ...aliases.operatingExpenses];
          aliases.totalAssets = [...FINANCIAL_ALIASES.assets, ...aliases.totalAssets];
          aliases.totalLiabilities = [...FINANCIAL_ALIASES.liabilities, ...aliases.totalLiabilities];
          aliases.totalEquity = [...FINANCIAL_ALIASES.equity, ...aliases.totalEquity];
          aliases.netIncome = ["net income", "net profit", "profit after tax"];
          aliases.receivables = ["accounts receivable", "trade receivables", "receivables"];
          aliases.totalDebt = ["total debt", "debt"];
          const v = extractNamedValues(r, aliases);
          KPI_FIELDS.forEach((f) => { if (v[f.key]) onChange(f.key, v[f.key]); });
        }}
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {KPI_FIELDS.map((f) => (
          <Num key={f.key} label={f.label} value={values[f.key]} onChange={(v) => onChange(f.key, v)} />
        ))}
      </div>
      <div className="mt-4 flex gap-3">
        <button type="button" className={btnCls} onClick={run}>Calculate KPIs</button>
        <button type="button" className={btnGhostCls} onClick={() => { KPI_FIELDS.forEach((f) => onChange(f.key, "")); setResult(null); setError(""); }}>Clear</button>
      </div>
      <ErrorBox msg={error} />
      {result && (
        <div className="mt-4">
          {shown.length === 0 ? (
            <p className="text-sm text-slate-600">No KPI could be calculated from the figures entered yet.</p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {shown.map((k) => (
                <Result key={k.name} label={k.name} value={`${k.value}${k.unit}`} />
              ))}
            </div>
          )}
          {missing.length > 0 && (
            <div className="mt-4">
              <h3 className="font-semibold">Not calculable yet — missing inputs</h3>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-600">
                {missing.map((k) => <li key={k.name}><span className="font-medium">{k.name}:</span> {k.note}</li>)}
              </ul>
            </div>
          )}
          <SaveButton tool="KPI Dashboard" title="KPI dashboard" inputs={{ ...values }} result={{ kpis: shown.map((k) => ({ name: k.name, value: k.value, unit: k.unit })) }} disabled={!result} onSaved={onSaved} />
        </div>
      )}
    </Card>
  );
}

/* ---------- 10. Financial Data Chatbot ---------- */

function ChatbotTool({
  kpiValues,
  onKpiChange,
  onSaved,
}: {
  kpiValues: Record<keyof KpiInput, string>;
  onKpiChange: (key: keyof KpiInput, value: string) => void;
  onSaved: () => void;
}) {
  const [question, setQuestion] = useState("");
  const [error, setError] = useState("");
  const [history, setHistory] = useState<{ question: string; answer: string }[]>([]);
  const [lastAnswer, setLastAnswer] = useState<string | null>(null);

  const ask = () => {
    try {
      if (!question.trim()) throw new Error("Type a question first.");
      const input = kpiInputFromStrings(kpiValues);
      const hasFigures = Object.keys(input).length > 0;
      let answer: string;
      if (!hasFigures) {
        answer = "No figures entered yet. Enter figures in the KPI Dashboard (tool 9) first — revenue, assets, liabilities and equity — and then ask me about them. I never invent figures.";
      } else {
        const analysis = analyseFigures(input);
        const available = analysis.kpis.filter((k) => k.value !== null);
        const words = question.toLowerCase().split(/\W+/).filter((w) => w.length > 3);
        const relevant = available.filter((k) => words.some((w) => k.name.toLowerCase().includes(w)));
        const picked = relevant.length > 0 ? relevant : available;
        const lines = picked.map((k) => `${k.name}: ${k.value}${k.unit}`).join("; ");
        answer = `From the figures you entered in the KPI Dashboard: ${lines}. Risk level: ${analysis.risk.level} (${analysis.risk.riskPct}%). ${analysis.insights.join(" ")} ${analysis.source}`;
      }
      setHistory((h) => [...h, { question: question.trim(), answer }]);
      setLastAnswer(answer);
      setQuestion("");
      setError("");
      logActivity(`Finance chatbot question: ${question.trim().slice(0, 80)}`);
    } catch (e) {
      setError(errMsg(e));
    }
  };

  return (
    <Card title="Financial Data Chatbot" desc="Ask about the figures you entered in the KPI Dashboard. Answers come only from those figures, via deterministic analysis — no invented numbers, prices, or external facts.">
      <DocumentUpload sample="finance" label="Upload a financial document — figures fill the KPI data this chatbot answers from" onExtracted={(r) => fillKpiFromExtraction(r, onKpiChange)} />
      <Field label="Your question">
        <input className={inputCls} value={question} onChange={(e) => setQuestion(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") ask(); }} placeholder="e.g. What is my gross margin? Is my current ratio healthy?" />
      </Field>
      <div className="mt-4 flex gap-3">
        <button type="button" className={btnCls} onClick={ask}>Ask</button>
        <button type="button" className={btnGhostCls} onClick={() => { setHistory([]); setLastAnswer(null); setError(""); }}>Clear chat</button>
      </div>
      <ErrorBox msg={error} />
      {history.length > 0 && (
        <div className="mt-4 space-y-3">
          {history.map((h, i) => (
            <div key={i} className="rounded-xl border border-slate-200 p-3">
              <p className="text-sm font-semibold">You: {h.question}</p>
              <p className="mt-1 text-sm text-slate-700">{h.answer}</p>
            </div>
          ))}
          {lastAnswer && (
            <SaveButton tool="Financial Data Chatbot" title="Chatbot answer" inputs={{ question: history[history.length - 1]?.question ?? "" }} result={lastAnswer} onSaved={onSaved} />
          )}
        </div>
      )}
    </Card>
  );
}

/* ---------- Extra: Investment appraisal + loan / depreciation calculators ---------- */

function InvestmentTool({ onSaved }: { onSaved: () => void }) {
  const [ciPrincipal, setCiPrincipal] = useState("");
  const [ciRate, setCiRate] = useState("");
  const [ciYears, setCiYears] = useState("");
  const [ciCompounds, setCiCompounds] = useState("1");
  const [ciResult, setCiResult] = useState<ReturnType<typeof compoundInterest> | null>(null);
  const [npvRate, setNpvRate] = useState("");
  const [npvFlows, setNpvFlows] = useState("");
  const [npvResult, setNpvResult] = useState<number | null>(null);
  const [irrFlows, setIrrFlows] = useState("");
  const [irrResult, setIrrResult] = useState<number | null>(null);
  const [emiPrincipal, setEmiPrincipal] = useState("");
  const [emiRate, setEmiRate] = useState("");
  const [emiMonths, setEmiMonths] = useState("");
  const [emiResult, setEmiResult] = useState<ReturnType<typeof calculateEmi> | null>(null);
  const [error, setError] = useState("");

  return (
    <div className="space-y-6">
      <Card title="Investment Appraisal" desc="Compound interest, NPV and IRR from the figures you enter. Cash flows are comma-separated, earliest first (the first value is usually the negative initial outlay).">
        <DocumentUpload sample="finance" onExtracted={(r) => {
          const v = extractNamedValues(r, {
            principal: ["loan amount", "principal amount", "principal", "initial investment", "investment amount"],
            rate: ["annual interest rate", "interest rate", "annual rate", "discount rate", "rate of return"],
            years: ["term in years", "number of years", "years", "tenure"],
            months: ["term in months", "number of months", "months", "tenure in months"],
          });
          if (v.principal) { setCiPrincipal(v.principal); setEmiPrincipal(v.principal); }
          if (v.rate) { setCiRate(v.rate); setEmiRate(v.rate); setNpvRate(v.rate); }
          if (v.years) setCiYears(v.years);
          if (v.months) setEmiMonths(v.months);
          const series = extractNumberSeries(r);
          if (series.length >= 2 && !v.principal) { setNpvFlows(series.join(", ")); setIrrFlows(series.join(", ")); }
        }} />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Num label="Principal (compound interest)" value={ciPrincipal} onChange={setCiPrincipal} />
          <Num label="Annual rate %" value={ciRate} onChange={setCiRate} />
          <Num label="Years" value={ciYears} onChange={setCiYears} />
          <Num label="Compounds per year" value={ciCompounds} onChange={setCiCompounds} />
        </div>
        <div className="mt-3">
          <button type="button" className={btnCls} onClick={() => { try { setCiResult(compoundInterest(reqNum(ciPrincipal, "Principal"), reqNum(ciRate, "Annual rate"), reqNum(ciYears, "Years"), Math.floor(reqNum(ciCompounds, "Compounds per year")))); setError(""); } catch (e) { setError(errMsg(e)); setCiResult(null); } }}>Calculate compound interest</button>
        </div>
        {ciResult && (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Result label="Future value" value={fmt(ciResult.futureValue)} />
            <Result label="Interest earned" value={fmt(ciResult.interest)} />
          </div>
        )}
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <div>
            <Field label="NPV — discount rate %">
              <input className={inputCls} value={npvRate} onChange={(e) => setNpvRate(e.target.value)} placeholder="10" />
            </Field>
            <Field label="NPV — cash flows (comma-separated)">
              <input className={inputCls} value={npvFlows} onChange={(e) => setNpvFlows(e.target.value)} placeholder="-100000, 30000, 40000, 50000" />
            </Field>
            <button type="button" className={`${btnCls} mt-3`} onClick={() => { try { setNpvResult(npv(reqNum(npvRate, "Discount rate"), parseNumberList(npvFlows, "cash flows"))); setError(""); } catch (e) { setError(errMsg(e)); setNpvResult(null); } }}>Calculate NPV</button>
            {npvResult !== null && <div className="mt-3"><Result label="NPV" value={fmt(npvResult)} /></div>}
          </div>
          <div>
            <Field label="IRR — cash flows (comma-separated)">
              <input className={inputCls} value={irrFlows} onChange={(e) => setIrrFlows(e.target.value)} placeholder="-100000, 30000, 40000, 50000" />
            </Field>
            <button type="button" className={`${btnCls} mt-3`} onClick={() => { try { setIrrResult(irr(parseNumberList(irrFlows, "cash flows"))); setError(""); } catch (e) { setError(errMsg(e)); setIrrResult(null); } }}>Calculate IRR</button>
            {irrResult !== null && <div className="mt-3"><Result label="IRR" value={`${irrResult}%`} /></div>}
          </div>
        </div>
        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <Num label="EMI — loan amount" value={emiPrincipal} onChange={setEmiPrincipal} />
          <Num label="EMI — annual rate %" value={emiRate} onChange={setEmiRate} />
          <Num label="EMI — months" value={emiMonths} onChange={setEmiMonths} />
        </div>
        <div className="mt-3">
          <button type="button" className={btnCls} onClick={() => { try { setEmiResult(calculateEmi(reqNum(emiPrincipal, "Loan amount"), reqNum(emiRate, "Annual rate"), Math.floor(reqNum(emiMonths, "Months")))); setError(""); } catch (e) { setError(errMsg(e)); setEmiResult(null); } }}>Calculate EMI</button>
        </div>
        {emiResult && (
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <Result label="Monthly EMI" value={fmt(emiResult.emi)} />
            <Result label="Total payment" value={fmt(emiResult.totalPayment)} />
            <Result label="Total interest" value={fmt(emiResult.totalInterest)} />
          </div>
        )}
        <ErrorBox msg={error} />
        {(ciResult || npvResult !== null || irrResult !== null || emiResult) && (
          <SaveButton tool="Investment Appraisal" title="Investment appraisal" inputs={{ ciPrincipal, ciRate, ciYears, npvRate, npvFlows, irrFlows, emiPrincipal, emiRate, emiMonths }} result={{ futureValue: ciResult?.futureValue ?? null, npv: npvResult, irrPct: irrResult, emi: emiResult?.emi ?? null }} onSaved={onSaved} />
        )}
      </Card>
      <EmiCalculator />
      <DepreciationCalculator />
    </div>
  );
}

/* ---------- Page ---------- */

type TabId =
  | "extractor"
  | "forecasting"
  | "reports"
  | "reconciliation"
  | "research"
  | "risk"
  | "scenarios"
  | "cashflow"
  | "kpis"
  | "chatbot"
  | "investment";

const TABS: { id: TabId; label: string }[] = [
  { id: "extractor", label: "Data Extractor" },
  { id: "forecasting", label: "Forecasting" },
  { id: "reports", label: "Report Generator" },
  { id: "reconciliation", label: "Reconciliation" },
  { id: "research", label: "Research Assistant" },
  { id: "risk", label: "Risk Assessment" },
  { id: "scenarios", label: "Scenario Analysis" },
  { id: "cashflow", label: "Cash Flow" },
  { id: "kpis", label: "KPI Dashboard" },
  { id: "chatbot", label: "Data Chatbot" },
  { id: "investment", label: "Investment & Loans" },
];

const EMPTY_KPI_VALUES: Record<keyof KpiInput, string> = {
  revenue: "",
  cogs: "",
  operatingExpenses: "",
  netIncome: "",
  totalAssets: "",
  totalEquity: "",
  totalLiabilities: "",
  currentAssets: "",
  currentLiabilities: "",
  inventory: "",
  cash: "",
  totalDebt: "",
  interestExpense: "",
  ebit: "",
  inventoryTurnoverDenominator: "",
  receivables: "",
  creditSales: "",
  priorRevenue: "",
  priorNetIncome: "",
};

export default function FinancePage() {
  const [active, setActive] = useState<TabId>("extractor");
  const [kpiValues, setKpiValues] = useState<Record<keyof KpiInput, string>>(EMPTY_KPI_VALUES);
  const [savedCount, setSavedCount] = useState(0);

  useEffect(() => {
    setSavedCount(getCalculations().length);
  }, []);

  const refreshSavedCount = () => setSavedCount(getCalculations().length);
  const updateKpi = (key: keyof KpiInput, value: string) =>
    setKpiValues((prev) => ({ ...prev, [key]: value }));

  return (
    <main className="mx-auto max-w-5xl px-4 py-10">
      <header className="rounded-2xl border border-slate-200 border-l-4 border-l-[#1d4e79] bg-white p-6 shadow-[0_4px_20px_rgba(10,10,15,0.07)]">
        <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#1d4e79]">LedgerCore AI · Finance Workspace</p>
        <h1 className="mt-2 text-3xl font-extrabold text-[#0a0a0f] dark:text-slate-100">Finance Workspace</h1>
        <p className="mt-2 max-w-2xl text-slate-600">
          Ten working finance tools. Every figure comes from what you enter or paste — LedgerCore AI never invents prices, rates, or market data.
          Saved calculations this session: {savedCount}.
        </p>
      </header>

      <nav className="mt-6 flex flex-wrap gap-2" aria-label="Finance tools">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActive(t.id)}
            className={active === t.id ? "rounded-full bg-blue-700 px-4 py-2 text-sm font-semibold text-white" : "rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-100"}
          >
            {t.label}
          </button>
        ))}
      </nav>

      <div className="mt-6">
        {active === "extractor" && <ExtractorTool onSaved={refreshSavedCount} />}
        {active === "forecasting" && <ForecastingTool onSaved={refreshSavedCount} />}
        {active === "reports" && <ReportTool onSaved={refreshSavedCount} />}
        {active === "reconciliation" && <ReconTool onSaved={refreshSavedCount} />}
        {active === "research" && <ResearchTool onSaved={refreshSavedCount} />}
        {active === "risk" && <RiskTool onSaved={refreshSavedCount} />}
        {active === "scenarios" && <ScenarioTool onSaved={refreshSavedCount} />}
        {active === "cashflow" && <CashFlowTool onSaved={refreshSavedCount} />}
        {active === "kpis" && <KpiTool values={kpiValues} onChange={updateKpi} onSaved={refreshSavedCount} />}
        {active === "chatbot" && <ChatbotTool kpiValues={kpiValues} onKpiChange={updateKpi} onSaved={refreshSavedCount} />}
        {active === "investment" && <InvestmentTool onSaved={refreshSavedCount} />}
      </div>
    </main>
  );
}
