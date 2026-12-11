"use client";
import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, DragEvent } from "react";
import { Card, Field, ErrorBox, Note, btnCls, btnGhostCls, inputCls } from "../../components/ui";
import { getDocuments, addDocument } from "../../lib/store";
import type { DocRecord } from "../../lib/store";
import { checkUsage, incrementUsage } from "../../lib/usage";

const ACCEPTED = [".pdf", ".jpg", ".jpeg", ".png", ".webp", ".doc", ".docx", ".xls", ".xlsx", ".csv"];
const MAX_BYTES = 10 * 1024 * 1024;
type FileStatus = "queued" | "reading" | "parsed" | "failed";
type UploadEntry = { name: string; size: number; type: string; status: FileStatus; detail: string; rowCount: number | null; preview: string[][] };

function extOf(name: string): string {
  const i = name.lastIndexOf(".");
  return i >= 0 ? name.slice(i).toLowerCase() : "";
}

function parseCsvRows(text: string): string[][] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== "");
  if (!lines.length) throw new Error("File is empty — no rows to parse.");
  return lines.map((l) => l.split(",").map((c) => c.trim()));
}

function readFileText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Could not read the file."));
    reader.readAsText(file);
  });
}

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
        if (ext === ".csv") {
          const text = await readFileText(file);
          if (!text.trim()) throw new Error("File is empty or contains no readable text.");
          const parsedRows = parseCsvRows(text);
          update({ status: "parsed", detail: `Parsed ${parsedRows.length} row(s).`, rowCount: parsedRows.length, preview: parsedRows.slice(0, 5) });
          addDocument({ name: file.name, type: ext, size: file.size, status: "parsed" });
          incrementUsage("documents");
        } else if (ext === ".xlsx" || ext === ".xls" || ext === ".docx") {
          // Server-side parsing first (real binary parsing via /api/documents/parse);
          // fall back to reading the file as CSV text in the browser if the
          // server route is unavailable, and say so in the detail.
          type ServerParse = { rows?: string[][]; text?: string; sheetName?: string; error?: string };
          let parsed: ServerParse | null = null;
          try {
            const form = new FormData();
            form.append("file", file);
            const res = await fetch("/api/documents/parse", { method: "POST", body: form });
            parsed = (await res.json()) as ServerParse;
            if (!res.ok) parsed = null;
          } catch {
            parsed = null;
          }
          if (parsed && parsed.rows) {
            update({ status: "parsed", detail: `Parsed ${parsed.rows.length} row(s) server-side${parsed.sheetName ? ` (sheet: ${parsed.sheetName})` : ""}.`, rowCount: parsed.rows.length, preview: parsed.rows.slice(0, 5) });
          } else if (parsed && typeof parsed.text === "string") {
            update({ status: "parsed", detail: `Parsed server-side (${parsed.text.length} characters of text).`, rowCount: null, preview: parsed.text.split("\n").slice(0, 5).map((l) => [l]) });
          } else {
            const text = await readFileText(file);
            if (!text.trim()) throw new Error("File is empty or contains no readable text.");
            const parsedRows = parseCsvRows(text);
            update({ status: "parsed", detail: `Parsed ${parsedRows.length} row(s) (read as CSV text — server parsing was unavailable).`, rowCount: parsedRows.length, preview: parsedRows.slice(0, 5) });
          }
          addDocument({ name: file.name, type: ext, size: file.size, status: "parsed" });
          incrementUsage("documents");
        } else if (ext === ".pdf") {
          // Server-side text-layer extraction via unpdf (no API key).
          // A scanned PDF has no text layer: the route says so honestly
          // and no text is invented for it.
          update({ status: "reading", detail: "Extracting PDF text…" });
          type PdfParse = { text?: string; totalPages?: number; error?: string };
          let parsed: PdfParse | null = null;
          try {
            const form = new FormData();
            form.append("file", file);
            const res = await fetch("/api/documents/parse", { method: "POST", body: form });
            parsed = (await res.json()) as PdfParse;
          } catch {
            parsed = null;
          }
          if (parsed && typeof parsed.text === "string" && parsed.text.trim()) {
            update({
              status: "parsed",
              detail: `Extracted ${parsed.text.length} characters of text from ${parsed.totalPages ?? "?"} page(s).`,
              rowCount: null,
              preview: parsed.text.split("\n").filter((l) => l.trim()).slice(0, 20).map((l) => [l]),
            });
            addDocument({ name: file.name, type: ext, size: file.size, status: "parsed" });
          } else {
            update({
              status: "parsed",
              detail: parsed?.error ?? "Could not extract text from this PDF. The original file is preserved and no text was invented.",
              rowCount: null,
              preview: [],
            });
            addDocument({ name: file.name, type: ext, size: file.size, status: "stored" });
          }
          incrementUsage("documents");
        } else if ([".jpg", ".jpeg", ".png", ".webp"].includes(ext)) {
          // Client-side OCR with tesseract.js, dynamically imported so
          // it only loads when an image is actually uploaded. English
          // language data; runs entirely in the browser, no API key.
          update({ status: "reading", detail: "Running OCR in your browser…" });
          try {
            const { createWorker } = await import("tesseract.js");
            const worker = await createWorker("eng", undefined, {
              logger: (m) => {
                if (m.status === "recognizing text") {
                  update({ status: "reading", detail: `Running OCR in your browser… ${Math.round(m.progress * 100)}%` });
                }
              },
            });
            try {
              const { data } = await worker.recognize(file);
              const text = data.text.trim();
              if (text) {
                update({
                  status: "parsed",
                  detail: `OCR extracted ${text.length} characters of text from the image.`,
                  rowCount: null,
                  preview: text.split("\n").filter((l) => l.trim()).slice(0, 20).map((l) => [l]),
                });
                addDocument({ name: file.name, type: ext, size: file.size, status: "parsed" });
              } else {
                update({ status: "parsed", detail: "OCR finished but found no readable text in this image. The original file is preserved and no text was invented." });
                addDocument({ name: file.name, type: ext, size: file.size, status: "stored" });
              }
            } finally {
              await worker.terminate();
            }
          } catch {
            update({ status: "parsed", detail: "OCR failed for this image. The original file is preserved and no text was invented." });
            addDocument({ name: file.name, type: ext, size: file.size, status: "stored" });
          }
          incrementUsage("documents");
        } else {
          // .doc
          update({ status: "parsed", detail: "Original file preserved. Text extraction for this format is not available — no text was extracted and none was invented." });
          addDocument({ name: file.name, type: ext, size: file.size, status: "stored" });
          incrementUsage("documents");
        }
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
