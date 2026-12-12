"use client";

import { useState } from "react";
import {
  reducingBalanceDepreciation,
  straightLineDepreciation,
  type DepreciationRow,
} from "../lib/formulas";
import { parseLooseNumber } from "../lib/extract-values";

const fmt = (n: number) =>
  n.toLocaleString("en-PK", { maximumFractionDigits: 2, minimumFractionDigits: 2 });

export default function DepreciationCalculator() {
  const [cost, setCost] = useState("500000");
  const [salvage, setSalvage] = useState("50000");
  const [life, setLife] = useState("5");
  const [rate, setRate] = useState("20");
  const [method, setMethod] = useState<"straight" | "reducing">("straight");
  const costNum = parseLooseNumber(cost);
  const salvageNum = parseLooseNumber(salvage);
  const lifeNum = parseLooseNumber(life);
  const rateNum = parseLooseNumber(rate);
  let rows: DepreciationRow[] = [];
  let error = "";
  if (cost.trim() && salvage.trim() && life.trim() && (method === "straight" || rate.trim())) {
    try {
      if (costNum === null || salvageNum === null || lifeNum === null || (method === "reducing" && rateNum === null)) {
        throw new Error("Enter numbers only — commas and currency are fine.");
      }
      rows =
        method === "straight"
          ? straightLineDepreciation(costNum, salvageNum, lifeNum)
          : reducingBalanceDepreciation(costNum, salvageNum, rateNum ?? 0, lifeNum);
    } catch (e) {
      rows = [];
      error = e instanceof Error ? e.message : "Invalid input.";
    }
  }

  const input =
    "w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-blue-700 focus:outline-none";

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <h2 className="text-xl font-semibold">Depreciation Calculator</h2>
      <p className="mt-1 text-sm text-slate-600">
        Straight Line ya Reducing Balance — saal-dar-saal schedule ke saath.
      </p>

      <div className="mt-4 flex gap-2">
        {(["straight", "reducing"] as const).map((m) => (
          <button
            key={m}
            onClick={() => setMethod(m)}
            className={`rounded-full px-4 py-2 text-sm font-medium ${
              method === m ? "bg-blue-700 text-white" : "bg-slate-100 text-slate-700"
            }`}
          >
            {m === "straight" ? "Straight Line" : "Reducing Balance"}
          </button>
        ))}
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-4">
        <label className="text-sm font-medium">
          Cost (Rs)
          <input className={input} type="text" inputMode="decimal" min="1" value={cost}
            onChange={(e) => setCost(e.target.value)} />
        </label>
        <label className="text-sm font-medium">
          Salvage value (Rs)
          <input className={input} type="text" inputMode="decimal" min="0" value={salvage}
            onChange={(e) => setSalvage(e.target.value)} />
        </label>
        <label className="text-sm font-medium">
          Useful life (years)
          <input className={input} type="text" inputMode="decimal" min="1" value={life}
            onChange={(e) => setLife(e.target.value)} />
        </label>
        {method === "reducing" && (
          <label className="text-sm font-medium">
            Rate (% per year)
            <input className={input} type="text" inputMode="decimal" min="0" step="0.1" value={rate}
              onChange={(e) => setRate(e.target.value)} />
          </label>
        )}
      </div>

      {error && <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      {rows.length > 0 && (
        <div className="mt-5 overflow-x-auto">
          <p className="mb-2 text-sm text-slate-700">
            {method === "straight"
              ? `Yearly depreciation = (Rs ${fmt(costNum ?? 0)} − Rs ${fmt(salvageNum ?? 0)}) ÷ ${life} = Rs ${fmt(rows[0].depreciation)} every year.`
              : `Each year: depreciation = opening book value × ${rate}%. Last year is adjusted so the book value ends at Rs ${fmt(salvageNum ?? 0)}.`}
          </p>
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b text-slate-500">
                <th className="py-2">Year</th>
                <th className="py-2">Depreciation</th>
                <th className="py-2">Book value</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.year} className="border-b border-slate-100">
                  <td className="py-2">{r.year}</td>
                  <td className="py-2">Rs {fmt(r.depreciation)}</td>
                  <td className="py-2">Rs {fmt(r.bookValue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
