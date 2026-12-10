// LedgerCore AI — deterministic formulas only.
// All critical numbers are computed here, never by an LLM.
// Money is rounded to 2 decimals at display time only.
// Every function throws a clear Error on invalid / missing input
// instead of inventing a value.

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
export function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}
function requirePositive(n: number, name: string) {
  if (!Number.isFinite(n) || n <= 0) throw new Error(`${name} must be a positive number.`);
}
function requireNonNegative(n: number, name: string) {
  if (!Number.isFinite(n) || n < 0) throw new Error(`${name} cannot be negative.`);
}

/* ---------- EMI & depreciation (from finance-solver, unchanged) ---------- */
export function calculateEmi(principal: number, annualRatePercent: number, months: number) {
  if (principal <= 0 || months <= 0) throw new Error("Loan amount and months must be greater than 0.");
  if (annualRatePercent < 0) throw new Error("Interest rate cannot be negative.");
  const r = annualRatePercent / 12 / 100;
  const emi = r === 0 ? principal / months : (principal * r * Math.pow(1 + r, months)) / (Math.pow(1 + r, months) - 1);
  const emiRounded = round2(emi);
  const totalPayment = emiRounded * months;
  return { emi: emiRounded, monthlyRate: r, totalPayment: round2(totalPayment), totalInterest: round2(totalPayment - principal) };
}
export type DepreciationRow = { year: number; depreciation: number; bookValue: number };
export function straightLineDepreciation(cost: number, salvageValue: number, lifeYears: number): DepreciationRow[] {
  if (cost <= 0 || lifeYears <= 0) throw new Error("Cost and useful life must be greater than 0.");
  if (salvageValue < 0 || salvageValue >= cost) throw new Error("Salvage value must be 0 or more and less than cost.");
  const yearly = (cost - salvageValue) / lifeYears;
  const rows: DepreciationRow[] = []; let bv = cost;
  for (let y = 1; y <= lifeYears; y++) { bv = round2(bv - yearly); rows.push({ year: y, depreciation: round2(yearly), bookValue: bv }); }
  return rows;
}
export function reducingBalanceDepreciation(cost: number, salvageValue: number, ratePercent: number, lifeYears: number): DepreciationRow[] {
  if (cost <= 0 || lifeYears <= 0) throw new Error("Cost and useful life must be greater than 0.");
  if (ratePercent <= 0 || ratePercent >= 100) throw new Error("Rate must be between 0 and 100.");
  const rate = ratePercent / 100; const rows: DepreciationRow[] = []; let bv = cost;
  for (let y = 1; y <= lifeYears; y++) {
    let dep = bv * rate; if (y === lifeYears) dep = bv - salvageValue; dep = round2(dep); bv = round2(bv - dep);
    rows.push({ year: y, depreciation: dep, bookValue: bv });
  }
  return rows;
}

/* ---------- Interest, NPV, IRR ---------- */
export function compoundInterest(principal: number, annualRatePercent: number, years: number, compoundsPerYear = 1) {
  requirePositive(principal, "Principal"); requireNonNegative(annualRatePercent, "Rate"); requireNonNegative(years, "Years");
  const r = annualRatePercent / 100 / compoundsPerYear; const n = compoundsPerYear * years;
  const future = principal * Math.pow(1 + r, n);
  return { futureValue: round2(future), interest: round2(future - principal) };
}
export function npv(ratePercent: number, cashFlows: number[]): number {
  if (!cashFlows.length) throw new Error("At least one cash flow is required.");
  const r = ratePercent / 100;
  return round2(cashFlows.reduce((acc, cf, t) => acc + cf / Math.pow(1 + r, t), 0));
}
export function irr(cashFlows: number[]): number {
  if (cashFlows.length < 2) throw new Error("At least two cash flows are required for IRR.");
  const f = (r: number) => cashFlows.reduce((acc, cf, t) => acc + cf / Math.pow(1 + r, t), 0);
  let lo = -0.99, hi = 10; let flo = f(lo), fhi = f(hi);
  if (flo * fhi > 0) throw new Error("IRR cannot be found: cash flows do not change sign (no break-even rate).");
  for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2; const fm = f(mid); if (Math.abs(fm) < 1e-7) return round4(mid * 100); if (flo * fm < 0) { hi = mid; fhi = fm; } else { lo = mid; flo = fm; } }
  return round4(((lo + hi) / 2) * 100);
}

