"use client";
import type { ReactNode } from "react";
export const fmt = (n: number) => n.toLocaleString("en-PK", { maximumFractionDigits: 2, minimumFractionDigits: 2 });
export const inputCls = "w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm shadow-inner shadow-slate-100 transition focus:border-[#1e3a5f] focus:outline-none focus:ring-4 focus:ring-[#1e3a5f]/10";
export const btnCls = "rounded-lg bg-gradient-to-b from-[#14304f] to-[#0b1f3a] px-4 py-2 text-sm font-semibold tracking-wide text-white shadow-sm shadow-black/20 transition hover:from-[#1a3d63] hover:to-[#102a4a] focus:outline-none focus:ring-4 focus:ring-[#1e3a5f]/20 disabled:opacity-50 disabled:hover:translate-y-0";
export const btnGhostCls = "rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 shadow-sm transition hover:border-slate-400 hover:bg-slate-50 hover:text-[#0a0a0f] focus:outline-none focus:ring-4 focus:ring-slate-900/10 disabled:opacity-50 disabled:hover:translate-y-0";
export function Card({ title, desc, children }: { title: string; desc?: string; children: ReactNode }) {
  return <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_4px_20px_rgba(10,10,15,0.08)] ring-1 ring-black/[0.02]"><h2 className="text-lg font-bold text-[#0a0a0f]">{title}</h2>{desc && <p className="mt-1 text-sm text-slate-600">{desc}</p>}<div className="mt-4">{children}</div></section>;
}
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block text-sm font-medium">{label}<span className="mt-1 block">{children}</span></label>;
}
export function Result({ label, value }: { label: string; value: string }) {
  return <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4"><p className="text-xs uppercase tracking-wide text-slate-500">{label}</p><p className="mt-1 text-xl font-bold text-[#0a0a0f]">{value}</p></div>;
}
export function ErrorBox({ msg }: { msg: string }) { return msg ? <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{msg}</p> : null; }
export function Note({ children }: { children: ReactNode }) { return <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">{children}</p>; }
export function Num({ label, value, onChange, step }: { label: string; value: string; onChange: (v: string) => void; step?: string }) {
  void step;
  return <Field label={label}><input className={inputCls} type="text" inputMode="decimal" autoComplete="off" placeholder="e.g. 1250000" value={value} onChange={(e) => onChange(e.target.value.replace(/[,\s]/g, ""))} /></Field>;
}
