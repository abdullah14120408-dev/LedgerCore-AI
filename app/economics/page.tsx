"use client";
import { useState } from "react";
import type { ChangeEvent } from "react";
import { Card, Field, Num, Result, ErrorBox, Note, btnCls, btnGhostCls, inputCls, fmt } from "../../components/ui";
import { linearRegressionForecast, movingAverage, exponentialSmoothing, round2 } from "../../lib/formulas";
import { saveCalculation, addReport, logActivity } from "../../lib/store";
import { summariseText } from "../../lib/ai-engine";
import DocumentUpload from "../../components/DocumentUpload";
import ExportBar from "../../components/ExportBar";
import AiInsights from "../../components/AiInsights";
import { flattenToRows } from "../../lib/export";
import { extractedToText } from "../../lib/extract-document";
import { extractNumberSeries, parseLooseNumber, parseNumberList } from "../../lib/extract-values";
import { normaliseTxnDate } from "../../lib/transactions";
import { parseDelimitedText } from "../../lib/delimited";

/** Numeric values from an extraction, in document order. */
function numbersFromExtraction(r: { text?: string; rows?: string[][] }): string | null {
  const vals = extractNumberSeries(r);
  return vals.length ? vals.join(", ") : null;
}

type TabId = "cleaning" | "forecasting" | "research" | "comparison" | "models";
type Row = Record<string, string>;
type CompareRow = { country: string; indicator: string; value: string; unit: string; currency: string; baseYear: string; period: string; pppFactor?: string };
type ModelRun = { id: string; datasetName: string; version: string; method: string; parameters: Record<string, unknown>; mape: string; createdAt: string; history: { timestamp: string; parameters: Record<string, unknown> }[] };

const TABS: { id: TabId; label: string }[] = [
  { id: "cleaning", label: "Data Collection & Cleaning" },
  { id: "forecasting", label: "Economic Forecasting" },
  { id: "research", label: "Research & Report Generator" },
  { id: "comparison", label: "International Comparison" },
  { id: "models", label: "Reproducibility & Models" },
];

