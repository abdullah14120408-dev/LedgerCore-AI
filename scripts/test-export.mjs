// Export tests: CSV escaping, flattening, valid multi-page PDF.
import assert from "node:assert";
const m = await import("../lib/export.ts");
let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("PASS", name); };

check("flatten nested + arrays", () => {
  const rows = m.flattenToRows({ revenue: 1250000, nested: { x: [1, 2] } });
  assert.deepEqual(rows, [["revenue","1250000"],["nested — x 1","1"],["nested — x 2","2"]]);
});
check("csv quoting", () => {
  const csv = m.rowsToCsv("T", [["note", 'a,b "q"']]);
  assert.ok(csv.includes('note,"a,b ""q"""'));
});
check("pdf header + multi-page xref", () => {
  const rows = Array.from({ length: 120 }, (_, i) => ["Row " + i, "Value " + i]);
  const pdf = m.buildPdfBytes("Big Report", rows);
  const text = new TextDecoder().decode(pdf);
  assert.ok(text.startsWith("%PDF-1.4"));
  assert.ok(text.includes("/Count 3"));
  assert.ok(text.trimEnd().endsWith("%%EOF"));
});
check("pdf escapes parentheses/backslash", () => {
  const pdf = new TextDecoder().decode(m.buildPdfBytes("T (x)", [["a", "b\\c (d)"]]));
  assert.ok(pdf.includes("\\(x\\)") && pdf.includes("b\\\\c \\(d\\)"));
});
console.log(`\nExport: ${passed} passed, 0 failed`);
