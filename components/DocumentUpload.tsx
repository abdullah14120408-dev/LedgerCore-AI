"use client";
// Shared upload + extraction control used inside every tool panel.
// Extraction only — files are NOT uploaded to Storage from tools
// (that stays in My Documents). Uses the same extraction code as
// My Documents (lib/extract-document.ts).

import { useRef, useState } from "react";
import type { ChangeEvent, DragEvent } from "react";
import { btnGhostCls, ErrorBox } from "./ui";
import { SAMPLES, type SampleKind } from "../lib/samples";
import {
  ACCEPT_ATTR,
  MAX_FILE_MB,
  extractDocument,
  validateUploadFile,
  type ExtractedDocument,
} from "../lib/extract-document";

export type ExtractedPayload = { fileName: string; text?: string; rows?: string[][] };

export default function DocumentUpload({
  label = "Upload a document to extract its data",
  onExtracted,
  onNoText,
  sample,
}: {
  label?: string;
  onExtracted?: (result: ExtractedPayload) => void;
  /** Workspace sample document for the "Try a sample" button. */
  sample?: SampleKind;
  /** Called when no text could be extracted (e.g. scanned PDF), with the reason. */
  onNoText?: (detail: string) => void;
}) {
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<ExtractedDocument | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  async function handleFile(file: File) {
    setError("");
    setResult(null);
    const invalid = validateUploadFile(file);
    if (invalid) {
      setStatus("");
      setError(invalid);
      return;
    }
    setStatus(`Reading ${file.name}…`);
    try {
      const extracted = await extractDocument(file, (detail) => setStatus(detail));
      setResult(extracted);
      setStatus("");
      if (!extracted.storedOnly) {
        onExtracted?.({ fileName: extracted.fileName, text: extracted.text, rows: extracted.rows });
      } else {
        onNoText?.(extracted.detail);
      }
    } catch (e) {
      setStatus("");
      setError(e instanceof Error ? e.message : "Could not parse this file — it may be corrupt.");
    }
  }

  function onInputChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) void handleFile(file);
    e.target.value = "";
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void handleFile(file);
  }

  const textLines = result?.text
    ? result.text.split("\n").filter((l) => l.trim()).slice(0, 20)
    : [];

  return (
    <div className="mb-4 rounded-xl border border-blue-100 bg-blue-50/60 p-4">
      <p className="text-sm font-semibold">{label}</p>
      <p className="mt-1 text-xs text-slate-500">
        PDF (including scanned — OCR in your browser), image, Excel, Word, CSV, TSV or
        TXT — max {MAX_FILE_MB} MB. Big files are read in your browser; extracted data
        appears below and fills the fields. Nothing is invented.
      </p>
      <div
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
        onClick={() => inputRef.current?.click()}
        className={`mt-3 cursor-pointer rounded-xl border-2 border-dashed p-4 text-center text-sm ${dragOver ? "border-blue-700 bg-white" : "border-slate-300 bg-white"}`}
      >
        Drop a file here, or click to choose a file
      </div>
      <input
        ref={inputRef}
        className="hidden"
        type="file"
        accept={ACCEPT_ATTR}
        onChange={onInputChange}
      />
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={btnGhostCls} onClick={() => inputRef.current?.click()}>
          Choose file
        </button>
        {sample && (
          <button
            type="button"
            className={btnGhostCls}
            onClick={() => {
              const s = SAMPLES[sample];
              setError("");
              setStatus("");
              setResult({ fileName: s.fileName, text: s.text, rowCount: null, preview: [], storedOnly: false, detail: "Sample data loaded — fields filled from the sample document." } as ExtractedDocument);
              onExtracted?.({ fileName: s.fileName, text: s.text });
            }}
          >
            Try a sample
          </button>
        )}
      </div>
      {status && <p className="mt-3 text-sm text-slate-600">{status}</p>}
      <ErrorBox msg={error} />
      {result && (
        <div className="mt-3 rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-sm">
            <span className="font-semibold">{result.fileName}</span> — {result.detail}
          </p>
          {result.rowCount !== null && <p className="mt-1 text-sm">Rows: {result.rowCount}</p>}
          {result.rows && result.rows.length > 0 ? (
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-xs">
                <tbody>
                  {result.rows.slice(0, 20).map((row, ri) => (
                    <tr key={ri}>
                      {row.map((cell, ci) => (
                        <td key={ci} className="border-b px-2 py-1">{cell}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              {result.rows.length > 20 && (
                <p className="mt-1 text-xs text-slate-500">Showing first 20 of {result.rows.length} rows.</p>
              )}
            </div>
          ) : textLines.length > 0 ? (
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-xs">
                <tbody>
                  {textLines.map((line, i) => (
                    <tr key={i}>
                      <td className="border-b px-2 py-1">{line}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
