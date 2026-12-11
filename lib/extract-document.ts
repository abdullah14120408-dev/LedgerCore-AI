// LedgerCore AI — shared document extraction (browser side).
// Single implementation used by My Documents and by the upload control
// inside every tool, so extraction behaviour never diverges:
// - CSV: parsed in the browser
// - XLSX/XLS/DOCX/PDF: parsed server-side via /api/documents/parse
//   (PDF text comes from the PDF text layer via unpdf; a scanned PDF
//   has no text layer and that is reported honestly, never invented)
// - Images: OCR in the browser via tesseract.js (dynamic import,
//   English), no API key
// - .doc: no extraction available; reported as stored-only

export const ACCEPTED_EXTENSIONS = [
  ".pdf",
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".doc",
  ".docx",
  ".xls",
  ".xlsx",
  ".csv",
];
export const MAX_FILE_BYTES = 10 * 1024 * 1024;

export type ExtractedDocument = {
  fileName: string;
  /** Extracted plain text, when the file yielded text. */
  text?: string;
  /** Extracted tabular rows, when the file yielded rows. */
  rows?: string[][];
  /** Human-readable summary of what happened. */
  detail: string;
  /** True when no text/rows could be extracted (file preserved as-is). */
  storedOnly: boolean;
  rowCount: number | null;
  preview: string[][];
};

export function extOf(name: string): string {
  const i = name.lastIndexOf(".");
  return i >= 0 ? name.slice(i).toLowerCase() : "";
}

export function parseCsvRows(text: string): string[][] {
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

/** Validate type/size. Returns an error message, or null when acceptable. */
export function validateUploadFile(file: File): string | null {
  const ext = extOf(file.name);
  if (!ACCEPTED_EXTENSIONS.includes(ext)) {
    return `Unsupported file type "${ext}". Accepted: ${ACCEPTED_EXTENSIONS.join(", ")}`;
  }
  if (file.size > MAX_FILE_BYTES) {
    return `File is ${(file.size / 1024 / 1024).toFixed(2)} MB — the limit is 10 MB per file.`;
  }
  if (file.size === 0) return "File is empty.";
  return null;
}

/**
 * Extract text/rows from one already-validated file.
 * `onStatus` receives progress messages (PDF extraction, OCR %).
 * Throws only for unreadable/empty files, matching My Documents.
 */
export async function extractDocument(
  file: File,
  onStatus?: (detail: string) => void,
): Promise<ExtractedDocument> {
  const ext = extOf(file.name);
  const base = { fileName: file.name, storedOnly: false, rowCount: null as number | null, preview: [] as string[][] };

  if (ext === ".csv") {
    const text = await readFileText(file);
    if (!text.trim()) throw new Error("File is empty or contains no readable text.");
    const rows = parseCsvRows(text);
    return {
      ...base,
      text,
      rows,
      detail: `Parsed ${rows.length} row(s).`,
      rowCount: rows.length,
      preview: rows.slice(0, 5),
    };
  }

  if (ext === ".xlsx" || ext === ".xls" || ext === ".docx") {
    // Server-side parsing first (real binary parsing via
    // /api/documents/parse); fall back to reading the file as CSV text
    // in the browser if the server route is unavailable, and say so.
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
      return {
        ...base,
        text: parsed.rows.map((r) => r.join(",")).join("\n"),
        rows: parsed.rows,
        detail: `Parsed ${parsed.rows.length} row(s) server-side${parsed.sheetName ? ` (sheet: ${parsed.sheetName})` : ""}.`,
        rowCount: parsed.rows.length,
        preview: parsed.rows.slice(0, 5),
      };
    }
    if (parsed && typeof parsed.text === "string") {
      return {
        ...base,
        text: parsed.text,
        detail: `Parsed server-side (${parsed.text.length} characters of text).`,
        preview: parsed.text.split("\n").slice(0, 5).map((l) => [l]),
      };
    }
    const text = await readFileText(file);
    if (!text.trim()) throw new Error("File is empty or contains no readable text.");
    const rows = parseCsvRows(text);
    return {
      ...base,
      text,
      rows,
      detail: `Parsed ${rows.length} row(s) (read as CSV text — server parsing was unavailable).`,
      rowCount: rows.length,
      preview: rows.slice(0, 5),
    };
  }

  if (ext === ".pdf") {
    onStatus?.("Extracting PDF text…");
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
      return {
        ...base,
        text: parsed.text,
        detail: `Extracted ${parsed.text.length} characters of text from ${parsed.totalPages ?? "?"} page(s).`,
        preview: parsed.text.split("\n").filter((l) => l.trim()).slice(0, 20).map((l) => [l]),
      };
    }
    return {
      ...base,
      storedOnly: true,
      detail:
        parsed?.error ??
        "Could not extract text from this PDF. The original file is preserved and no text was invented.",
    };
  }

  if ([".jpg", ".jpeg", ".png", ".webp"].includes(ext)) {
    onStatus?.("Running OCR in your browser…");
    try {
      const { createWorker } = await import("tesseract.js");
      const worker = await createWorker("eng", undefined, {
        logger: (m) => {
          if (m.status === "recognizing text") {
            onStatus?.(`Running OCR in your browser… ${Math.round(m.progress * 100)}%`);
          }
        },
      });
      try {
        const { data } = await worker.recognize(file);
        const text = data.text.trim();
        if (text) {
          return {
            ...base,
            text,
            detail: `OCR extracted ${text.length} characters of text from the image.`,
            preview: text.split("\n").filter((l) => l.trim()).slice(0, 20).map((l) => [l]),
          };
        }
        return {
          ...base,
          storedOnly: true,
          detail: "OCR finished but found no readable text in this image. The original file is preserved and no text was invented.",
        };
      } finally {
        await worker.terminate();
      }
    } catch {
      return {
        ...base,
        storedOnly: true,
        detail: "OCR failed for this image. The original file is preserved and no text was invented.",
      };
    }
  }

  // .doc
  return {
    ...base,
    storedOnly: true,
    detail: "Original file preserved. Text extraction for this format is not available — no text was extracted and none was invented.",
  };
}

/** Plain-text form of an extraction, for filling text/CSV inputs. */
export function extractedToText(result: { text?: string; rows?: string[][] }): string {
  if (result.text) return result.text;
  if (result.rows) return result.rows.map((r) => r.join(",")).join("\n");
  return "";
}
