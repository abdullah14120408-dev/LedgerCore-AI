"use client";

import { useEffect, useState } from "react";
import { Card, Field, Num, Result, ErrorBox, Note, btnCls, btnGhostCls, inputCls, fmt } from "../../components/ui";
import {
  categorizeTransaction,
  matchTransactions,
  invoiceTotals,
  validateAccountingEquation,
  computeTax,
  round2,
} from "../../lib/formulas";
import type { Txn, TaxBracket } from "../../lib/formulas";
import { saveCalculation, getClients, saveClients } from "../../lib/store";
import type { ClientProfile } from "../../lib/store";
import DocumentUpload from "../../components/DocumentUpload";
import ExportBar from "../../components/ExportBar";
import AiInsights from "../../components/AiInsights";
import { detectAnomalies } from "../../lib/ai-insights";
import { flattenToRows } from "../../lib/export";
import { extractedToText } from "../../lib/extract-document";
import { extractNamedValues, extractTaxBrackets, parseLooseNumber, FINANCIAL_ALIASES } from "../../lib/extract-values";
import { parseTransactionLines, normaliseTxnDate } from "../../lib/transactions";
import BankReconCaseSection, { type BankReconCaseInput } from "../../components/BankReconCase";
import { parseBankReconciliationCase, isBankReconCase } from "../../lib/bank-reconciliation";

const TOOLS = [
  { id: "categorise", label: "Transaction Categorisation" },
  { id: "reconciliation", label: "Bank Reconciliation" },
  { id: "invoice", label: "Invoice Processing" },
  { id: "close", label: "Month-End Closing" },
  { id: "statements", label: "Financial Statements" },
  { id: "tax", label: "Tax Preparation" },
  { id: "audit", label: "Audit Assistant" },
  { id: "clients", label: "Client Documents" },
] as const;
type ToolId = (typeof TOOLS)[number]["id"];

const CLOSE_TASKS = [
  "Bank reconciliation reviewed",
  "Accounts receivable / payable reviewed",
  "Accruals checked",
  "Missing documents listed",
  "Financial statements reviewed",
];
const CLOSE_KEY = "lc.closeChecklist";
const INVOICE_KEY = "lc.invoiceNumbers";

type CatRow = { txn: Txn; category: string; confidence: "high" | "medium" | "low"; rule: string; duplicate: boolean };
type InvoiceLine = { desc: string; qty: string; unitPrice: string; taxPct: string };

function parseTxnLines(text: string): { txns: Txn[]; errors: string[] } {
  return parseTransactionLines(text, "txn");
}

function findDuplicates(txns: Txn[]): Set<string> {
  const seen = new Map<string, number>();
  const dup = new Set<string>();
  for (const t of txns) {
    const key = `${t.date}|${t.description.toLowerCase()}|${t.amount}`;
    const count = (seen.get(key) ?? 0) + 1;
    seen.set(key, count);
    if (count > 1) dup.add(t.id);
  }
  return dup;
}

