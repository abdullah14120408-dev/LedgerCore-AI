"use client";
import { useEffect, useState, type ReactNode } from "react";
import { formatMoney, getCurrency, type CurrencyCode } from "../lib/currency";
import { parseLooseNumber } from "../lib/extract-values";
export const fmt = (n: number) => n.toLocaleString("en-PK", { maximumFractionDigits: 2, minimumFractionDigits: 2 });
export const inputCls = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-inner shadow-slate-100 transition placeholder:text-slate-400 focus:border-[#0f6cbd] focus:outline-none focus:ring-4 focus:ring-[#0f6cbd]/15 dark:border-slate-700 dark:bg-[#0d1521] dark:text-slate-100 dark:shadow-none dark:placeholder:text-slate-500 dark:focus:border-teal-400 dark:focus:ring-teal-400/15";
export const btnCls = "rounded-lg bg-gradient-to-b from-[#1273c4] to-[#0b4f8a] px-4 py-2 text-sm font-semibold tracking-wide text-white shadow-sm shadow-[#0b4f8a]/30 transition hover:from-[#1780d6] hover:to-[#0f5fa3] focus:outline-none focus:ring-4 focus:ring-[#0f6cbd]/25 disabled:opacity-50 disabled:hover:translate-y-0 dark:from-[#0f6cbd] dark:to-[#0a3d6b] dark:shadow-black/40";
export const btnGhostCls = "rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 shadow-sm transition hover:border-[#0f6cbd]/50 hover:bg-blue-50/60 hover:text-[#0b4f8a] focus:outline-none focus:ring-4 focus:ring-[#0f6cbd]/15 disabled:opacity-50 disabled:hover:translate-y-0 dark:border-slate-700 dark:bg-[#101826] dark:text-slate-200 dark:hover:border-teal-400/50 dark:hover:bg-slate-800 dark:hover:text-teal-200";
export function Card({ title, desc, children }: { title: string; desc?: string; children: ReactNode }) {
  return <section className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-[0_2px_10px_rgba(10,31,58,0.06)] ring-1 ring-black/[0.02] dark:border-slate-700/60 dark:bg-[#101826] dark:shadow-[0_4px_20px_rgba(0,0,0,0.45)] dark:ring-white/[0.03]"><h2 className="text-lg font-bold text-[#0a0a0f] dark:text-slate-100">{title}</h2>{desc && <p className="mt-1 text-sm text-slate-600">{desc}</p>}<div className="mt-4">{children}</div></section>;
}
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block text-sm font-medium">{label}<span className="mt-1 block">{children}</span></label>;
}
export function Result({ label, value }: { label: string; value: string }) {
  // Plain numeric results display in the user's chosen currency
  // (Settings). Formatting only — amounts are never converted.
  const [currency, setCurrencyState] = useState<CurrencyCode>("PKR");
  useEffect(() => {
    const update = () => setCurrencyState(getCurrency());
    update();
    window.addEventListener("lc-currency-changed", update);
    return () => window.removeEventListener("lc-currency-changed", update);
  }, []);
  const plain = /^-?[\d,]+(\.\d+)?$/.test(value.trim())
    ? Number(value.replace(/,/g, ""))
    : null;
  const display = plain !== null && Number.isFinite(plain) ? formatMoney(plain, currency) : value;
  return <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 dark:border-slate-700/60 dark:bg-[#0d1521]"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p><p className="mt-1 text-xl font-bold tabular-nums text-[#0a0a0f] dark:text-slate-100">{display}</p></div>;
}
export function ErrorBox({ msg }: { msg: string }) { return msg ? <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-400/30 dark:bg-red-950/40 dark:text-red-300">{msg}</p> : null; }
export function Note({ children }: { children: ReactNode }) { return <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-400/30 dark:bg-amber-950/40 dark:text-amber-200">{children}</p>; }
export function Num({ label, value, onChange, step }: { label: string; value: string; onChange: (v: string) => void; step?: string }) {
  void step;
  // Accept whatever format a document or user supplies — commas,
  // spaces, currency, accounting parentheses "(20,000)", "12.5 lakh",
  // "12%" — and normalise complete values to a plain number so the
  // tool never rejects an extracted figure as "not a number".
  const handle = (raw: string) => {
    const t = raw.trim();
    if (/[a-zA-Z$€£₹()%/-]/.test(t) && !/^-?\d*\.?\d*$/.test(t)) {
      const parsed = parseLooseNumber(t);
      if (parsed !== null) {
        onChange(String(parsed));
        return;
      }
    }
    onChange(raw.replace(/[,\s]/g, ""));
  };
  return <Field label={label}><input className={inputCls} type="text" inputMode="decimal" autoComplete="off" placeholder="e.g. 1250000" value={value} onChange={(e) => handle(e.target.value)} /></Field>;
}
