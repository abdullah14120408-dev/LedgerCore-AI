"use client";

import { useState } from "react";
import { calculateEmi } from "../lib/formulas";

const fmt = (n: number) =>
  n.toLocaleString("en-PK", { maximumFractionDigits: 2, minimumFractionDigits: 2 });

export default function EmiCalculator() {
  const [principal, setPrincipal] = useState("1000000");
  const [rate, setRate] = useState("12");
  const [months, setMonths] = useState("60");
  const [error, setError] = useState("");

  let result: ReturnType<typeof calculateEmi> | null = null;
  try {
    result = calculateEmi(Number(principal), Number(rate), Number(months));
    if (error) setError("");
  } catch (e) {
    result = null;
    const msg = e instanceof Error ? e.message : "Invalid input.";
    if (msg !== error) setError(msg);
  }

  const input =
    "w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-slate-900 focus:outline-none";

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <h2 className="text-xl font-semibold">EMI Calculator</h2>
      <p className="mt-1 text-sm text-slate-600">
        Loan amount, annual interest rate aur months se monthly instalment.
      </p>

      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <label className="text-sm font-medium">
          Loan amount (Rs)
          <input className={input} type="number" min="1" value={principal}
            onChange={(e) => setPrincipal(e.target.value)} />
        </label>
        <label className="text-sm font-medium">
          Annual rate (%)
          <input className={input} type="number" min="0" step="0.1" value={rate}
            onChange={(e) => setRate(e.target.value)} />
        </label>
        <label className="text-sm font-medium">
          Months
          <input className={input} type="number" min="1" value={months}
            onChange={(e) => setMonths(e.target.value)} />
        </label>
      </div>

      {error && <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      {result && (
        <div className="mt-5">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl bg-slate-900 p-4 text-white">
              <p className="text-xs uppercase tracking-wide text-slate-300">Monthly EMI</p>
              <p className="mt-1 text-2xl font-bold">Rs {fmt(result.emi)}</p>
            </div>
            <div className="rounded-xl bg-slate-100 p-4">
              <p className="text-xs uppercase tracking-wide text-slate-500">Total interest</p>
              <p className="mt-1 text-xl font-semibold">Rs {fmt(result.totalInterest)}</p>
            </div>
            <div className="rounded-xl bg-slate-100 p-4">
              <p className="text-xs uppercase tracking-wide text-slate-500">Total payment</p>
              <p className="mt-1 text-xl font-semibold">Rs {fmt(result.totalPayment)}</p>
            </div>
          </div>

          <h3 className="mt-5 font-semibold">Step-by-step solution</h3>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-slate-700">
            <li>Monthly rate r = {rate}% ÷ 12 ÷ 100 = {(result.monthlyRate * 100).toFixed(4)}% ({result.monthlyRate.toFixed(6)}).</li>
            <li>Formula: EMI = P × r × (1+r)^n ÷ ((1+r)^n − 1), where P = Rs {fmt(Number(principal))}, n = {months} months.</li>
            <li>(1+r)^n = {(1 + result.monthlyRate).toFixed(6)}^{months} = {Math.pow(1 + result.monthlyRate, Number(months)).toFixed(4)}.</li>
            <li>EMI = Rs {fmt(result.emi)} per month. Total = EMI × {months} = Rs {fmt(result.totalPayment)}.</li>
            <li>Total interest = Rs {fmt(result.totalPayment)} − Rs {fmt(Number(principal))} = Rs {fmt(result.totalInterest)}.</li>
          </ol>
        </div>
      )}
    </section>
  );
}