export default function AccountingPage() {
  const [tab, setTab] = useState<ToolId>("categorise");
  const [savedMsg, setSavedMsg] = useState("");
  const [lastSaved, setLastSaved] = useState<{ title: string; inputs: Record<string, unknown>; result: Record<string, unknown> | string } | null>(null);

  const save = (tool: string, title: string, inputs: Record<string, unknown>, result: Record<string, unknown> | string) => {
    saveCalculation({ tool, workspace: "Accounting", title, inputs, result });
    setSavedMsg(`Saved: ${title} — see Reports & Saved History.`);
    setLastSaved({ title, inputs, result });
  };

  /* ---------- Tool 1: Transaction Categorisation ---------- */
  const [catText, setCatText] = useState("");
  const [catError, setCatError] = useState("");
  const [catRows, setCatRows] = useState<CatRow[] | null>(null);
  const [ruleKeyword, setRuleKeyword] = useState("");
  const [ruleCategory, setRuleCategory] = useState("");
  const [customRules, setCustomRules] = useState<{ keyword: string; category: string }[]>([]);

  const runCategorise = () => {
    setCatError("");
    const { txns, errors } = parseTxnLines(catText);
    if (errors.length) setCatError(errors.join(" "));
    if (!txns.length) {
      if (!errors.length) setCatError("Paste at least one transaction line (date,description,amount).");
      setCatRows(null);
      return;
    }
    const dups = findDuplicates(txns);
    setCatRows(
      txns.map((txn) => {
        const c = categorizeTransaction(txn.description, txn.amount, customRules);
        return { txn, category: c.category, confidence: c.confidence, rule: c.rule, duplicate: dups.has(txn.id) };
      }),
    );
  };

  /* ---------- Tool 2: Bank Reconciliation ---------- */
  const [bankText, setBankText] = useState("");
  const [booksText, setBooksText] = useState("");
  const [bankBalance, setBankBalance] = useState("");
  const [bookBalance, setBookBalance] = useState("");
  const [reconError, setReconError] = useState("");
  const [recon, setRecon] = useState<ReturnType<typeof matchTransactions> | null>(null);
  const [reconTotals, setReconTotals] = useState<{ adjustedBank: number; adjustedBooks: number } | null>(null);
  const [reconCase, setReconCase] = useState<BankReconCaseInput>(null);

  const runReconcile = () => {
    setReconError("");
    const bank = parseTxnLines(bankText);
    const books = parseTxnLines(booksText);
    const errs = [...bank.errors, ...books.errors];
    if (errs.length) setReconError(errs.join(" "));
    if (!bank.txns.length || !books.txns.length) {
      if (!errs.length) setReconError("Paste transactions for both the bank statement and the books.");
      setRecon(null);
      setReconTotals(null);
      return;
    }
    const res = matchTransactions(bank.txns, books.txns);
    setRecon(res);
    const bb = parseLooseNumber(bankBalance);
    const kb = parseLooseNumber(bookBalance);
    if (bb !== null && kb !== null) {
      // Unmatched book items are timing differences (outstanding / in transit);
      // unmatched bank items are adjustments to the book balance.
      const unmatchedBooksSum = res.unmatchedBooks.reduce((s, t) => s + t.amount, 0);
      const unmatchedBankSum = res.unmatchedBank.reduce((s, t) => s + t.amount, 0);
      setReconTotals({ adjustedBank: round2(bb + unmatchedBooksSum), adjustedBooks: round2(kb + unmatchedBankSum) });
    } else {
      setReconTotals(null);
    }
  };

  /* ---------- Tool 3: Invoice Processing ---------- */
  const [invNumber, setInvNumber] = useState("");
  const [invDate, setInvDate] = useState("");
  const [invLines, setInvLines] = useState<InvoiceLine[]>([{ desc: "", qty: "1", unitPrice: "", taxPct: "0" }]);
  const [invError, setInvError] = useState("");
  const [invResult, setInvResult] = useState<{ subtotal: number; tax: number; total: number; duplicate: boolean; status: string } | null>(null);

  const runInvoice = () => {
    setInvError("");
    if (!invNumber.trim()) {
      setInvError("Enter an invoice number.");
      setInvResult(null);
      return;
    }
    const lines = invLines.map((l) => ({ qty: parseLooseNumber(l.qty) ?? NaN, unitPrice: parseLooseNumber(l.unitPrice) ?? NaN, taxRatePercent: parseLooseNumber(l.taxPct || "0") ?? 0 }));
    if (lines.some((l) => !Number.isFinite(l.qty) || l.qty <= 0 || !Number.isFinite(l.unitPrice) || l.unitPrice < 0)) {
      setInvError("Each line needs a quantity above 0 and a unit price of 0 or more.");
      setInvResult(null);
      return;
    }
    const totals = invoiceTotals(lines);
    // Validate arithmetic independently of the helper.
    const checkSubtotal = round2(lines.reduce((s, l) => s + l.qty * l.unitPrice, 0));
    const checkTax = round2(lines.reduce((s, l) => s + l.qty * l.unitPrice * ((l.taxRatePercent ?? 0) / 100), 0));
    if (checkSubtotal !== totals.subtotal || checkTax !== totals.tax || round2(checkSubtotal + checkTax) !== totals.total) {
      setInvError("Arithmetic mismatch detected — the totals do not reconcile. Review the line items.");
      setInvResult(null);
      return;
    }
    let seen: string[] = [];
    try {
      seen = JSON.parse(localStorage.getItem(INVOICE_KEY) ?? "[]") as string[];
    } catch {
      seen = [];
    }
    const duplicate = seen.includes(invNumber.trim());
    if (!duplicate) {
      try {
        localStorage.setItem(INVOICE_KEY, JSON.stringify([...seen, invNumber.trim()]));
      } catch {
        /* storage unavailable */
      }
    }
    setInvResult({
      ...totals,
      duplicate,
      status: duplicate ? "Duplicate invoice number — needs review" : "Ready for review",
    });
  };

  /* ---------- Tool 4: Month-End Closing ---------- */
  const [checklist, setChecklist] = useState<boolean[]>(CLOSE_TASKS.map(() => false));
  useEffect(() => {
    try {
      const raw = localStorage.getItem(CLOSE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as boolean[];
        if (Array.isArray(saved) && saved.length === CLOSE_TASKS.length) setChecklist(saved);
      }
    } catch {
      /* ignore corrupt checklist */
    }
  }, []);
  const toggleCheck = (i: number) => {
    const next = checklist.map((v, idx) => (idx === i ? !v : v));
    setChecklist(next);
    try {
      localStorage.setItem(CLOSE_KEY, JSON.stringify(next));
    } catch {
      /* storage unavailable */
    }
  };
  const closeDone = checklist.filter(Boolean).length;

  /* ---------- Tool 5: Financial Statements ---------- */
  const [fsRevenue, setFsRevenue] = useState("");
  const [fsCogs, setFsCogs] = useState("");
  const [fsOpex, setFsOpex] = useState("");
  const [fsAssets, setFsAssets] = useState("");
  const [fsLiab, setFsLiab] = useState("");
  const [fsEquity, setFsEquity] = useState("");
  const [fsCfOp, setFsCfOp] = useState("");
  const [fsCfInv, setFsCfInv] = useState("");
  const [fsCfFin, setFsCfFin] = useState("");
  const [fsError, setFsError] = useState("");
  const [fsResult, setFsResult] = useState<{
    grossProfit: number;
    netIncome: number;
    netCashFlow: number;
    equation: ReturnType<typeof validateAccountingEquation>;
    missing: string[];
  } | null>(null);

  const runStatements = () => {
    setFsError("");
    const vals: Record<string, string> = {
      Revenue: fsRevenue,
      COGS: fsCogs,
      "Operating expenses": fsOpex,
      Assets: fsAssets,
      Liabilities: fsLiab,
      Equity: fsEquity,
    };
    const missing = Object.entries(vals)
      .filter(([, v]) => v.trim() === "")
      .map(([k]) => k);
    const num = (v: string) => parseLooseNumber(v) ?? 0;
    const nums = [fsRevenue, fsCogs, fsOpex, fsAssets, fsLiab, fsEquity, fsCfOp, fsCfInv, fsCfFin];
    if (nums.some((v) => v.trim() !== "" && parseLooseNumber(v) === null)) {
      setFsError("All entered figures must be numbers.");
      setFsResult(null);
      return;
    }
    const grossProfit = round2(num(fsRevenue || "0") - num(fsCogs || "0"));
    const netIncome = round2(grossProfit - num(fsOpex || "0"));
    const netCashFlow = round2(num(fsCfOp || "0") + num(fsCfInv || "0") + num(fsCfFin || "0"));
    setFsResult({
      grossProfit,
      netIncome,
      netCashFlow,
      equation: validateAccountingEquation(num(fsAssets || "0"), num(fsLiab || "0"), num(fsEquity || "0")),
      missing,
    });
  };

  /* ---------- Tool 6: Tax Preparation ---------- */
  const [taxCountry, setTaxCountry] = useState("");
  const [taxRegion, setTaxRegion] = useState("");
  const [taxYear, setTaxYear] = useState("");
  const [taxEntity, setTaxEntity] = useState("Individual");
  const [taxIncome, setTaxIncome] = useState("");
  const [taxBracketsText, setTaxBracketsText] = useState("");
  const [taxError, setTaxError] = useState("");
  const [taxResult, setTaxResult] = useState<ReturnType<typeof computeTax> | null>(null);

  const runTax = () => {
    setTaxError("");
    if (!taxCountry.trim() || !taxYear.trim()) {
      setTaxError("Country and tax year are required.");
      setTaxResult(null);
      return;
    }
    const income = parseLooseNumber(taxIncome);
    if (income === null || income < 0) {
      setTaxError("Enter a taxable income of 0 or more.");
      setTaxResult(null);
      return;
    }
    const brackets: TaxBracket[] = [];
    const lines = taxBracketsText.split("\n").map((l) => l.trim()).filter(Boolean);
    for (let i = 0; i < lines.length; i++) {
      const lastComma = lines[i].lastIndexOf(",");
      const parts = lastComma < 0 ? [lines[i]] : [lines[i].slice(0, lastComma).trim(), lines[i].slice(lastComma + 1).trim()];
      if (parts.length < 2) {
        setTaxError(`Bracket line ${i + 1}: expected "upTo,ratePercent" (leave upTo blank or write "above" for the top bracket).`);
        setTaxResult(null);
        return;
      }
      const upToRaw = parts[0].toLowerCase();
      const upTo = upToRaw === "" || upToRaw === "above" || upToRaw === "inf" || upToRaw === "infinity" ? null : parseLooseNumber(parts[0]);
      const rate = parseLooseNumber(parts[1]);
      if ((upTo !== null && upTo <= 0) || rate === null || rate < 0 || rate > 100 || (upToRaw !== "" && upToRaw !== "above" && upToRaw !== "inf" && upToRaw !== "infinity" && upTo === null)) {
        setTaxError(`Bracket line ${i + 1}: upTo must be a positive number (or blank for the top bracket) and rate must be 0–100.`);
        setTaxResult(null);
        return;
      }
      brackets.push({ upTo, ratePercent: rate });
    }
    try {
      setTaxResult(computeTax(income, brackets));
    } catch (e) {
      setTaxError(e instanceof Error ? e.message : "Could not compute tax.");
      setTaxResult(null);
    }
  };

  /* ---------- Tool 7: Audit Assistant ---------- */
  const [auditText, setAuditText] = useState("");
  const [auditThreshold, setAuditThreshold] = useState("100000");
  const [auditError, setAuditError] = useState("");
  const [auditRows, setAuditRows] = useState<{ txn: Txn; flags: string[] }[] | null>(null);
  const [auditSummary, setAuditSummary] = useState<string[]>([]);

  const runAudit = () => {
    setAuditError("");
    const threshold = parseLooseNumber(auditThreshold);
    if (threshold === null || threshold <= 0) {
      setAuditError("Enter a threshold amount above 0.");
      setAuditRows(null);
      return;
    }
    const { txns, errors } = parseTxnLines(auditText);
    if (errors.length) setAuditError(errors.join(" "));
    if (!txns.length) {
      if (!errors.length) setAuditError("Paste at least one transaction line (date,description,amount).");
      setAuditRows(null);
      return;
    }
    const report = detectAnomalies(txns, threshold);
    setAuditSummary(report.summary);
    setAuditRows(
      txns.map((txn) => {
        const flags = [...(report.flags.get(txn.id) ?? [])];
        if (txn.amount < 0) flags.push("Negative amount — review");
        return { txn, flags };
      }),
    );
  };

  /* ---------- Tool 8: Client Document Collection ---------- */
  const [clients, setClients] = useState<ClientProfile[]>([]);
  const [clientName, setClientName] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [clientDue, setClientDue] = useState("");
  const [clientNotes, setClientNotes] = useState("");
  const [clientError, setClientError] = useState("");
  useEffect(() => {
    setClients(getClients());
  }, []);

  const addClient = () => {
    setClientError("");
    if (!clientName.trim() || !clientEmail.trim() || !clientDue.trim()) {
      setClientError("Name, email and due date are all required.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clientEmail.trim())) {
      setClientError("Enter a valid email address.");
      return;
    }
    const next: ClientProfile[] = [
      ...clients,
      {
        id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
        name: clientName.trim(),
        email: clientEmail.trim(),
        dueDate: clientDue,
        status: "Pending",
        notes: clientNotes.trim() || undefined,
      },
    ];
    saveClients(next);
    setClients(next);
    setClientName("");
    setClientEmail("");
    setClientDue("");
    setClientNotes("");
  };
  const setClientStatus = (id: string, status: ClientProfile["status"]) => {
    const next = clients.map((c) => (c.id === id ? { ...c, status } : c));
    saveClients(next);
    setClients(next);
  };
  const pendingCount = clients.filter((c) => c.status === "Pending").length;
  const STATUSES: ClientProfile["status"][] = ["Pending", "Submitted", "Accepted", "Rejected"];

  return (
    <main className="mx-auto max-w-4xl space-y-6 p-6">
      <header className="rounded-2xl border border-slate-200 border-l-4 border-l-[#14532d] bg-white p-6 shadow-[0_4px_20px_rgba(10,10,15,0.07)]">
        <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#14532d]">LedgerCore AI · Accounting Workspace</p>
        <h1 className="mt-2 text-3xl font-extrabold text-[#0a0a0f] dark:text-slate-100">Accounting Workspace</h1>
        <p className="mt-1 text-sm text-slate-600">
          Eight deterministic accounting tools. Every figure is computed from the data you enter — nothing is invented.
        </p>
      </header>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Accounting tools">
        {TOOLS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => {
              setTab(t.id);
              setSavedMsg("");
            }}
            className={tab === t.id ? btnCls : btnGhostCls}
          >
            {t.label}
          </button>
        ))}
      </div>
      {savedMsg && (
        <div className="rounded-lg bg-green-50 px-3 py-2 dark:bg-green-950/40">
          <p className="text-sm text-green-700 dark:text-green-300">{savedMsg}</p>
          {lastSaved && <ExportBar title={lastSaved.title} rows={[...flattenToRows(lastSaved.inputs, "Input"), ...flattenToRows(lastSaved.result, "Result")]} />}
          {lastSaved && <AiInsights tool={lastSaved.title} workspace="Accounting" inputs={lastSaved.inputs} result={lastSaved.result} />}
        </div>
      )}

      {tab === "categorise" && (
        <Card title="Transaction Categorisation" desc="One transaction per line: date,description,amount — e.g. 2026-12-01,Office rent,50000">
          <div className="space-y-4">
            <DocumentUpload sample="accounting" onExtracted={(r) => setCatText(extractedToText(r))} />
            <Field label="Transactions">
              <textarea className={inputCls} rows={8} value={catText} onChange={(e) => setCatText(e.target.value)} placeholder={"2026-12-01,Office rent,50000\n2026-12-02,Client payment invoice 104,120000"} />
            </Field>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Custom rule keyword">
                <input className={inputCls} value={ruleKeyword} onChange={(e) => setRuleKeyword(e.target.value)} placeholder="e.g. uber" />
              </Field>
              <Field label="Custom rule category">
                <input className={inputCls} value={ruleCategory} onChange={(e) => setRuleCategory(e.target.value)} placeholder="e.g. Travel" />
              </Field>
              <div className="flex items-end">
                <button
                  className={btnGhostCls}
                  onClick={() => {
                    if (!ruleKeyword.trim() || !ruleCategory.trim()) {
                      setCatError("Enter both a keyword and a category for the custom rule.");
                      return;
                    }
                    setCustomRules([...customRules, { keyword: ruleKeyword.trim(), category: ruleCategory.trim() }]);
                    setRuleKeyword("");
                    setRuleCategory("");
                  }}
                >
                  Add rule
                </button>
              </div>
            </div>
            {customRules.length > 0 && (
              <ul className="list-disc pl-5 text-sm text-slate-600">
                {customRules.map((r, i) => (
                  <li key={i}>
                    “{r.keyword}” → {r.category}
                    <button className="ml-2 text-xs text-red-600 underline" onClick={() => setCustomRules(customRules.filter((_, j) => j !== i))}>
                      remove
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <button className={btnCls} onClick={runCategorise}>
              Categorise
            </button>
            <ErrorBox msg={catError} />
            {catRows && (
              <div className="space-y-2">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-slate-500">
                      <th className="py-1">Date</th>
                      <th className="py-1">Description</th>
                      <th className="py-1 text-right">Amount</th>
                      <th className="py-1">Category</th>
                      <th className="py-1">Flags</th>
                    </tr>
                  </thead>
                  <tbody>
                    {catRows.map((r) => (
                      <tr key={r.txn.id} className="border-t border-slate-100">
                        <td className="py-1">{r.txn.date}</td>
                        <td className="py-1">{r.txn.description || "—"}</td>
                        <td className="py-1 text-right">{fmt(r.txn.amount)}</td>
                        <td className="py-1">
                          {r.category}
                          <span className="ml-1 text-xs text-slate-400">({r.confidence})</span>
                        </td>
                        <td className="py-1">
                          {r.confidence === "low" && <span className="mr-2 rounded bg-amber-100 px-2 py-0.5 text-xs text-amber-800">Needs human review</span>}
                          {r.duplicate && <span className="rounded bg-red-100 px-2 py-0.5 text-xs text-red-700">Duplicate</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="text-sm text-slate-600">
                  {catRows.filter((r) => r.confidence === "low").length} item(s) flagged for human review ·{" "}
                  {catRows.filter((r) => r.duplicate).length} duplicate(s).
                </p>
                <button
                  className={btnGhostCls}
                  onClick={() =>
                    save("Transaction Categorisation", "Transaction categorisation", { lines: catText, customRules }, { rows: catRows.map((r) => ({ ...r.txn, category: r.category, confidence: r.confidence, duplicate: r.duplicate })) })
                  }
                >
                  Save result
                </button>
              </div>
            )}
          </div>
        </Card>
      )}

      {tab === "reconciliation" && (
        <Card title="Bank Reconciliation" desc="Paste the same line format (date,description,amount) for the bank statement and for the books. Matches are exact amounts within 3 days.">
          <div className="space-y-4">
            <DocumentUpload sample="accounting" label="Upload a bank statement or reconciliation case document" onExtracted={(r) => {
              const caseData = parseBankReconciliationCase(extractedToText(r));
              if (isBankReconCase(caseData)) {
                // Narrative case: fill the Adjusted Cash Book / BRS
                // fields and calculate — never dump prose into the
                // transaction boxes (that caused validation errors).
                setReconCase({ data: caseData, nonce: Date.now() });
                if (caseData.bankStatementBalance !== undefined) setBankBalance(String(caseData.bankStatementBalance));
                if (caseData.cashBookBalance !== undefined) setBookBalance(String(caseData.cashBookBalance));
                return;
              }
              setBankText(extractedToText(r));
              const v = extractNamedValues(r, {
                bankBalance: ["bank statement ending balance", "stated bank balance", "bank ending balance", "bank balance", "closing balance", "ending balance"],
                bookBalance: ["book ending balance", "stated book balance", "book balance"],
              });
              if (v.bankBalance) setBankBalance(v.bankBalance);
              if (v.bookBalance) setBookBalance(v.bookBalance);
            }} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Bank statement">
                <textarea className={inputCls} rows={8} value={bankText} onChange={(e) => setBankText(e.target.value)} />
              </Field>
              <Field label="Books">
                <textarea className={inputCls} rows={8} value={booksText} onChange={(e) => setBooksText(e.target.value)} />
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Num label="Bank statement ending balance" value={bankBalance} onChange={setBankBalance} />
              <Num label="Book ending balance" value={bookBalance} onChange={setBookBalance} />
            </div>
            <BankReconCaseSection input={reconCase} />
            <button className={btnCls} onClick={runReconcile}>
              Reconcile transactions
            </button>
            <ErrorBox msg={reconError} />
            {recon && (
              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-3">
                  <Result label="Matched" value={String(recon.matchedCount)} />
                  <Result label="Unmatched (bank)" value={String(recon.unmatchedBank.length)} />
                  <Result label="Unmatched (books)" value={String(recon.unmatchedBooks.length)} />
                </div>
                {reconTotals && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Result label="Adjusted bank balance" value={fmt(reconTotals.adjustedBank)} />
                    <Result label="Adjusted book balance" value={fmt(reconTotals.adjustedBooks)} />
                  </div>
                )}
                {reconTotals && reconTotals.adjustedBank !== reconTotals.adjustedBooks && (
                  <Note>
                    Adjusted balances differ by {fmt(Math.abs(round2(reconTotals.adjustedBank - reconTotals.adjustedBooks)))} — investigate the
                    unmatched items before closing.
                  </Note>
                )}
                {recon.duplicates.length > 0 && (
                  <div>
                    <p className="text-sm font-medium">Duplicate book entries ({recon.duplicates.length})</p>
                    <ul className="list-disc pl-5 text-sm text-slate-600">
                      {recon.duplicates.map((d) => (
                        <li key={d.id}>
                          {d.date} — {d.description} — {fmt(d.amount)}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {recon.unmatchedBank.length > 0 && (
                  <div>
                    <p className="text-sm font-medium">Unmatched bank items</p>
                    <ul className="list-disc pl-5 text-sm text-slate-600">
                      {recon.unmatchedBank.map((t) => (
                        <li key={t.id}>
                          {t.date} — {t.description} — {fmt(t.amount)}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {recon.unmatchedBooks.length > 0 && (
                  <div>
                    <p className="text-sm font-medium">Unmatched book items</p>
                    <ul className="list-disc pl-5 text-sm text-slate-600">
                      {recon.unmatchedBooks.map((t) => (
                        <li key={t.id}>
                          {t.date} — {t.description} — {fmt(t.amount)}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <Note>
                  Adjusted bank balance = bank balance + unmatched book items (timing differences); adjusted book balance = book balance +
                  unmatched bank items (items the books have not recorded yet). Review both lists before treating the balances as final.
                </Note>
                <button
                  className={btnGhostCls}
                  onClick={() =>
                    save(
                      "Bank Reconciliation",
                      "Bank reconciliation",
                      { bankText, booksText, bankBalance, bookBalance },
                      { matched: recon.matchedCount, unmatchedBank: recon.unmatchedBank.length, unmatchedBooks: recon.unmatchedBooks.length, duplicates: recon.duplicates.length, adjustedBank: reconTotals?.adjustedBank ?? null, adjustedBooks: reconTotals?.adjustedBooks ?? null },
                    )
                  }
                >
                  Save result
                </button>
              </div>
            )}
          </div>
        </Card>
      )}

      {tab === "invoice" && (
        <Card title="Invoice Processing" desc="Add line items, check the arithmetic, and catch duplicate invoice numbers.">
          <div className="space-y-4">
            <DocumentUpload sample="accounting" label="Upload an invoice to extract its data" onExtracted={(r) => {
              const text = extractedToText(r);
              const num = text.match(/invoice\s*(?:no\.?|number|#)?\s*[:#]?\s*([A-Za-z0-9][A-Za-z0-9\/-]*)/i);
              if (num && /\d/.test(num[1])) setInvNumber(num[1]);
              const dateMatch = text.match(/(?:invoice\s*date|date)\s*[:]?\s*([0-9]{1,4}[-/][0-9]{1,2}[-/][0-9]{1,4})/i);
              const iso = dateMatch ? normaliseTxnDate(dateMatch[1]) : null;
              if (iso) setInvDate(iso);
              const lines: InvoiceLine[] = [];
              for (const row of r.rows ?? []) {
                const cells = row.map((c) => String(c ?? "").trim());
                const nums = cells.map((c) => parseLooseNumber(c));
                const desc = cells.find((c, i) => c && nums[i] === null && !/description|item|qty|quantity|price|tax|total/i.test(c));
                const values = nums.filter((n): n is number => n !== null);
                if (desc && values.length >= 2) {
                  lines.push({ desc, qty: String(values[0]), unitPrice: String(values[1]), taxPct: String(values[2] ?? 0) });
                }
              }
              if (lines.length) setInvLines(lines);
              else {
                const v = extractNamedValues(r, { total: ["grand total", "total amount", "amount due", "total"] });
                if (v.total) setInvLines([{ desc: "Invoice total (from document)", qty: "1", unitPrice: v.total, taxPct: "0" }]);
              }
            }} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Invoice number">
                <input className={inputCls} value={invNumber} onChange={(e) => setInvNumber(e.target.value)} placeholder="e.g. INV-2026-0142" />
              </Field>
              <Field label="Invoice date">
                <input className={inputCls} type="date" value={invDate} onChange={(e) => setInvDate(e.target.value)} />
              </Field>
            </div>
            {invLines.map((line, i) => (
              <div key={i} className="grid gap-3 rounded-xl border border-slate-200 p-3 sm:grid-cols-4">
                <Field label="Description">
                  <input className={inputCls} value={line.desc} onChange={(e) => setInvLines(invLines.map((l, j) => (j === i ? { ...l, desc: e.target.value } : l)))} />
                </Field>
                <Num label="Qty" value={line.qty} onChange={(v) => setInvLines(invLines.map((l, j) => (j === i ? { ...l, qty: v } : l)))} />
                <Num label="Unit price" value={line.unitPrice} onChange={(v) => setInvLines(invLines.map((l, j) => (j === i ? { ...l, unitPrice: v } : l)))} />
                <Num label="Tax %" value={line.taxPct} onChange={(v) => setInvLines(invLines.map((l, j) => (j === i ? { ...l, taxPct: v } : l)))} />
                <button
                  className="text-left text-xs text-red-600 underline sm:col-span-4"
                  onClick={() => setInvLines(invLines.filter((_, j) => j !== i))}
                  disabled={invLines.length === 1}
                >
                  Remove line
                </button>
              </div>
            ))}
            <button className={btnGhostCls} onClick={() => setInvLines([...invLines, { desc: "", qty: "1", unitPrice: "", taxPct: "0" }])}>
              Add line item
            </button>
            <div>
              <button className={btnCls} onClick={runInvoice}>
                Process invoice
              </button>
            </div>
            <ErrorBox msg={invError} />
            {invResult && (
              <div className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-3">
                  <Result label="Subtotal" value={fmt(invResult.subtotal)} />
                  <Result label="Tax" value={fmt(invResult.tax)} />
                  <Result label="Total" value={fmt(invResult.total)} />
                </div>
                <p className={`text-sm font-medium ${invResult.duplicate ? "text-red-700" : "text-green-700"}`}>Review status: {invResult.status}</p>
                {invResult.duplicate && (
                  <Note>Invoice number “{invNumber}” was already processed on this device. Confirm it is not a double entry before sending.</Note>
                )}
                <button
                  className={btnGhostCls}
                  onClick={() =>
                    save(
                      "Invoice Processing",
                      `Invoice ${invNumber}`,
                      { invoiceNumber: invNumber, invoiceDate: invDate, lines: invLines },
                      { subtotal: invResult.subtotal, tax: invResult.tax, total: invResult.total, duplicate: invResult.duplicate, status: invResult.status },
                    )
                  }
                >
                  Save result
                </button>
              </div>
            )}
          </div>
        </Card>
      )}

      {tab === "close" && (
        <Card title="Month-End Closing" desc="Work through the checklist. Progress is saved on this device.">
          <div className="space-y-4">
            <DocumentUpload sample="accounting" label="Upload month-end notes — completed tasks mentioned in the document are ticked" onExtracted={(r) => {
              const text = extractedToText(r).toLowerCase();
              const keys = ["bank reconciliation", "receivable", "accrual", "missing documents", "financial statements"];
              const next = checklist.map((done, i) => done || text.includes(keys[i]));
              setChecklist(next);
              try { localStorage.setItem(CLOSE_KEY, JSON.stringify(next)); } catch { /* storage unavailable */ }
            }} />
            <p className="text-sm font-medium">
              Progress: {closeDone} of {CLOSE_TASKS.length} complete
            </p>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
              <div className="h-full bg-blue-700" style={{ width: `${(closeDone / CLOSE_TASKS.length) * 100}%` }} />
            </div>
            <ul className="space-y-2">
              {CLOSE_TASKS.map((task, i) => (
                <li key={task}>
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={checklist[i]} onChange={() => toggleCheck(i)} className="h-4 w-4" />
                    <span className={checklist[i] ? "line-through text-slate-500" : ""}>{task}</span>
                  </label>
                </li>
              ))}
            </ul>
            <Note>
              This checklist is a working aid only. It never auto-locks or finalises your books — closing the books is a decision you make
              separately, after reviewing everything above.
            </Note>
            <button
              className={btnGhostCls}
              onClick={() => save("Month-End Closing", "Month-end closing checklist", { tasks: CLOSE_TASKS }, { completed: closeDone, total: CLOSE_TASKS.length, checklist })}
            >
              Save checklist snapshot
            </button>
          </div>
        </Card>
      )}

      {tab === "statements" && (
        <Card title="Financial Statement Generator" desc="Enter the figures for the period. Leave a field blank only if it does not apply — blanks are flagged as missing data, never assumed to be zero in the balance check.">
          <div className="space-y-4">
            <DocumentUpload sample="accounting" onExtracted={(r) => {
              const v = extractNamedValues(r, {
                ...FINANCIAL_ALIASES,
                cfOp: ["cash flow from operating activities", "cash flow operating", "operating cash flow", "cash flow from operations"],
                cfInv: ["cash flow from investing activities", "cash flow investing", "investing cash flow", "cash flow from investing"],
                cfFin: ["cash flow from financing activities", "cash flow financing", "financing cash flow", "cash flow from financing"],
              });
              if (v.revenue) setFsRevenue(v.revenue);
              if (v.cogs) setFsCogs(v.cogs);
              if (v.expenses) setFsOpex(v.expenses);
              if (v.assets) setFsAssets(v.assets);
              if (v.liabilities) setFsLiab(v.liabilities);
              if (v.equity) setFsEquity(v.equity);
              if (v.cfOp) setFsCfOp(v.cfOp);
              if (v.cfInv) setFsCfInv(v.cfInv);
              if (v.cfFin) setFsCfFin(v.cfFin);
            }} />
            <div className="grid gap-3 sm:grid-cols-3">
              <Num label="Revenue" value={fsRevenue} onChange={setFsRevenue} />
              <Num label="COGS" value={fsCogs} onChange={setFsCogs} />
              <Num label="Operating expenses" value={fsOpex} onChange={setFsOpex} />
              <Num label="Total assets" value={fsAssets} onChange={setFsAssets} />
              <Num label="Total liabilities" value={fsLiab} onChange={setFsLiab} />
              <Num label="Total equity" value={fsEquity} onChange={setFsEquity} />
              <Num label="Cash flow — operating" value={fsCfOp} onChange={setFsCfOp} />
              <Num label="Cash flow — investing" value={fsCfInv} onChange={setFsCfInv} />
              <Num label="Cash flow — financing" value={fsCfFin} onChange={setFsCfFin} />
            </div>
            <button className={btnCls} onClick={runStatements}>
              Generate statements
            </button>
            <ErrorBox msg={fsError} />
            {fsResult && (
              <div className="space-y-4">
                {fsResult.missing.length > 0 && <Note>Missing data: {fsResult.missing.join(", ")}. These were treated as 0 in the sums below — fill them in for a reliable statement.</Note>}
                <div>
                  <h3 className="font-semibold">Income Statement</h3>
                  <div className="mt-2 grid gap-3 sm:grid-cols-3">
                    <Result label="Revenue" value={fmt(parseLooseNumber(fsRevenue) ?? 0)} />
                    <Result label="Gross profit" value={fmt(fsResult.grossProfit)} />
                    <Result label="Net income" value={fmt(fsResult.netIncome)} />
                  </div>
                </div>
                <div>
                  <h3 className="font-semibold">Balance Sheet</h3>
                  <div className="mt-2 grid gap-3 sm:grid-cols-3">
                    <Result label="Total assets" value={fmt(fsResult.equation.assets)} />
                    <Result label="Liabilities + equity" value={fmt(fsResult.equation.liabilitiesPlusEquity)} />
                    <Result label="Difference" value={fmt(fsResult.equation.difference)} />
                  </div>
                  {fsResult.equation.balanced ? (
                    <p className="mt-2 text-sm font-medium text-green-700">The accounting equation balances: Assets = Liabilities + Equity.</p>
                  ) : (
                    <ErrorBox msg={`Imbalance: assets exceed liabilities + equity by ${fmt(fsResult.equation.difference)}. Do not rely on this statement until the difference is resolved.`} />
                  )}
                </div>
                <div>
                  <h3 className="font-semibold">Cash Flow</h3>
                  <div className="mt-2">
                    <Result label="Net cash flow" value={fmt(fsResult.netCashFlow)} />
                  </div>
                </div>
                <button
                  className={btnGhostCls}
                  onClick={() =>
                    save(
                      "Financial Statement Generator",
                      "Financial statements",
                      { revenue: fsRevenue, cogs: fsCogs, opex: fsOpex, assets: fsAssets, liabilities: fsLiab, equity: fsEquity, cfOp: fsCfOp, cfInv: fsCfInv, cfFin: fsCfFin },
                      { grossProfit: fsResult.grossProfit, netIncome: fsResult.netIncome, netCashFlow: fsResult.netCashFlow, balanced: fsResult.equation.balanced, difference: fsResult.equation.difference, missing: fsResult.missing },
                    )
                  }
                >
                  Save result
                </button>
              </div>
            )}
          </div>
        </Card>
      )}

      {tab === "tax" && (
        <Card title="Tax Preparation" desc="Enter your own tax brackets — LedgerCore never invents rates and never files returns.">
          <div className="space-y-4">
            <DocumentUpload sample="accounting" label="Upload a tax schedule or brackets document to extract them" onExtracted={(r) => {
              const brackets = extractTaxBrackets(r);
              if (brackets.length) {
                setTaxBracketsText(brackets.map((b) => `${b.upTo === null ? "above" : b.upTo},${b.ratePercent}`).join("\n"));
              }
              const v = extractNamedValues(r, { taxIncome: ["taxable income"] });
              if (v.taxIncome) setTaxIncome(v.taxIncome);
            }} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Country">
                <input className={inputCls} value={taxCountry} onChange={(e) => setTaxCountry(e.target.value)} placeholder="e.g. Pakistan" />
              </Field>
              <Field label="Region / province">
                <input className={inputCls} value={taxRegion} onChange={(e) => setTaxRegion(e.target.value)} placeholder="e.g. Punjab" />
              </Field>
              <Field label="Tax year">
                <input className={inputCls} value={taxYear} onChange={(e) => setTaxYear(e.target.value)} placeholder="e.g. 2025-26" />
              </Field>
              <Field label="Entity type">
                <select className={inputCls} value={taxEntity} onChange={(e) => setTaxEntity(e.target.value)}>
                  <option>Individual</option>
                  <option>Sole proprietorship</option>
                  <option>Partnership</option>
                  <option>Company</option>
                  <option>Other</option>
                </select>
              </Field>
            </div>
            <Num label="Taxable income" value={taxIncome} onChange={setTaxIncome} />
            <Field label="Tax brackets — one per line: upTo,ratePercent (leave upTo blank or write “above” for the top bracket)">
              <textarea
                className={inputCls}
                rows={4}
                value={taxBracketsText}
                onChange={(e) => setTaxBracketsText(e.target.value)}
                placeholder={"600000,0\n1200000,2.5\nabove,5"}
              />
            </Field>
            <button className={btnCls} onClick={runTax}>
              Calculate tax
            </button>
            <ErrorBox msg={taxError} />
            {taxResult && (
              <div className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Result label="Tax payable" value={fmt(taxResult.tax)} />
                  <Result label="Effective rate" value={`${fmt(taxResult.effectiveRatePct)}%`} />
                </div>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-slate-500">
                      <th className="py-1">Bracket</th>
                      <th className="py-1 text-right">Taxable</th>
                      <th className="py-1 text-right">Tax</th>
                    </tr>
                  </thead>
                  <tbody>
                    {taxResult.breakdown.map((b) => (
                      <tr key={b.bracket} className="border-t border-slate-100">
                        <td className="py-1">{b.bracket}</td>
                        <td className="py-1 text-right">{fmt(b.taxable)}</td>
                        <td className="py-1 text-right">{fmt(b.tax)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <Note>
                  Rates are entirely user-supplied for {taxCountry || "your country"} ({taxYear || "—"}, {taxEntity}). LedgerCore AI never invents
                  tax rates and never files returns — verify the brackets against the official schedule for your country, region and year before
                  relying on this estimate.
                </Note>
                <button
                  className={btnGhostCls}
                  onClick={() =>
                    save(
                      "Tax Preparation",
                      `Tax estimate — ${taxCountry} ${taxYear}`,
                      { country: taxCountry, region: taxRegion, taxYear, entityType: taxEntity, income: taxIncome, brackets: taxBracketsText },
                      { tax: taxResult.tax, effectiveRatePct: taxResult.effectiveRatePct, breakdown: taxResult.breakdown },
                    )
                  }
                >
                  Save result
                </button>
              </div>
            )}
          </div>
        </Card>
      )}

      {tab === "audit" && (
        <Card title="Audit Assistant" desc="Paste transaction lines (date,description,amount). AI anomaly checks flag duplicate payments, round amounts, weekend entries, just-below-threshold amounts, outliers and Benford first-digit patterns — always as items to review, never as fraud.">
          <div className="space-y-4">
            <DocumentUpload sample="accounting" onExtracted={(r) => setAuditText(extractedToText(r))} />
            <Field label="Transactions">
              <textarea className={inputCls} rows={8} value={auditText} onChange={(e) => setAuditText(e.target.value)} placeholder={"2026-12-01,Office rent,50000\n2026-12-03,,250000"} />
            </Field>
            <Num label="Flag amounts over (absolute value)" value={auditThreshold} onChange={setAuditThreshold} />
            <button className={btnCls} onClick={runAudit}>
              Run audit checks
            </button>
            <ErrorBox msg={auditError} />
            {auditRows && (
              <div className="space-y-2">
                <p className="text-sm text-slate-600">
                  {auditRows.filter((r) => r.flags.length > 0).length} of {auditRows.length} transaction(s) flagged as potential anomalies.
                </p>
                {auditSummary.map((line) => (
                  <p key={line} className="text-sm text-slate-600">{line}</p>
                ))}
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-slate-500">
                      <th className="py-1">Date</th>
                      <th className="py-1">Description</th>
                      <th className="py-1 text-right">Amount</th>
                      <th className="py-1">Flags</th>
                    </tr>
                  </thead>
                  <tbody>
                    {auditRows.map((r) => (
                      <tr key={r.txn.id} className="border-t border-slate-100">
                        <td className="py-1">{r.txn.date}</td>
                        <td className="py-1">{r.txn.description || "—"}</td>
                        <td className="py-1 text-right">{fmt(r.txn.amount)}</td>
                        <td className="py-1">
                          {r.flags.length === 0 ? (
                            <span className="text-slate-400">—</span>
                          ) : (
                            r.flags.map((f) => (
                              <span key={f} className="mr-1 rounded bg-amber-100 px-2 py-0.5 text-xs text-amber-800">
                                {f}
                              </span>
                            ))
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <Note>
                  Every flag above means “potential anomaly — needs review”. LedgerCore AI does not claim fraud; a flagged item may be entirely
                  legitimate. A human reviewer decides.
                </Note>
                <button
                  className={btnGhostCls}
                  onClick={() =>
                    save(
                      "Audit Assistant",
                      "Audit check",
                      { lines: auditText, threshold: auditThreshold },
                      { flagged: auditRows.filter((r) => r.flags.length > 0).map((r) => ({ ...r.txn, flags: r.flags })), total: auditRows.length },
                    )
                  }
                >
                  Save result
                </button>
              </div>
            )}
          </div>
        </Card>
      )}

      {tab === "clients" && (
        <Card title="Client Document Collection" desc="Track which clients have submitted the documents you asked for.">
          <div className="space-y-4">
            <DocumentUpload sample="accounting" label="Upload a client document — name, email and due date fill the form" onExtracted={(r) => {
              const text = extractedToText(r);
              const email = text.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
              if (email) setClientEmail(email[0]);
              const name = text.match(/(?:client(?:\s*name)?|prepared for|billed to)\s*[:]?\s*([A-Za-z][A-Za-z .&'-]{2,60})/i);
              if (name) setClientName(name[1].trim());
              const due = text.match(/(?:due(?:\s*date)?|deadline)\s*[:]?\s*([0-9]{1,4}[-/][0-9]{1,2}[-/][0-9]{1,4})/i);
              const iso = due ? normaliseTxnDate(due[1]) : null;
              if (iso) setClientDue(iso);
            }} />
            <p className="text-sm font-medium">
              {pendingCount} client(s) pending · {clients.length} total
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Client name">
                <input className={inputCls} value={clientName} onChange={(e) => setClientName(e.target.value)} />
              </Field>
              <Field label="Email">
                <input className={inputCls} type="email" value={clientEmail} onChange={(e) => setClientEmail(e.target.value)} />
              </Field>
              <Field label="Due date">
                <input className={inputCls} type="date" value={clientDue} onChange={(e) => setClientDue(e.target.value)} />
              </Field>
              <Field label="Notes (optional)">
                <input className={inputCls} value={clientNotes} onChange={(e) => setClientNotes(e.target.value)} placeholder="e.g. Bank statements Jan–Mar" />
              </Field>
            </div>
            <button className={btnCls} onClick={addClient}>
              Add client
            </button>
            <ErrorBox msg={clientError} />
            {clients.length === 0 ? (
              <p className="text-sm text-slate-500">No clients yet. Add one above to start tracking document collection.</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-slate-500">
                    <th className="py-1">Client</th>
                    <th className="py-1">Due</th>
                    <th className="py-1">Status</th>
                    <th className="py-1">Change status</th>
                  </tr>
                </thead>
                <tbody>
                  {clients.map((c) => (
                    <tr key={c.id} className="border-t border-slate-100 align-top">
                      <td className="py-2">
                        <p className="font-medium">{c.name}</p>
                        <p className="text-xs text-slate-500">{c.email}</p>
                        {c.notes && <p className="text-xs text-slate-500">{c.notes}</p>}
                      </td>
                      <td className="py-2">{c.dueDate}</td>
                      <td className="py-2">
                        <span
                          className={`rounded px-2 py-0.5 text-xs ${
                            c.status === "Accepted"
                              ? "bg-green-100 text-green-800"
                              : c.status === "Rejected"
                                ? "bg-red-100 text-red-700"
                                : c.status === "Submitted"
                                  ? "bg-blue-100 text-blue-800"
                                  : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {c.status}
                        </span>
                      </td>
                      <td className="py-2">
                        <div className="flex flex-wrap gap-1">
                          {STATUSES.filter((s) => s !== c.status).map((s) => (
                            <button key={s} className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-100" onClick={() => setClientStatus(c.id, s)}>
                              {s}
                            </button>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <button
              className={btnGhostCls}
              onClick={() => save("Client Document Collection", "Client document collection", { clients }, { total: clients.length, pending: pendingCount })}
            >
              Save client list snapshot
            </button>
          </div>
        </Card>
      )}
    </main>
  );
}
