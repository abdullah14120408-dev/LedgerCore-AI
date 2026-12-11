"use client";
import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, DragEvent } from "react";
import { Card, Field, ErrorBox, Note, btnCls, btnGhostCls, inputCls } from "../../components/ui";
import { getDocuments, addDocument } from "../../lib/store";
import type { DocRecord } from "../../lib/store";
import { checkUsage, incrementUsage } from "../../lib/usage";
import {
  ACCEPTED_EXTENSIONS as ACCEPTED,
  MAX_FILE_BYTES as MAX_BYTES,
  extOf,
  extractDocument,
} from "../../lib/extract-document";

type FileStatus = "queued" | "reading" | "parsed" | "failed";
type UploadEntry = { name: string; size: number; type: string; status: FileStatus; detail: string; rowCount: number | null; preview: string[][] };

export default function DocumentsPage() {
  const [docs, setDocs] = useState<DocRecord[]>([]);
  const [uploads, setUploads] = useState<UploadEntry[]>([]);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { setDocs(getDocuments()); }, []);

  async function handleFiles(files: FileList | File[]) {
    setError("");
    const list = Array.from(files);
    if (!list.length) return;
    for (const file of list) {
      const ext = extOf(file.name);
      if (!ACCEPTED.includes(ext)) {
        setUploads((prev) => [...prev, { name: file.name, size: file.size, type: ext || "unknown", status: "failed", detail: `Unsupported file type "${ext}". Accepted: ${ACCEPTED.join(", ")}`, rowCount: null, preview: [] }]);
        continue;
      }
      if (file.size > MAX_BYTES) {
        setUploads((prev) => [...prev, { name: file.name, size: file.size, type: ext, status: "failed", detail: `File is ${(file.size / 1024 / 1024).toFixed(2)} MB — the limit is 10 MB per file.`, rowCount: null, preview: [] }]);
        continue;
      }
      if (file.size === 0) {
        setUploads((prev) => [...prev, { name: file.name, size: file.size, type: ext, status: "failed", detail: "File is empty.", rowCount: null, preview: [] }]);
        continue;
      }
      const usage = checkUsage("documents");
      if (!usage.allowed) {
        setError(`Document limit reached for your plan (${usage.plan}): ${usage.used}/${usage.limit} used this month. No more documents can be added until the limit resets.`);
        break;
      }
      const entry: UploadEntry = { name: file.name, size: file.size, type: ext, status: "queued", detail: "Queued.", rowCount: null, preview: [] };
      setUploads((prev) => [...prev, entry]);
      const update = (patch: Partial<UploadEntry>) => setUploads((prev) => prev.map((u) => (u.name === file.name && u.size === file.size ? { ...u, ...patch } : u)));
      update({ status: "reading", detail: "Reading file…" });
      try {
        // Shared extraction (lib/extract-document.ts) — the same code
        // the upload control inside every tool uses.
        const extracted = await extractDocument(file, (detail) =>
          update({ status: "reading", detail }),
        );
        update({
          status: "parsed",
          detail: extracted.detail,
          rowCount: extracted.rowCount,
          preview: extracted.preview,
        });
        addDocument({
          name: file.name,
          type: ext,
          size: file.size,
          status: extracted.storedOnly ? "stored" : "parsed",
        });
        incrementUsage("documents");
        // Best-effort Supabase Storage upload (needs sign-in and a
        // private "documents" bucket). A failure here never fails the
        // local save above; it is reported on the entry instead.
        try {
          const form = new FormData();
          form.append("file", file);
          const res = await fetch("/api/documents/upload", { method: "POST", body: form });
          const data = (await res.json()) as { storagePath?: string; error?: string };
          const appendDetail = (extra: string) =>
            setUploads((prev) => prev.map((u) => (u.name === file.name && u.size === file.size ? { ...u, detail: `${u.detail} ${extra}` } : u)));
          if (res.ok && data.storagePath) {
            appendDetail(`Stored in Supabase Storage (${data.storagePath}).`);
          } else if (data.error && !data.error.includes("Sign in first")) {
            appendDetail(`Saved locally only — Supabase Storage upload failed: ${data.error}`);
          }
        } catch {
          // Offline / route unavailable: local save already stands.
        }
      } catch (e) {
        update({ status: "failed", detail: e instanceof Error ? e.message : "Could not parse this file — it may be corrupt." });
        continue;
      }
      setDocs(getDocuments());
    }
  }

  function onInputChange(e: ChangeEvent<HTMLInputElement>) {
    if (e.target.files) void handleFiles(e.target.files);
    e.target.value = "";
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragOver(false);
    void handleFiles(e.dataTransfer.files);
  }

  const filtered = docs.filter((d) => {
    const q = search.trim().toLowerCase();
    const matchesSearch = !q || d.name.toLowerCase().includes(q) || d.status.toLowerCase().includes(q);
    const matchesType = typeFilter === "all" || d.type === typeFilter;
    return matchesSearch && matchesType;
  });
  const typeOptions = Array.from(new Set(docs.map((d) => d.type)));

  return (
    <main className="mx-auto max-w-4xl space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-bold">Documents</h1>
        <p className="mt-1 text-sm text-slate-600">Upload and parse your documents. CSV, XLSX and DOCX files are parsed, PDF text is extracted from the PDF itself, and image text is extracted with OCR in your browser.</p>
      </div>

      <Card title="Upload documents" desc="Drag files here or choose them. Accepted: .pdf, .jpg, .jpeg, .png, .webp, .doc, .docx, .xls, .xlsx, .csv — max 10 MB per file.">
        <div className="space-y-4">
          <div
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={onDrop}
            onClick={() => inputRef.current?.click()}
            className={`cursor-pointer rounded-xl border-2 border-dashed p-8 text-center text-sm ${dragOver ? "border-slate-900 bg-slate-50" : "border-slate-300"}`}
          >
            <p className="font-semibold">Drop files here, or click to choose files</p>
            <p className="mt-1 text-slate-500">Multiple files allowed. Upload progress is not simulated — each file shows its real state: queued, reading, parsed or failed.</p>
          </div>
          <input ref={inputRef} className="hidden" type="file" multiple accept={ACCEPTED.join(",")} onChange={onInputChange} />
          <button className={btnGhostCls} onClick={() => inputRef.current?.click()}>Choose files</button>
          <ErrorBox msg={error} />
          {uploads.length > 0 && (
            <ul className="space-y-3">
              {uploads.map((u, i) => (
                <li key={`${u.name}-${i}`} className="rounded-xl border border-slate-200 p-4">
                  <p className="font-semibold">{u.name} <span className="font-normal text-slate-500">({(u.size / 1024).toFixed(1)} KB · {u.type})</span></p>
                  <p className="mt-1 text-sm">Status: <span className="font-semibold">{u.status}</span> — {u.detail}</p>
                  {u.rowCount !== null && <p className="mt-1 text-sm">Rows: {u.rowCount}</p>}
                  {u.preview.length > 0 && (
                    <div className="mt-2 overflow-x-auto"><table className="w-full text-xs"><tbody>{u.preview.map((row, ri) => <tr key={ri}>{row.map((cell, ci) => <td key={ci} className="border-b px-2 py-1">{cell}</td>)}</tr>)}</tbody></table></div>
                  )}
                </li>
              ))}
            </ul>
          )}
          <Note>PDF text is extracted from the PDF text layer and image text is extracted with OCR in your browser (English). A scanned PDF without a text layer cannot be read yet — the original is preserved and no text is invented for it.</Note>
        </div>
      </Card>

      <Card title="Your documents" desc="Stored document metadata, from your own uploads only.">
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Search"><input className={inputCls} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name or status" /></Field>
            <Field label="Filter by type">
              <select className={inputCls} value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
                <option value="all">All types</option>
                {typeOptions.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </Field>
          </div>
          {filtered.length === 0 ? (
            <p className="text-sm text-slate-500">{docs.length === 0 ? "No documents yet. Upload a file above to get started." : "No documents match this search or filter."}</p>
          ) : (
            <ul className="space-y-2">
              {filtered.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 px-4 py-3 text-sm">
                  <span><span className="font-semibold">{d.name}</span> <span className="text-slate-500">· {d.type} · {(d.size / 1024).toFixed(1)} KB · {d.status}</span></span>
                  <span className="text-xs text-slate-500">{new Date(d.createdAt).toLocaleString()}</span>
                </li>
              ))}
            </ul>
          )}
          <button className={btnCls} onClick={() => setDocs(getDocuments())}>Refresh list</button>
        </div>
      </Card>
    </main>
  );
}
