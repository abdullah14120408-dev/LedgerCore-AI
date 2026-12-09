"use client";

import { useState } from "react";
import {
  reducingBalanceDepreciation,
  straightLineDepreciation,
  type DepreciationRow,
} from "../lib/formulas";

const fmt = (n: number) =>
  n.toLocaleString("en-PK", { maximumFractionDigits: 2, minimumFractionDigits: 2 });

export default function DepreciationCalculator() {
  const [cost, setCost] = useState("500000");
  const [salvage, setSalvage] = useState("50000");
  const [life, setLife] = useState("5");
  const [rate, setRate] = useState("20");
  const [method, setMethod] = useState<"straight" | "reducing">("straight");
  const [error, setError] = useState("");

  let rows: DepreciationRow[] = [];
  try {
    rows =
      method === "straight"
        ? straightLineDepreciation(Number(cost), Number(salvage), Number(life))
        : reducingBalanceDepreciation(
            Number(cost),
            Number(salvage),
            Number(rate),
            Number(life),
          );
    if (error) setError("");
  } catch (e) {
    rows = [];
    const msg = e instanceof Error ? e.message : "Invalid input.";
    if (msg !== error) setError(msg);
  }

  const input =
    "w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-slate-900 focus:outline-none";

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
              method === m ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700"
            }`}
          >
            {m === "straight" ? "Straight Line" : "Reducing Balance"}
          </button>
        ))}
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-4">
        <label className="text-sm font-medium">
          Cost (Rs)
          <input className={input} type="number" min="1" value={cost}
            onChange={(e) => setCost(e.target.value)} />
        </label>
        <label className="text-sm font-medium">
          Salvage value (Rs)
          <input className={input} type="number" min="0" value={salvage}
            onChange={(e) => setSalvage(e.target.value)} />
        </label>
        <label className="text-sm font-medium">
          Useful life (years)
          <input className={input} type="number" min="1" value={life}
            onChange={(e) => setLife(e.target.value)} />
        </label>
        {method === "reducing" && (
          <label className="text-sm font-medium">
            Rate (% per year)
            <input className={input} type="number" min="0" step="0.1" value={rate}
              onChange={(e) => setRate(e.target.value)} />
          </label>
        )}
      </div>

      {error && <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      {rows.length > 0 && (
        <div className="mt-5 overflow-x-auto">
          <p className="mb-2 text-sm text-slate-700">
            {method === "straight"
              ? `Yearly depreciation = (Rs ${fmt(Number(cost))} − Rs ${fmt(Number(salvage))}) ÷ ${life} = Rs ${fmt(rows[0].depreciation)} every year.`
              : `Each year: depreciation = opening book value × ${rate}%. Last year is adjusted so the book value ends at Rs ${fmt(Number(salvage))}.`}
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
