"use client";
import { useCallback, useEffect, useState } from "react";
import { Card, Field, Note, btnCls, btnGhostCls, inputCls } from "../../components/ui";
import ExportBar from "../../components/ExportBar";
import { flattenToRows, type ExportRow } from "../../lib/export";
import {
  deleteCalculation,
  deleteReport,
  getReports,
  getCalculations,
  type ReportRecord,
  type SavedCalculation,
} from "../../lib/store";
import { deleteCloudSaved, fetchCloudSaved } from "../../lib/saved-sync";

type CalcItem = SavedCalculation & { cloudId?: string };

function calcRows(c: CalcItem): ExportRow[] {
  return [
    ["Tool", c.tool],
    ["Workspace", c.workspace],
    ["Saved", new Date(c.createdAt).toLocaleString("en-GB")],
    ...flattenToRows(c.inputs, "Input"),
    ...flattenToRows(c.result, "Result"),
  ];
}

export default function ReportsPage() {
  const [reports, setReports] = useState<ReportRecord[]>([]);
  const [calculations, setCalculations] = useState<CalcItem[]>([]);
  const [cloudState, setCloudState] = useState<"loading" | "cloud" | "local">("loading");
  const [openId, setOpenId] = useState<string | null>(null);
  const [kindFilter, setKindFilter] = useState("all");
  const [workspaceFilter, setWorkspaceFilter] = useState("all");
  const [search, setSearch] = useState("");

  const refresh = useCallback(async () => {
    setReports(getReports());
    const local = getCalculations();
    const cloud = await fetchCloudSaved();
    if (cloud === null) {
      setCloudState("local");
      setCalculations(local);
      return;
    }
    setCloudState("cloud");
    // Merge cloud + local, de-duplicated by title+created minute+tool.
    const seen = new Set(cloud.map((c) => `${c.tool}|${c.title}|${c.createdAt.slice(0, 16)}`));
    const merged = [
      ...cloud,
      ...local.filter((c) => !seen.has(`${c.tool}|${c.title}|${c.createdAt.slice(0, 16)}`)),
    ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    setCalculations(merged);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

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

  async function removeCalc(c: CalcItem) {
    if (!window.confirm(`Delete saved calculation "${c.title}"? This cannot be undone.`)) return;
    deleteCalculation(c.id);
    if (c.cloudId) await deleteCloudSaved(c.cloudId);
    void refresh();
  }

  return (
    <main className="mx-auto max-w-4xl space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-bold">Reports &amp; Saved History</h1>
        <p className="mt-1 text-sm text-slate-600">
          Every report and saved calculation you have created, in one place. Export any of
          them as PDF, Excel or CSV, or print a clean copy.
        </p>
        <p className="mt-1 text-xs text-slate-500">
          {cloudState === "loading"
            ? "Checking your account storage…"
            : cloudState === "cloud"
              ? "Signed in: saved calculations are stored in your account and follow you across devices."
              : "Not signed in (or demo mode): saved calculations are stored in this browser only. Sign in to keep them in your account."}
        </p>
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
          <div className="rounded-xl bg-slate-100 p-6 text-center dark:bg-slate-800/60">
            <p className="font-semibold">No reports yet</p>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">You have not generated any reports. Create one from the Economics workspace (Research &amp; Report Generator) or another workspace, and it will appear here. No sample reports are shown.</p>
          </div>
        ) : filteredReports.length === 0 ? (
          <p className="text-sm text-slate-500">No reports match this filter.</p>
        ) : (
          <ul className="space-y-3">
            {filteredReports.map((r) => (
              <li key={r.id} className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
                <p className="font-semibold">{r.title}</p>
                <p className="text-xs text-slate-500">{r.kind} · {new Date(r.createdAt).toLocaleString()}</p>
                <p className="mt-2 whitespace-pre-wrap text-sm">{r.summary}</p>
                <ExportBar
                  title={r.title}
                  rows={[["Kind", r.kind], ["Generated", new Date(r.createdAt).toLocaleString("en-GB")], ...flattenToRows(r.summary, "Report")]}
                />
                <button
                  type="button"
                  className="mt-2 text-xs font-semibold text-red-600 hover:underline dark:text-red-300"
                  onClick={() => {
                    if (window.confirm(`Delete report "${r.title}"? This cannot be undone.`)) {
                      deleteReport(r.id);
                      void refresh();
                    }
                  }}
                >
                  Delete report
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Saved calculations" desc="Calculations saved from the Finance, Accounting and Economics workspaces. Reopen one to see its inputs and result.">
        {calculations.length === 0 ? (
          <Note>No calculations saved yet. Open any workspace, run a tool (or press “Try a sample”), then press “Save result” — it will appear here.</Note>
        ) : filteredCalcs.length === 0 ? (
          <p className="text-sm text-slate-500">No calculations match this filter.</p>
        ) : (
          <ul className="space-y-3">
            {filteredCalcs.map((c) => (
              <li key={c.id} className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
                <p className="font-semibold">{c.title}</p>
                <p className="text-xs text-slate-500">
                  {c.tool} · {c.workspace} · {new Date(c.createdAt).toLocaleString()}
                  {c.cloudId ? " · in your account" : " · this browser"}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="button" className={`${btnGhostCls} px-3 py-1.5 text-xs`} onClick={() => setOpenId(openId === c.id ? null : c.id)}>
                    {openId === c.id ? "Hide details" : "Reopen"}
                  </button>
                  <button type="button" className="px-2 py-1.5 text-xs font-semibold text-red-600 hover:underline dark:text-red-300" onClick={() => void removeCalc(c)}>
                    Delete
                  </button>
                </div>
                {openId === c.id && (
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full text-sm">
                      <tbody>
                        {calcRows(c).map(([label, value], i) => (
                          <tr key={i} className="border-b border-slate-100 dark:border-slate-800">
                            <td className="py-1.5 pr-4 font-medium">{label}</td>
                            <td className="py-1.5 tabular-nums">{value}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <ExportBar title={c.title} rows={calcRows(c)} />
              </li>
            ))}
          </ul>
        )}
        <div className="mt-4">
          <button type="button" className={btnCls} onClick={() => void refresh()}>Refresh</button>
        </div>
      </Card>
    </main>
  );
}