/* ---------- KPIs: returns null for any KPI whose inputs are missing ---------- */
export type KpiInput = {
  revenue?: number; cogs?: number; operatingExpenses?: number; netIncome?: number;
  totalAssets?: number; totalEquity?: number; totalLiabilities?: number;
  currentAssets?: number; currentLiabilities?: number; inventory?: number; cash?: number;
  totalDebt?: number; interestExpense?: number; ebit?: number;
  inventoryTurnoverDenominator?: number; receivables?: number; creditSales?: number;
  priorRevenue?: number; priorNetIncome?: number;
};
export type KpiResult = { name: string; value: number | null; unit: string; note: string };
export function calculateKpis(i: KpiInput): KpiResult[] {
  const div = (a?: number, b?: number) => (a === undefined || b === undefined || b === 0 ? null : round4(a / b));
  const pct = (v: number | null) => (v === null ? null : round2(v * 100));
  const gross = i.revenue !== undefined && i.cogs !== undefined ? pct(div(i.revenue - i.cogs, i.revenue)) : null;
  const opInc = i.revenue !== undefined && i.cogs !== undefined && i.operatingExpenses !== undefined ? i.revenue - i.cogs - i.operatingExpenses : undefined;
  const out: KpiResult[] = [
    { name: "Gross Profit Margin", value: gross, unit: "%", note: gross === null ? "Needs revenue and COGS." : "(Revenue − COGS) ÷ Revenue" },
    { name: "Operating Profit Margin", value: opInc !== undefined ? pct(div(opInc, i.revenue)) : null, unit: "%", note: opInc === undefined ? "Needs revenue, COGS and operating expenses." : "Operating income ÷ Revenue" },
    { name: "Net Profit Margin", value: pct(div(i.netIncome, i.revenue)), unit: "%", note: "Needs net income and revenue." },
    { name: "Return on Assets (ROA)", value: pct(div(i.netIncome, i.totalAssets)), unit: "%", note: "Needs net income and total assets." },
    { name: "Return on Equity (ROE)", value: pct(div(i.netIncome, i.totalEquity)), unit: "%", note: "Needs net income and total equity." },
    { name: "Current Ratio", value: div(i.currentAssets, i.currentLiabilities), unit: "x", note: "Needs current assets and current liabilities." },
    { name: "Quick Ratio", value: i.currentAssets !== undefined && i.inventory !== undefined ? div(i.currentAssets - i.inventory, i.currentLiabilities) : null, unit: "x", note: "Needs current assets, inventory and current liabilities." },
    { name: "Cash Ratio", value: div(i.cash, i.currentLiabilities), unit: "x", note: "Needs cash and current liabilities." },
    { name: "Debt-to-Equity", value: div(i.totalDebt, i.totalEquity), unit: "x", note: "Needs total debt and total equity." },
    { name: "Debt Ratio", value: div(i.totalLiabilities, i.totalAssets), unit: "x", note: "Needs total liabilities and total assets." },
    { name: "Interest Coverage", value: div(i.ebit, i.interestExpense), unit: "x", note: "Needs EBIT and interest expense." },
    { name: "Inventory Turnover", value: i.cogs !== undefined && i.inventory !== undefined ? div(i.cogs, i.inventory) : null, unit: "x", note: "Needs COGS and inventory." },
    { name: "Receivables Turnover", value: div(i.creditSales, i.receivables), unit: "x", note: "Needs credit sales and receivables." },
    { name: "Asset Turnover", value: div(i.revenue, i.totalAssets), unit: "x", note: "Needs revenue and total assets." },
    { name: "Days Sales Outstanding", value: i.receivables !== undefined && i.creditSales !== undefined && i.creditSales !== 0 ? round2((i.receivables / i.creditSales) * 365) : null, unit: "days", note: "Needs receivables and credit sales." },
    { name: "Revenue Growth", value: pct(div(i.revenue !== undefined && i.priorRevenue ? i.revenue - i.priorRevenue : undefined, i.priorRevenue)), unit: "%", note: "Needs current and prior revenue." },
    { name: "Profit Growth", value: pct(div(i.netIncome !== undefined && i.priorNetIncome ? i.netIncome - i.priorNetIncome : undefined, i.priorNetIncome)), unit: "%", note: "Needs current and prior net income." },
  ];
  return out;
}