function downloadJson(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

function parseCsvText(text: string): { headers: string[]; rows: Row[] } {
  const parsed = parseDelimitedText(text);
  if (parsed.length < 2) throw new Error("CSV needs a header row and at least one data row.");
  const headers = parsed[0].map((h) => h.trim());
  const rows = parsed.slice(1).map((cells) => {
    const row: Row = {};
    headers.forEach((h, i) => { row[h] = (cells[i] ?? "").trim(); });
    return row;
  });
  return { headers, rows };
}

function loadModels(): ModelRun[] {
  try { return JSON.parse(localStorage.getItem("lc.models") ?? "[]") as ModelRun[]; } catch { return []; }
}

export default function EconomicsPage() {
  const [lastSaved, setLastSaved] = useState<{ title: string; inputs: Record<string, unknown>; result: Record<string, unknown> | string } | null>(null);
  const saveCalc = (c: { tool: string; workspace: string; title: string; inputs: Record<string, unknown>; result: Record<string, unknown> | string }) => {
    saveCalculation(c);
    setLastSaved({ title: c.title, inputs: c.inputs, result: c.result });
  };
  const [tab, setTab] = useState<TabId>("cleaning");

  /* --- 1. Data Collection & Cleaning --- */
  const [pasteText, setPasteText] = useState("");
  const [originalText, setOriginalText] = useState("");
  const [cleanError, setCleanError] = useState("");
  const [cleanSaved, setCleanSaved] = useState("");
  const [quality, setQuality] = useState<{ rows: number; cols: number; missing: number; duplicates: number; outliers: string[]; log: string[]; headers: string[]; preview: Row[] } | null>(null);

  function analyseText(text: string) {
    setCleanError(""); setCleanSaved("");
    try {
      const trimmed = text.trim();
      if (!trimmed) throw new Error("No data supplied — paste CSV or upload a file first.");
      setOriginalText(text);
      let headers: string[] = []; let rows: Row[] = [];
      if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
        const parsed: unknown = JSON.parse(trimmed);
        const arr = Array.isArray(parsed) ? parsed : [parsed];
        if (!arr.length) throw new Error("JSON contains no records.");
        headers = Array.from(new Set(arr.flatMap((r) => (r && typeof r === "object" ? Object.keys(r as Row) : []))));
        rows = arr.map((r) => {
          const row: Row = {};
          headers.forEach((h) => { const v = (r as Row)[h]; row[h] = v === undefined || v === null ? "" : String(v); });
          return row;
        });
      } else {
        const parsed = parseCsvText(trimmed);
        headers = parsed.headers; rows = parsed.rows;
      }
      const log: string[] = [`Parsed ${rows.length} rows and ${headers.length} columns. Original text preserved unchanged.`];
      let missing = 0;
      const seen = new Set<string>(); let duplicates = 0;
      const outliers: string[] = [];
      rows.forEach((row) => {
        const key = JSON.stringify(row);
        if (seen.has(key)) duplicates += 1; else seen.add(key);
        headers.forEach((h) => {
          const v = row[h];
          if (v === "") { missing += 1; return; }
          const iso = normaliseTxnDate(v);
          if (iso) {
            if (iso !== v) log.push(`Standardised date "${v}" in column "${h}" to ISO ${iso}.`);
            row[h] = iso;
          }
        });
      });
      headers.forEach((h) => {
        const nums = rows.map((r) => parseLooseNumber(r[h])).filter((n): n is number => n !== null);
        if (nums.length < 3) return;
        const mean = nums.reduce((a, b) => a + b, 0) / nums.length;
        const sd = Math.sqrt(nums.reduce((a, b) => a + (b - mean) ** 2, 0) / nums.length);
        if (sd === 0) return;
        rows.forEach((r, i) => {
          const n = parseLooseNumber(r[h]) ?? NaN;
          if (r[h] !== "" && Number.isFinite(n) && Math.abs(n - mean) > 3 * sd) outliers.push(`Row ${i + 1}, ${h}: ${n} (mean ${round2(mean)}, SD ${round2(sd)})`);
        });
      });
      if (missing) log.push(`${missing} missing value(s) detected (empty cells).`);
      if (duplicates) log.push(`${duplicates} duplicate row(s) detected.`);
      if (outliers.length) log.push(`${outliers.length} outlier(s) detected (more than 3 standard deviations from the mean).`);
      if (!missing && !duplicates && !outliers.length) log.push("No missing values, duplicates or outliers detected.");
      setQuality({ rows: rows.length, cols: headers.length, missing, duplicates, outliers, log, headers, preview: rows.slice(0, 5) });
    } catch (e) {
      setQuality(null);
      setCleanError(e instanceof Error ? e.message : "Could not parse the supplied data.");
    }
  }

  function onCleanFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => analyseText(String(reader.result ?? ""));
    reader.onerror = () => setCleanError("Could not read that file.");
    reader.readAsText(file);
  }

  function saveQualityReport() {
    if (!quality) return;
    saveCalc({
      tool: "Data Quality Report", workspace: "economics", title: "Data quality report",
      inputs: { rows: quality.rows, columns: quality.cols },
      result: { missingValues: quality.missing, duplicates: quality.duplicates, outliers: quality.outliers, transformationLog: quality.log },
    });
    setCleanSaved("Data-quality report saved to Reports.");
  }

  /* --- 2. Economic Forecasting --- */
  const [fcValues, setFcValues] = useState("100, 110, 105, 120, 130, 125, 140");
  const [fcMethod, setFcMethod] = useState<"moving-average" | "exponential-smoothing" | "linear-regression">("linear-regression");
  const [fcWindow, setFcWindow] = useState("3");
  const [fcAlpha, setFcAlpha] = useState("0.3");
  const [fcError, setFcError] = useState("");
  const [fcResult, setFcResult] = useState<{ forecast: number[]; mape: number | null; note: string } | null>(null);

  function runForecast() {
    setFcError(""); setFcResult(null);
    try {
      const values = parseNumberList(fcValues);
      if (values.length < 3 || values.some((v) => !Number.isFinite(v))) throw new Error("Enter at least 3 valid comma-separated numbers.");
      if (fcMethod === "linear-regression") {
        const r = linearRegressionForecast(values, 3);
        setFcResult({ forecast: r.forecast, mape: r.mape, note: r.note });
      } else if (fcMethod === "moving-average") {
        const window = parseLooseNumber(fcWindow) ?? NaN;
        if (!Number.isInteger(window) || window < 1) throw new Error("Window must be a whole number of 1 or more.");
        const ma = movingAverage(values, window);
        const last = ma[ma.length - 1];
        setFcResult({ forecast: [last, last, last], mape: null, note: `Moving average (window ${window}) over ${values.length} points. Forecast repeats the last moving-average value. No MAPE is shown for this method — use linear regression for a train/test MAPE.` });
      } else {
        const alpha = parseLooseNumber(fcAlpha) ?? NaN;
        const smoothed = exponentialSmoothing(values, alpha);
        const last = smoothed[smoothed.length - 1];
        setFcResult({ forecast: [last, last, last], mape: null, note: `Exponential smoothing (alpha ${alpha}) over ${values.length} points. Forecast repeats the last smoothed value. No MAPE is shown for this method — use linear regression for a train/test MAPE.` });
      }
    } catch (e) { setFcError(e instanceof Error ? e.message : "Forecast failed."); }
  }

  function saveForecast() {
    if (!fcResult) return;
    saveCalc({
      tool: "Economic Forecasting", workspace: "economics", title: `Forecast (${fcMethod})`,
      inputs: { values: fcValues, method: fcMethod, window: fcWindow, alpha: fcAlpha },
      result: { forecastNext3: fcResult.forecast, mape: fcResult.mape, note: fcResult.note },
    });
  }

  /* --- 3. Research & Report Generator --- */
  const [resTitle, setResTitle] = useState("");
  const [resQuestion, setResQuestion] = useState("");
  const [resSource, setResSource] = useState("");
  const [resError, setResError] = useState("");
  const [resSaved, setResSaved] = useState("");
  const [resReport, setResReport] = useState<{ summary: string; structured: string } | null>(null);

  function onResearchFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setResSource(String(reader.result ?? ""));
    reader.onerror = () => setResError("Could not read that file.");
    reader.readAsText(file);
  }

  function generateResearch() {
    setResError(""); setResSaved("");
    if (!resTitle.trim() || !resQuestion.trim()) { setResError("Enter a project title and a research question first."); return; }
    if (!resSource.trim()) { setResError("Paste or upload source text first. Reports are built only from text you supply."); return; }
    const s = summariseText(resSource, 5);
    const structured = [
      `Question: ${resQuestion}`,
      `Method: Extractive summary of the source text supplied by the user. No external papers, authors or statistics were added.`,
      `Findings: ${s.summary}`,
      `Limitations: Findings cover only the supplied text. Nothing beyond it was checked or cited.`,
      `Sources: User-supplied source text only.`,
    ].join("\n\n");
    setResReport({ summary: s.summary, structured });
  }

  function saveResearch() {
    if (!resReport || !resTitle.trim()) return;
    addReport({ title: resTitle.trim(), kind: "economics-research", summary: resReport.structured });
    setResSaved("Research report saved to Reports.");
  }

  /* --- 4. International Comparison --- */
  const [cmpRows, setCmpRows] = useState<CompareRow[]>([]);
  const [cmpForm, setCmpForm] = useState<CompareRow>({ country: "", indicator: "", value: "", unit: "", currency: "", baseYear: "", period: "", pppFactor: "" });
  const [pppOn, setPppOn] = useState(false);
  const [pppFactor, setPppFactor] = useState("1");
  const [cmpError, setCmpError] = useState("");

  function addCompareRow() {
    setCmpError("");
    if (!cmpForm.country.trim() || !cmpForm.indicator.trim() || !cmpForm.value.trim() || !cmpForm.unit.trim() || !cmpForm.currency.trim() || !cmpForm.baseYear.trim() || !cmpForm.period.trim()) {
      setCmpError("Fill in every field for a comparison row."); return;
    }
    if (parseLooseNumber(cmpForm.value) === null) { setCmpError("Value must be a number."); return; }
    setCmpRows((prev) => [...prev, cmpForm]);
    setCmpForm({ country: "", indicator: "", value: "", unit: "", currency: "", baseYear: "", period: "", pppFactor: "" });
  }

  function comparisonIssues(): string[] {
    if (cmpRows.length < 2) return [];
    const issues: string[] = [];
    const check = (label: string, get: (r: CompareRow) => string) => {
      const vals = Array.from(new Set(cmpRows.map(get)));
      if (vals.length > 1) issues.push(`${label} mismatch: ${vals.join(" vs ")} — all rows must share the same ${label.toLowerCase()} before comparing.`);
    };
    check("Unit", (r) => r.unit);
    check("Currency", (r) => r.currency);
    check("Base year", (r) => r.baseYear);
    check("Indicator", (r) => r.indicator);
    return issues;
  }
  const cmpIssues = comparisonIssues();
  const cmpFactor = parseLooseNumber(pppFactor) ?? NaN;
  const cmpSorted = [...cmpRows]
    .map((r) => {
      const own = r.pppFactor ? parseLooseNumber(r.pppFactor) : null;
      const factor = own !== null && own > 0 ? own : cmpFactor;
      return { ...r, adjusted: pppOn && Number.isFinite(factor) ? round2((parseLooseNumber(r.value) ?? 0) * factor) : (parseLooseNumber(r.value) ?? 0) };
    })
    .sort((a, b) => b.adjusted - a.adjusted);

  /* --- 5. Reproducibility & Model Management --- */
  const [modelName, setModelName] = useState("");
  const [modelVersion, setModelVersion] = useState("1.0");
  const [modelMethod, setModelMethod] = useState("linear-regression");
  const [modelParams, setModelParams] = useState('{"periodsAhead": 3}');
  const [modelMape, setModelMape] = useState("");
  const [modelError, setModelError] = useState("");
  const [models, setModels] = useState<ModelRun[]>(() => loadModels());
  const [rerunValues, setRerunValues] = useState("");
  const [rerunResult, setRerunResult] = useState("");

  function saveModel() {
    setModelError("");
    try {
      if (!modelName.trim()) throw new Error("Enter a dataset name.");
      const params = JSON.parse(modelParams) as Record<string, unknown>;
      const run: ModelRun = {
        id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
        datasetName: modelName.trim(), version: modelVersion.trim() || "1.0", method: modelMethod,
        parameters: params, mape: modelMape.trim() || "Not recorded",
        createdAt: new Date().toISOString(),
        history: [{ timestamp: new Date().toISOString(), parameters: params }],
      };
      const all = [run, ...loadModels()];
      localStorage.setItem("lc.models", JSON.stringify(all));
      setModels(all);
      logActivity(`Model run saved: ${run.datasetName} v${run.version}`);
    } catch (e) { setModelError(e instanceof Error ? e.message : "Could not save the model run. Check the parameters JSON."); }
  }

  function rerunModel(run: ModelRun) {
    setModelError(""); setRerunResult("");
    try {
      const values = parseNumberList(rerunValues);
      if (values.length < 3 || values.some((v) => !Number.isFinite(v))) throw new Error("Enter at least 3 valid comma-separated values to re-run on.");
      let forecast: number[];
      if (run.method === "linear-regression") {
        const periods = typeof run.parameters.periodsAhead === "number" ? run.parameters.periodsAhead : 3;
        forecast = linearRegressionForecast(values, periods).forecast;
      } else if (run.method === "moving-average") {
        const window = typeof run.parameters.window === "number" ? run.parameters.window : 3;
        const ma = movingAverage(values, window);
        forecast = [ma[ma.length - 1], ma[ma.length - 1], ma[ma.length - 1]];
      } else {
        const alpha = typeof run.parameters.alpha === "number" ? run.parameters.alpha : 0.3;
        const sm = exponentialSmoothing(values, alpha);
        forecast = [sm[sm.length - 1], sm[sm.length - 1], sm[sm.length - 1]];
      }
      const updated = models.map((m) => m.id === run.id ? { ...m, history: [...m.history, { timestamp: new Date().toISOString(), parameters: run.parameters }] } : m);
      localStorage.setItem("lc.models", JSON.stringify(updated));
      setModels(updated);
      setRerunResult(`Re-ran ${run.datasetName} v${run.version} (${run.method}) on new values. Forecast: ${forecast.map((f) => fmt(f)).join(", ")}. Run recorded in execution history.`);
    } catch (e) { setModelError(e instanceof Error ? e.message : "Re-run failed."); }
  }

  return (
    <main className="mx-auto max-w-4xl space-y-6 p-6">
      <div className="rounded-2xl border border-slate-200 border-l-4 border-l-[#4c1d95] bg-white p-6 shadow-[0_4px_20px_rgba(10,10,15,0.07)]">
        <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#4c1d95]">LedgerCore AI · Economics Workspace</p>
        <h1 className="mt-2 text-3xl font-extrabold text-[#0a0a0f] dark:text-slate-100">Economics</h1>
        <p className="mt-1 text-sm text-slate-600">Clean data, forecast indicators, write research from your own sources, compare countries on a like-for-like basis, and keep model runs reproducible. No statistics are invented here — every number comes from data you supply.</p>
      </div>
      <div className="flex flex-wrap gap-2" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)} className={tab === t.id ? btnCls : btnGhostCls}>{t.label}</button>
        ))}
      </div>
      {lastSaved && (
        <div className="rounded-lg bg-green-50 px-3 py-2 dark:bg-green-950/40">
          <p className="text-sm text-green-700 dark:text-green-300">Saved: {lastSaved.title} — see Reports &amp; Saved History.</p>
          <ExportBar title={lastSaved.title} rows={[...flattenToRows(lastSaved.inputs, "Input"), ...flattenToRows(lastSaved.result, "Result")]} />
          <AiInsights tool={lastSaved.title} workspace="Economics" inputs={lastSaved.inputs} result={lastSaved.result} />
        </div>
      )}

      {tab === "cleaning" && (
        <Card title="Data Collection & Cleaning" desc="Upload a CSV or JSON file, or paste CSV below. The original text is preserved; dates are standardised to ISO format.">
          <div className="space-y-4">
            <DocumentUpload sample="economics" onExtracted={(r) => { const t = extractedToText(r); setPasteText(t); analyseText(t); }} />
            <Field label="Upload CSV or JSON file">
              <input className={inputCls} type="file" accept=".csv,.json,text/csv,application/json" onChange={onCleanFile} />
            </Field>
            <Field label="Or paste CSV text">
              <textarea className={inputCls} rows={6} value={pasteText} onChange={(e) => setPasteText(e.target.value)} placeholder={"date,gdp\n2024-01-01,100\n2024-02-01,110"} />
            </Field>
            <button className={btnCls} onClick={() => analyseText(pasteText)}>Analyse data</button>
            <ErrorBox msg={cleanError} />
            {originalText && <Note>Original text preserved ({originalText.length} characters). Cleaning never overwrites it.</Note>}
            {quality && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <Result label="Rows" value={String(quality.rows)} />
                  <Result label="Columns" value={String(quality.cols)} />
                  <Result label="Missing values" value={String(quality.missing)} />
                  <Result label="Duplicates" value={String(quality.duplicates)} />
                </div>
                {quality.outliers.length > 0 && (
                  <div><p className="text-sm font-medium">Outliers (&gt; 3 SD from mean)</p><ul className="mt-1 list-disc pl-5 text-sm">{quality.outliers.map((o) => <li key={o}>{o}</li>)}</ul></div>
                )}
                <div><p className="text-sm font-medium">Transformation log</p><ul className="mt-1 list-disc pl-5 text-sm">{quality.log.map((l) => <li key={l}>{l}</li>)}</ul></div>
                <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr>{quality.headers.map((h) => <th key={h} className="border-b px-2 py-1 text-left">{h}</th>)}</tr></thead><tbody>{quality.preview.map((r, i) => <tr key={i}>{quality.headers.map((h) => <td key={h} className="border-b px-2 py-1">{r[h]}</td>)}</tr>)}</tbody></table></div>
                <button className={btnCls} onClick={saveQualityReport}>Save data-quality report</button>
                {cleanSaved && <p className="text-sm text-green-700">{cleanSaved}</p>}
              </div>
            )}
          </div>
        </Card>
      )}

      {tab === "forecasting" && (
        <Card title="Economic Forecasting" desc="Forecast the next 3 periods from indicator values you enter.">
          <div className="space-y-4">
            <DocumentUpload sample="economics" onExtracted={(r) => { const n = numbersFromExtraction(r); if (n) setFcValues(n); }} />
            <Field label="Indicator values (comma-separated, oldest first)">
              <input className={inputCls} value={fcValues} onChange={(e) => setFcValues(e.target.value)} />
            </Field>
            <Field label="Method">
              <select className={inputCls} value={fcMethod} onChange={(e) => setFcMethod(e.target.value as typeof fcMethod)}>
                <option value="moving-average">Moving average</option>
                <option value="exponential-smoothing">Exponential smoothing</option>
                <option value="linear-regression">Linear regression</option>
              </select>
            </Field>
            {fcMethod === "moving-average" && <Num label="Window" value={fcWindow} onChange={setFcWindow} />}
            {fcMethod === "exponential-smoothing" && <Num label="Alpha (0–1)" value={fcAlpha} onChange={setFcAlpha} step="0.1" />}
            <button className={btnCls} onClick={runForecast}>Forecast next 3 periods</button>
            <ErrorBox msg={fcError} />
            {fcResult && (
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-3">
                  {fcResult.forecast.map((f, i) => <Result key={i} label={`Period +${i + 1}`} value={fmt(f)} />)}
                </div>
                {fcResult.mape !== null && <Result label="MAPE (held-out test)" value={`${fmt(fcResult.mape)}%`} />}
                <Note>{fcResult.note}</Note>
                <button className={btnGhostCls} onClick={saveForecast}>Save forecast</button>
              </div>
            )}
          </div>
        </Card>
      )}

      {tab === "research" && (
        <Card title="Research & Report Generator" desc="Build a structured report only from source text you supply. LedgerCore AI never invents papers, authors or statistics.">
          <div className="space-y-4">
            <DocumentUpload sample="economics" onExtracted={(r) => setResSource(extractedToText(r))} />
            <Field label="Project title"><input className={inputCls} value={resTitle} onChange={(e) => setResTitle(e.target.value)} /></Field>
            <Field label="Research question"><input className={inputCls} value={resQuestion} onChange={(e) => setResQuestion(e.target.value)} /></Field>
            <Field label="Upload source text file">
              <input className={inputCls} type="file" accept=".txt,.csv,.md" onChange={onResearchFile} />
            </Field>
            <Field label="Source text (paste here)">
              <textarea className={inputCls} rows={8} value={resSource} onChange={(e) => setResSource(e.target.value)} placeholder="Paste the source material this report must be based on." />
            </Field>
            <button className={btnCls} onClick={generateResearch}>Generate report</button>
            <ErrorBox msg={resError} />
            {resReport && (
              <div className="space-y-3">
                <p className="whitespace-pre-wrap rounded-xl bg-slate-100 p-4 text-sm">{resReport.structured}</p>
                <button className={btnCls} onClick={saveResearch}>Save report</button>
                {resSaved && <p className="text-sm text-green-700">{resSaved}</p>}
              </div>
            )}
          </div>
        </Card>
      )}

      {tab === "comparison" && (
        <Card title="International Comparison" desc="Add one row per country. Rows are only compared when unit, currency, base year and indicator match.">
          <div className="space-y-4">
            <DocumentUpload sample="economics" label="Upload a comparison table (country, indicator, value, unit, currency, base year, period)" onExtracted={(r) => {
              const rows = (r.rows ?? []).filter((row) => row.some((c) => String(c ?? "").trim()));
              if (rows.length < 2) { setCmpError("No comparison table found in that document. Expected a header row plus one row per country."); return; }
              const header = rows[0].map((c) => String(c ?? "").trim().toLowerCase());
              const idx = (names: string[]) => header.findIndex((h) => names.some((n) => h.includes(n)));
              const ci = idx(["country"]), ii = idx(["indicator"]), vi = idx(["value"]), ui = idx(["unit"]), cui = idx(["currency"]), bi = idx(["base"]), pi = idx(["period", "year"]), fi = idx(["ppp", "factor"]);
              if (ci < 0 || vi < 0) { setCmpError("That table needs at least Country and Value columns."); return; }
              const cell = (row: string[], i: number) => (i >= 0 ? String(row[i] ?? "").trim() : "");
              const parsed: CompareRow[] = rows.slice(1)
                .filter((row) => cell(row, ci) && parseLooseNumber(cell(row, vi)) !== null)
                .map((row) => ({
                  country: cell(row, ci), indicator: cell(row, ii), value: cell(row, vi),
                  unit: cell(row, ui), currency: cell(row, cui), baseYear: cell(row, bi),
                  period: cell(row, pi), pppFactor: cell(row, fi),
                }));
              if (!parsed.length) { setCmpError("No country rows with numeric values found in that document."); return; }
              setCmpError("");
              setCmpRows((prev) => [...prev, ...parsed]);
            }} />
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Field label="Country"><input className={inputCls} value={cmpForm.country} onChange={(e) => setCmpForm({ ...cmpForm, country: e.target.value })} /></Field>
              <Field label="Indicator"><input className={inputCls} value={cmpForm.indicator} onChange={(e) => setCmpForm({ ...cmpForm, indicator: e.target.value })} placeholder="e.g. GDP" /></Field>
              <Field label="Value"><input className={inputCls} value={cmpForm.value} onChange={(e) => setCmpForm({ ...cmpForm, value: e.target.value })} /></Field>
              <Field label="Unit"><input className={inputCls} value={cmpForm.unit} onChange={(e) => setCmpForm({ ...cmpForm, unit: e.target.value })} placeholder="e.g. USD billion" /></Field>
              <Field label="Currency"><input className={inputCls} value={cmpForm.currency} onChange={(e) => setCmpForm({ ...cmpForm, currency: e.target.value })} placeholder="e.g. USD" /></Field>
              <Field label="Base year"><input className={inputCls} value={cmpForm.baseYear} onChange={(e) => setCmpForm({ ...cmpForm, baseYear: e.target.value })} placeholder="e.g. 2020" /></Field>
              <Field label="Period"><input className={inputCls} value={cmpForm.period} onChange={(e) => setCmpForm({ ...cmpForm, period: e.target.value })} placeholder="e.g. 2024" /></Field>
              <Field label="PPP factor for this country (optional)"><input className={inputCls} value={cmpForm.pppFactor ?? ""} onChange={(e) => setCmpForm({ ...cmpForm, pppFactor: e.target.value })} placeholder="e.g. 0.42" /></Field>
            </div>
            <button className={btnCls} onClick={addCompareRow}>Add row</button>
            <ErrorBox msg={cmpError} />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={pppOn} onChange={(e) => setPppOn(e.target.checked)} />
              Apply PPP adjustment (per-country factor from each row, else the shared factor below — user-supplied, never fetched or assumed)
            </label>
            {pppOn && <Num label="PPP adjustment factor (you supply this)" value={pppFactor} onChange={setPppFactor} step="0.01" />}
            {cmpIssues.length > 0 && (
              <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                <p className="font-semibold">Cannot compare — mismatches found:</p>
                <ul className="list-disc pl-5">{cmpIssues.map((i) => <li key={i}>{i}</li>)}</ul>
              </div>
            )}
            {cmpRows.length > 0 && cmpIssues.length === 0 && (
              <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><th className="border-b px-2 py-1 text-left">Country</th><th className="border-b px-2 py-1 text-left">Indicator</th><th className="border-b px-2 py-1 text-left">Value</th>{pppOn && <th className="border-b px-2 py-1 text-left">PPP-adjusted</th>}<th className="border-b px-2 py-1 text-left">Unit</th><th className="border-b px-2 py-1 text-left">Currency</th><th className="border-b px-2 py-1 text-left">Base year</th><th className="border-b px-2 py-1 text-left">Period</th></tr></thead><tbody>{cmpSorted.map((r, i) => <tr key={`${r.country}-${i}`}><td className="border-b px-2 py-1">{r.country}</td><td className="border-b px-2 py-1">{r.indicator}</td><td className="border-b px-2 py-1">{fmt(parseLooseNumber(r.value) ?? 0)}</td>{pppOn && <td className="border-b px-2 py-1">{fmt(r.adjusted)}</td>}<td className="border-b px-2 py-1">{r.unit}</td><td className="border-b px-2 py-1">{r.currency}</td><td className="border-b px-2 py-1">{r.baseYear}</td><td className="border-b px-2 py-1">{r.period}</td></tr>)}</tbody></table><p className="mt-2 text-xs text-slate-500">Sorted by value (PPP-adjusted value when the PPP toggle is on), highest first.</p></div>
            )}
            {cmpRows.length === 0 && <Note>Add at least two rows to compare countries.</Note>}
          </div>
        </Card>
      )}

      {tab === "models" && (
        <Card title="Reproducibility & Model Management" desc="Save a model run with its exact parameters, re-run it on new values, and export it as JSON. Runs are stored locally under lc.models.">
          <div className="space-y-4">
            <DocumentUpload sample="economics" label="Upload data to extract values for a re-run" onExtracted={(r) => { const n = numbersFromExtraction(r); if (n) setRerunValues(n); }} />
            <Field label="Dataset name"><input className={inputCls} value={modelName} onChange={(e) => setModelName(e.target.value)} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Version"><input className={inputCls} value={modelVersion} onChange={(e) => setModelVersion(e.target.value)} /></Field>
              <Field label="Method">
                <select className={inputCls} value={modelMethod} onChange={(e) => setModelMethod(e.target.value)}>
                  <option value="linear-regression">Linear regression</option>
                  <option value="moving-average">Moving average</option>
                  <option value="exponential-smoothing">Exponential smoothing</option>
                </select>
              </Field>
            </div>
            <Field label="Parameters (JSON)"><textarea className={inputCls} rows={3} value={modelParams} onChange={(e) => setModelParams(e.target.value)} /></Field>
            <Field label="MAPE (optional, % — from a real run only)"><input className={inputCls} value={modelMape} onChange={(e) => setModelMape(e.target.value)} /></Field>
            <button className={btnCls} onClick={saveModel}>Save model run</button>
            <ErrorBox msg={modelError} />
            <Field label="New values to re-run a saved model on (comma-separated)">
              <input className={inputCls} value={rerunValues} onChange={(e) => setRerunValues(e.target.value)} placeholder="100, 110, 105, 120, 130" />
            </Field>
            {rerunResult && <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">{rerunResult}</p>}
            {models.length === 0 ? (
              <Note>No model runs saved yet. Save a run above to start its execution history.</Note>
            ) : (
              <ul className="space-y-3">
                {models.map((m) => (
                  <li key={m.id} className="rounded-xl border border-slate-200 p-4">
                    <p className="font-semibold">{m.datasetName} <span className="font-normal text-slate-500">v{m.version} · {m.method} · MAPE {m.mape}</span></p>
                    <p className="text-xs text-slate-500">Saved {new Date(m.createdAt).toLocaleString()}</p>
                    <p className="mt-1 text-sm">Parameters: <code className="rounded bg-slate-100 px-1">{JSON.stringify(m.parameters)}</code></p>
                    <p className="mt-1 text-sm">Execution history ({m.history.length} run(s)):</p>
                    <ul className="list-disc pl-5 text-xs text-slate-600">{m.history.map((h, i) => <li key={i}>{new Date(h.timestamp).toLocaleString()} — {JSON.stringify(h.parameters)}</li>)}</ul>
                    <div className="mt-3 flex gap-2">
                      <button className={btnGhostCls} onClick={() => rerunModel(m)}>Re-run on new values</button>
                      <button className={btnGhostCls} onClick={() => downloadJson(`${m.datasetName}-v${m.version}.json`, m)}>Export JSON</button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      )}
    </main>
  );
}
