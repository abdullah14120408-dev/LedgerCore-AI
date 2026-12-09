"use client";
import { useEffect, useState } from "react";
import { Card, Field, Note, btnCls, btnGhostCls, inputCls } from "../../components/ui";
import { getReports, getCalculations } from "../../lib/store";
import type { ReportRecord, SavedCalculation } from "../../lib/store";

function downloadJson(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

export default function ReportsPage() {
  const [reports, setReports] = useState<ReportRecord[]>([]);
  const [calculations, setCalculations] = useState<SavedCalculation[]>([]);
  const [kindFilter, setKindFilter] = useState("all");
  const [workspaceFilter, setWorkspaceFilter] = useState("all");
  const [search, setSearch] = useState("");

  useEffect(() => {
    setReports(getReports());
    setCalculations(getCalculations());
  }, []);

  const filteredReports = reports.filter((r) => {
    const q = search.trim().toLowerCase();
    return (kindFilter === "all" || r.kind === kindFilter) && (!q || r.title.toLowerCase().includes(q) || r.summary.toLowerCase().includes(q));
  });
  const filteredCalcs = calculations.filter((c) => {
    const q = search.trim().toLowerCase();
    return (workspaceFilter === "all" || c.workspace === workspaceFilter) && (!q || c.title.toLowerCase().includes(q) || c.tool.toLowerCase().includes(q));
  });
  const kindOptions = Array.from(new Set(reports.map((r) => r.kind)));
  const workspaceOptions = Array.from(new Set(calculations.map((c) => c.workspace)));

  return (
    <main className="mx-auto max-w-4xl space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-bold">Reports</h1>
        <p className="mt-1 text-sm text-slate-600">Every report and saved calculation you have created, in one place. Export any of them as a JSON file.</p>
      </div>

      <Card title="Filter" desc="Filter reports by kind and calculations by workspace, or search by title.">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="Search"><input className={inputCls} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search titles and summaries" /></Field>
          <Field label="Report kind">
            <select className={inputCls} value={kindFilter} onChange={(e) => setKindFilter(e.target.value)}>
              <option value="all">All kinds</option>
              {kindOptions.map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
          </Field>
          <Field label="Calculation workspace">
            <select className={inputCls} value={workspaceFilter} onChange={(e) => setWorkspaceFilter(e.target.value)}>
              <option value="all">All workspaces</option>
              {workspaceOptions.map((w) => <option key={w} value={w}>{w}</option>)}
            </select>
          </Field>
        </div>
      </Card>

      <Card title="Reports" desc="Reports generated from your own work.">
        {reports.length === 0 ? (
          <div className="rounded-xl bg-slate-100 p-6 text-center">
            <p className="font-semibold">No reports yet</p>
            <p className="mt-1 text-sm text-slate-600">You have not generated any reports. Create one from the Economics workspace (Research &amp; Report Generator) or another workspace, and it will appear here. No sample reports are shown.</p>
          </div>
        ) : filteredReports.length === 0 ? (
          <p className="text-sm text-slate-500">No reports match this filter.</p>
        ) : (
          <ul className="space-y-3">
            {filteredReports.map((r) => (
              <li key={r.id} className="rounded-xl border border-slate-200 p-4">
                <p className="font-semibold">{r.title}</p>
                <p className="text-xs text-slate-500">{r.kind} · {new Date(r.createdAt).toLocaleString()}</p>
                <p className="mt-2 whitespace-pre-wrap text-sm">{r.summary}</p>
                <button className={`${btnGhostCls} mt-3`} onClick={() => downloadJson(`${r.title.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.json`, r)}>Export JSON</button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Saved calculations" desc="Calculations saved from the Finance, Accounting and Economics workspaces.">
        {calculations.length === 0 ? (
          <Note>No calculations saved yet. Run a tool and save its result, and it will appear here.</Note>
        ) : filteredCalcs.length === 0 ? (
          <p className="text-sm text-slate-500">No calculations match this filter.</p>
        ) : (
          <ul className="space-y-3">
            {filteredCalcs.map((c) => (
              <li key={c.id} className="rounded-xl border border-slate-200 p-4">
                <p className="font-semibold">{c.title}</p>
                <p className="text-xs text-slate-500">{c.tool} · {c.workspace} · {new Date(c.createdAt).toLocaleString()}</p>
                <p className="mt-2 whitespace-pre-wrap text-sm">{typeof c.result === "string" ? c.result : JSON.stringify(c.result, null, 2)}</p>
                <button className={`${btnGhostCls} mt-3`} onClick={() => downloadJson(`${c.title.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.json`, c)}>Export JSON</button>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-4">
          <button className={btnCls} onClick={() => { setReports(getReports()); setCalculations(getCalculations()); }}>Refresh</button>
        </div>
      </Card>
    </main>
  );
}