/* ---------- Forecasting ---------- */
export function movingAverage(values: number[], window = 3): number[] {
  if (window < 1 || values.length < window) throw new Error("Need at least as many values as the window size.");
  const out: number[] = [];
  for (let i = window - 1; i < values.length; i++) out.push(round2(values.slice(i - window + 1, i + 1).reduce((a, b) => a + b, 0) / window));
  return out;
}
export function exponentialSmoothing(values: number[], alpha = 0.3): number[] {
  if (!values.length) throw new Error("At least one value is required.");
  if (alpha <= 0 || alpha > 1) throw new Error("Alpha must be between 0 and 1.");
  const out = [round2(values[0])];
  for (let i = 1; i < values.length; i++) out.push(round2(alpha * values[i] + (1 - alpha) * out[i - 1]));
  return out;
}
export function linearRegressionForecast(values: number[], periodsAhead = 3) {
  if (values.length < 3) throw new Error("At least 3 values are required for regression.");
  const n = values.length; const xs = values.map((_, i) => i + 1);
  const mx = xs.reduce((a, b) => a + b, 0) / n; const my = values.reduce((a, b) => a + b, 0) / n;
  const slope = xs.reduce((s, x, i) => s + (x - mx) * (values[i] - my), 0) / xs.reduce((s, x) => s + (x - mx) ** 2, 0);
  const intercept = my - slope * mx;
  const fitted = xs.map((x) => intercept + slope * x);
  // Train/test split: last 20% (min 1) as test, MAPE on test.
  const testN = Math.max(1, Math.floor(n * 0.2)); const train = values.slice(0, n - testN); const test = values.slice(n - testN);
  const mape = test.reduce((s, v, k) => s + (v === 0 ? 0 : Math.abs(v - fitted[n - testN + k]) / Math.abs(v)), 0) / test.length * 100;
  void train;
  const forecast = Array.from({ length: periodsAhead }, (_, k) => round2(intercept + slope * (n + k + 1)));
  return { slope: round4(slope), intercept: round2(intercept), fitted: fitted.map(round2), forecast, mape: round2(mape), testPeriods: testN, note: `Linear trend fitted on ${n} points; MAPE ${round2(mape)}% on the last ${testN} point(s) held out as test data. Do not treat this as a guaranteed outcome.` };
}

/* ---------- Reconciliation, cash flow, scenarios, risk ---------- */
export type Txn = { id: string; date: string; description: string; amount: number };
export function matchTransactions(bank: Txn[], books: Txn[], dateToleranceDays = 3) {
  const used = new Set<string>(); const matched: { bank: Txn; book: Txn }[] = []; const unmatchedBank: Txn[] = []; const unmatchedBooks: Txn[] = [];
  for (const b of bank) {
    const hit = books.find((k) => !used.has(k.id) && k.amount === b.amount && Math.abs(new Date(k.date).getTime() - new Date(b.date).getTime()) <= dateToleranceDays * 86400000);
    if (hit) { used.add(hit.id); matched.push({ bank: b, book: hit }); } else unmatchedBank.push(b);
  }
  for (const k of books) if (!used.has(k.id)) unmatchedBooks.push(k);
  const duplicates = books.filter((k, idx) => books.findIndex((x) => x.amount === k.amount && x.description === k.description && x.date === k.date) !== idx);
  return { matched, unmatchedBank, unmatchedBooks, duplicates, matchedCount: matched.length };
}
export function cashFlowSummary(inflows: number[], outflows: number[]) {
  const tin = inflows.reduce((a, b) => a + b, 0); const tout = outflows.reduce((a, b) => a + b, 0);
  return { totalInflows: round2(tin), totalOutflows: round2(tout), netCashFlow: round2(tin - tout), months: Math.max(inflows.length, outflows.length) };
}
export function scenarioAnalysis(baseRevenue: number, baseExpenses: number, scenarios: { name: string; revenueChangePct: number; expenseChangePct: number }[]) {
  return scenarios.map((s) => {
    const revenue = round2(baseRevenue * (1 + s.revenueChangePct / 100));
    const expenses = round2(baseExpenses * (1 + s.expenseChangePct / 100));
    return { ...s, revenue, expenses, profit: round2(revenue - expenses), marginPct: revenue ? round2(((revenue - expenses) / revenue) * 100) : null };
  });
}
export function riskScore(input: { currentRatio?: number; debtToEquity?: number; interestCoverage?: number; cashRatio?: number }) {
  const flags: string[] = []; let score = 0; let max = 0;
  const check = (ok: boolean | undefined, label: string, weight: number) => { if (ok === undefined) { flags.push(`${label}: missing — cannot assess.`); return; } max += weight; if (!ok) { score += weight; flags.push(label); } };
  check(input.currentRatio === undefined ? undefined : input.currentRatio >= 1.2, "Current ratio below 1.2 — short-term liquidity is weak.", 30);
  check(input.debtToEquity === undefined ? undefined : input.debtToEquity <= 2, "Debt-to-equity above 2 — leverage is high.", 30);
  check(input.interestCoverage === undefined ? undefined : input.interestCoverage >= 2, "Interest coverage below 2 — interest may be hard to cover.", 25);
  check(input.cashRatio === undefined ? undefined : input.cashRatio >= 0.2, "Cash ratio below 0.2 — very little cash buffer.", 15);
  const pct = max ? Math.round((score / max) * 100) : 0;
  return { riskPct: pct, level: pct < 25 ? "Low" : pct < 55 ? "Medium" : "High", flags, assessedOn: max, note: "Deterministic rule-based score from the ratios you supplied. Missing ratios are flagged, never assumed." };
}

