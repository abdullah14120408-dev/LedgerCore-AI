// LedgerCore AI — formula unit tests. Run: npm test
// Imports the real TypeScript source (Node 24 type-stripping).
import assert from "node:assert/strict";
import {
  calculateEmi, straightLineDepreciation, reducingBalanceDepreciation,
  compoundInterest, npv, irr, calculateKpis, movingAverage,
  exponentialSmoothing, linearRegressionForecast, matchTransactions,
  cashFlowSummary, scenarioAnalysis, riskScore, elasticity, gdpGrowth,
  inflationRate, breakEven, validateAccountingEquation, computeTax,
  invoiceTotals, categorizeTransaction,
} from "../lib/formulas.ts";

let passed = 0, failed = 0;
function check(name, fn) {
  try { fn(); passed++; console.log(`PASS ${name}`); }
  catch (e) { failed++; console.log(`FAIL ${name}: ${e.message}`); }
}
const approx = (a, b, tol = 0.01) => { assert.ok(Math.abs(a - b) <= tol, `expected ${b} ± ${tol}, got ${a}`); };

check("EMI 1,000,000 @12% 60m = 22,244.45", () => approx(calculateEmi(1000000, 12, 60).emi, 22244.45));
check("EMI 0% = principal/months", () => approx(calculateEmi(120000, 0, 12).emi, 10000));
check("EMI rejects negative principal", () => assert.throws(() => calculateEmi(-1, 12, 12)));
check("Straight-line depreciation sums to cost-salvage", () => {
  const rows = straightLineDepreciation(100000, 10000, 5);
  assert.equal(rows.length, 5); approx(rows.reduce((s, r) => s + r.depreciation, 0), 90000); approx(rows[4].bookValue, 10000);
});
check("Reducing-balance ends at salvage value", () => {
  const rows = reducingBalanceDepreciation(100000, 10000, 20, 5);
  approx(rows[4].bookValue, 10000); assert.ok(rows[0].depreciation > rows[1].depreciation);
});
check("Compound interest", () => approx(compoundInterest(10000, 10, 2).futureValue, 12100));
check("NPV @10% of [-1000,500,500,500] = 243.43", () => approx(npv(10, [-1000, 500, 500, 500]), 243.43));
check("IRR of [-1000,600,600] is ~13%", () => { const r = irr([-1000, 600, 600]); assert.ok(r > 12 && r < 14, `IRR ${r}`); });
check("IRR rejects no sign change", () => assert.throws(() => irr([100, 100])));
check("KPI gross margin 40% and missing inputs are null", () => {
  const k = calculateKpis({ revenue: 1000, cogs: 600, netIncome: 100, totalAssets: 2000 });
  assert.equal(k.find((x) => x.name === "Gross Profit Margin").value, 40);
  assert.equal(k.find((x) => x.name === "Return on Equity (ROE)").value, null);
  assert.equal(k.find((x) => x.name === "Net Profit Margin").value, 10);
});
check("Moving average", () => assert.deepEqual(movingAverage([10, 20, 30, 40], 3), [20, 30]));
check("Exponential smoothing first value preserved", () => assert.equal(exponentialSmoothing([100, 120, 110], 0.5)[0], 100));
check("Linear regression forecasts upward trend", () => {
  const f = linearRegressionForecast([100, 110, 120, 130, 140], 2);
  assert.ok(f.forecast[0] > 140, `forecast ${f.forecast}`); assert.ok(Number.isFinite(f.mape));
});
check("Reconciliation matches exact amount+date", () => {
  const r = matchTransactions(
    [{ id: "b1", date: "2026-01-05", description: "Rent", amount: 50000 }],
    [{ id: "k1", date: "2026-01-06", description: "Rent", amount: 50000 }, { id: "k2", date: "2026-01-07", description: "Other", amount: 100 }]);
  assert.equal(r.matchedCount, 1); assert.equal(r.unmatchedBooks.length, 1);
});
check("Cash flow summary", () => assert.deepEqual(cashFlowSummary([100, 200], [50]), { totalInflows: 300, totalOutflows: 50, netCashFlow: 250, months: 2 }));
check("Scenario analysis profit", () => { const s = scenarioAnalysis(1000, 600, [{ name: "Base", revenueChangePct: 0, expenseChangePct: 0 }]); assert.equal(s[0].profit, 400); });
check("Risk score low for healthy ratios", () => assert.equal(riskScore({ currentRatio: 2, debtToEquity: 0.5, interestCoverage: 5, cashRatio: 0.5 }).level, "Low"));
check("Risk score high for weak ratios", () => assert.equal(riskScore({ currentRatio: 0.5, debtToEquity: 5, interestCoverage: 0.5, cashRatio: 0.05 }).level, "High"));
check("Elasticity", () => approx(elasticity(-20, 10), -2));
check("GDP growth", () => approx(gdpGrowth(110, 100), 10));
check("Inflation", () => approx(inflationRate(105, 100), 5));
check("Break-even", () => approx(breakEven(10000, 100, 60).units, 250));
check("Accounting equation balanced", () => assert.equal(validateAccountingEquation(1000, 400, 600).balanced, true));
check("Accounting equation flags imbalance", () => assert.equal(validateAccountingEquation(1000, 400, 500).difference, 100));
check("Tax from user-supplied brackets", () => {
  const t = computeTax(100000, [{ upTo: 50000, ratePercent: 0 }, { upTo: null, ratePercent: 10 }]);
  assert.equal(t.tax, 5000); assert.equal(t.effectiveRatePct, 5);
});
check("Tax rejects empty brackets (never invents rates)", () => assert.throws(() => computeTax(100000, [])));
check("Invoice totals", () => assert.deepEqual(invoiceTotals([{ qty: 2, unitPrice: 100, taxRatePercent: 10 }]), { subtotal: 200, tax: 20, total: 220 }));
check("Categorisation flags payroll", () => assert.equal(categorizeTransaction("Monthly salary payment", -50000).category, "Payroll"));
check("Categorisation needs review when unmatched", () => assert.equal(categorizeTransaction("xyz unknown", 100).confidence, "low"));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
