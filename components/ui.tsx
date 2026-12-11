"use client";
import type { ReactNode } from "react";
export const fmt = (n: number) => n.toLocaleString("en-PK", { maximumFractionDigits: 2, minimumFractionDigits: 2 });
export const inputCls = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none";
export const btnCls = "rounded-lg bg-gradient-to-r from-blue-700 to-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:from-blue-600 hover:to-blue-500 disabled:opacity-50";
export const btnGhostCls = "rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800 disabled:opacity-50";
export function Card({ title, desc, children }: { title: string; desc?: string; children: ReactNode }) {
  return <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_2px_12px_rgba(11,31,58,0.07)]"><h2 className="text-lg font-semibold text-[#0b1f3a]">{title}</h2>{desc && <p className="mt-1 text-sm text-slate-600">{desc}</p>}<div className="mt-4">{children}</div></section>;
}
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block text-sm font-medium">{label}<span className="mt-1 block">{children}</span></label>;
}
export function Result({ label, value }: { label: string; value: string }) {
  return <div className="rounded-xl border border-blue-100 bg-blue-50/70 p-4"><p className="text-xs uppercase tracking-wide text-slate-500">{label}</p><p className="mt-1 text-xl font-semibold">{value}</p></div>;
}
export function ErrorBox({ msg }: { msg: string }) { return msg ? <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{msg}</p> : null; }
export function Note({ children }: { children: ReactNode }) { return <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">{children}</p>; }
export function Num({ label, value, onChange, step }: { label: string; value: string; onChange: (v: string) => void; step?: string }) {
  void step;
  return <Field label={label}><input className={inputCls} type="text" inputMode="decimal" autoComplete="off" placeholder="e.g. 1250000" value={value} onChange={(e) => onChange(e.target.value.replace(/[,\s]/g, ""))} /></Field>;
}
