// AI insights tests: deterministic explanation, document summary,
// anomaly detection (incl. Benford), currency formatting.
import assert from "node:assert";
const ai = await import("../lib/ai-insights.ts");
const cur = await import("../lib/currency.ts");
let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("PASS", name); };

check("explain: margin + negative + difference", () => {
  const e = ai.explainResult("Report Generator", { revenue: 1000 }, { grossProfit: 400, margin: 40, netIncome: -50, difference: 0 });
  assert.ok(e.insights.some((x) => x.includes("agree exactly")));
  assert.ok(e.insights.some((x) => x.includes("40%")));
  assert.ok(e.risks.some((x) => x.includes("Negative")));
});

check("explain: nonzero difference is a risk, never forced", () => {
  const e = ai.explainResult("Bank Reconciliation", {}, { adjustedBank: 15520, adjustedBook: 14920, difference: 600 });
  assert.ok(e.risks.some((x) => x.includes("600")));
  assert.ok(e.actions.some((x) => x.includes("do not force")));
});

check("explain: series trend computed from values", () => {
  const e = ai.explainResult("Forecasting", {}, { forecast: [100, 110, 130] });
  assert.ok(e.insights.some((x) => x.includes("+30%")));
});

check("explain: empty result honest", () => {
  const e = ai.explainResult("KPI", {}, {});
  assert.ok(e.headline.includes("no numeric result"));
});

check("summary: figures, parties, dates, red flags from document", () => {
  const s = ai.summariseDocument(
    "Invoice INV-9 from Crescent Trading Co. dated 31 October 2026. Total revenue $1,250,000. Operating expenses $400,000. This amount is overdue and a penalty applies.",
  );
  assert.ok(s.keyFigures.some((f) => f.value.includes("1250000")));
  assert.ok(s.parties.some((p) => p.includes("Crescent")));
  assert.ok(s.dates.length >= 1);
  assert.ok(s.redFlags.some((f) => f.toLowerCase().includes("overdue")));
});

check("summary: empty document invents nothing", () => {
  const s = ai.summariseDocument("");
  assert.ok(s.summary.includes("No readable text"));
  assert.equal(s.keyFigures.length, 0);
});

check("anomalies: duplicates, round, weekend, just-below-threshold", () => {
  const txns = [
    { id: "1", date: "2026-12-05", description: "Supplier payment", amount: -50000 }, // Saturday
    { id: "2", date: "2026-12-07", description: "Supplier payment", amount: -50000 },
    { id: "3", date: "2026-12-08", description: "Consulting", amount: -96000 },
    { id: "4", date: "2026-12-09", description: "", amount: -1234 },
  ];
  const r = ai.detectAnomalies(txns, 100000);
  assert.ok(r.flags.get("1").some((f) => f.includes("duplicate")));
  assert.ok(r.flags.get("1").some((f) => f.includes("Round")));
  assert.ok(r.flags.get("1").some((f) => f.includes("Weekend")));
  assert.ok(r.flags.get("3").some((f) => f.includes("Just below")));
  assert.ok(r.flags.get("4").some((f) => f.includes("Missing description")));
  assert.ok(r.summary[0].includes("never"));
  assert.equal(r.benford, null); // sample too small — not run
});

check("benford: fabricated uniform digits flagged for review", () => {
  const txns = [];
  for (let i = 0; i < 90; i++) {
    const d = (i % 9) + 1;
    txns.push({ id: String(i), date: "2026-12-01", description: "Entry " + i, amount: d * 1111 + i });
  }
  const r = ai.detectAnomalies(txns, 1000000);
  assert.ok(r.benford && r.benford.n >= 50);
  assert.ok(r.benford.verdict.includes("review"));
  assert.ok(!/fraud(?! by itself)/i.test(r.benford.verdict.replace("not evidence of fraud by itself", "")));
});

check("currency: USD/EUR/GBP/PKR formatting, no conversion", () => {
  assert.ok(cur.formatMoney(1250000, "USD").includes("$"));
  assert.ok(cur.formatMoney(1250000, "EUR").includes("€"));
  assert.ok(cur.formatMoney(1250000, "GBP").includes("£"));
  assert.ok(cur.formatMoney(1250000, "PKR").length > 5);
  assert.ok(cur.formatMoney(100, "USD").includes("100"));
});

console.log(`\nAI: ${passed} passed, 0 failed`);