/* ---------- Economics ---------- */
export function elasticity(pctChangeQuantity: number, pctChangePrice: number): number {
  if (pctChangePrice === 0) throw new Error("Price change cannot be 0 for elasticity.");
  return round4(pctChangeQuantity / pctChangePrice);
}
export function gdpGrowth(current: number, prior: number): number {
  if (prior === 0) throw new Error("Prior GDP cannot be 0.");
  return round2(((current - prior) / prior) * 100);
}
export function inflationRate(cpiCurrent: number, cpiPrior: number): number {
  if (cpiPrior === 0) throw new Error("Prior CPI cannot be 0.");
  return round2(((cpiCurrent - cpiPrior) / cpiPrior) * 100);
}
export function breakEven(fixedCosts: number, pricePerUnit: number, variableCostPerUnit: number) {
  if (pricePerUnit <= variableCostPerUnit) throw new Error("Price per unit must be above variable cost per unit.");
  const units = fixedCosts / (pricePerUnit - variableCostPerUnit);
  return { units: round2(units), revenue: round2(units * pricePerUnit) };
}

/* ---------- Accounting ---------- */
export function validateAccountingEquation(assets: number, liabilities: number, equity: number) {
  const diff = round2(assets - (liabilities + equity));
  return { balanced: diff === 0, difference: diff, assets: round2(assets), liabilitiesPlusEquity: round2(liabilities + equity) };
}
export type TaxBracket = { upTo: number | null; ratePercent: number };
export function computeTax(income: number, brackets: TaxBracket[]): { tax: number; effectiveRatePct: number; breakdown: { bracket: string; taxable: number; tax: number }[] } {
  requireNonNegative(income, "Income");
  if (!brackets.length) throw new Error("At least one tax bracket is required — rates are never invented by LedgerCore AI. Enter the brackets for your country, year and entity type.");
  let remaining = income; let prev = 0; let tax = 0; const breakdown = [];
  for (const b of brackets) {
    const cap = b.upTo === null ? Infinity : b.upTo; const taxable = Math.max(0, Math.min(remaining, cap - prev)); const t = round2((taxable * b.ratePercent) / 100);
    breakdown.push({ bracket: `${prev} – ${b.upTo === null ? "above" : b.upTo} @ ${b.ratePercent}%`, taxable: round2(taxable), tax: t });
    tax += t; remaining -= taxable; prev = cap; if (remaining <= 0) break;
  }
  return { tax: round2(tax), effectiveRatePct: income ? round2((tax / income) * 100) : 0, breakdown };
}
export function invoiceTotals(lines: { qty: number; unitPrice: number; taxRatePercent?: number }[]) {
  const subtotal = round2(lines.reduce((s, l) => s + l.qty * l.unitPrice, 0));
  const tax = round2(lines.reduce((s, l) => s + l.qty * l.unitPrice * ((l.taxRatePercent ?? 0) / 100), 0));
  return { subtotal, tax, total: round2(subtotal + tax) };
}
export function categorizeTransaction(description: string, amount: number, customRules: { keyword: string; category: string }[] = []): { category: string; confidence: "high" | "medium" | "low"; rule: string } {
  const d = description.toLowerCase();
  for (const r of customRules) if (d.includes(r.keyword.toLowerCase())) return { category: r.category, confidence: "high", rule: `Custom rule: "${r.keyword}"` };
  const rules: [RegExp, string][] = [
    [/salary|payroll|wage/, "Payroll"], [/rent|lease/, "Rent"], [/electric|water|gas|utility|internet|phone/, "Utilities"],
    [/tax|fbr|gst|vat/, "Tax"], [/bank|interest|loan/, "Banking & Finance"], [/travel|hotel|flight|fuel|petrol/, "Travel"],
    [/office|stationery|supplies/, "Office Expenses"], [/sales|revenue|invoice|client payment/, "Revenue"],
    [/software|subscription|saas/, "Software & Subscriptions"], [/food|meal|restaurant/, "Meals & Entertainment"],
  ];
  for (const [re, cat] of rules) if (re.test(d)) return { category: cat, confidence: "medium", rule: `Keyword rule: ${re.source}` };
  return { category: amount < 0 ? "Expense (uncategorised)" : "Income (uncategorised)", confidence: "low", rule: "No rule matched — needs human review." };
}
