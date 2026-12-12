"use client";
// Export buttons for any real result: PDF, Excel, CSV, Print.
import { useState } from "react";
import { btnGhostCls } from "./ui";
import {
  downloadCsv,
  downloadExcel,
  downloadPdf,
  printRows,
  type ExportRow,
} from "../lib/export";

export default function ExportBar({ title, rows }: { title: string; rows: ExportRow[] }) {
  const [msg, setMsg] = useState("");
  const small = `${btnGhostCls} px-3 py-1.5 text-xs`;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Export:</span>
      <button type="button" className={small} onClick={() => downloadPdf(title, rows)}>PDF</button>
      <button
        type="button"
        className={small}
        onClick={() => void downloadExcel(title, rows).catch(() => setMsg("Excel export failed in this browser — try CSV."))}
      >
        Excel
      </button>
      <button type="button" className={small} onClick={() => downloadCsv(title, rows)}>CSV</button>
      <button
        type="button"
        className={small}
        onClick={() => { if (!printRows(title, rows)) setMsg("Pop-up blocked — allow pop-ups to print, or use PDF."); }}
      >
        Print
      </button>
      {msg && <span className="text-xs text-red-600 dark:text-red-300">{msg}</span>}
    </div>
  );
}
