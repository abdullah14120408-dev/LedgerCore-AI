// LedgerCore AI — shared document extraction (browser side).
// Single implementation used by My Documents and by the upload control
// inside every tool, so extraction behaviour never diverges.
//
// Files are parsed IN THE BROWSER wherever possible, so big files are
// not rejected by server upload limits and data never has to leave
// the user's machine to be read:
// - CSV/TSV/TXT: delimiter-detecting parser (quoted fields, ; \t | ,)
// - XLSX/XLS: SheetJS in the browser, every sheet
// - DOCX: mammoth (server for small files, browser build for big)
// - PDF: pdf.js text layer with visual line reconstruction; when a
//   PDF has no (or almost no) text layer — a scanned PDF — its pages
//   are rendered to canvas and OCR'd with tesseract.js
// - Images (jpg/png/webp/bmp/gif/tiff): OCR via tesseract.js
// - .doc (legacy binary Word): no reliable reader; reported honestly
// Type is decided by file CONTENT (magic bytes) first and extension
// second, so a file with a wrong/missing extension or MIME type is
// still read correctly. Nothing is ever invented: unreadable files
// say exactly why.

import { parseDelimitedText } from "./delimited.ts";

export const ACCEPTED_EXTENSIONS = [
  ".pdf",
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".bmp",
  ".gif",
  ".tif",
  ".tiff",
  ".doc",
  ".docx",
  ".xls",
  ".xlsx",
  ".csv",
  ".tsv",
  ".txt",
  ".md",
];
export const MAX_FILE_MB = 25;
export const MAX_FILE_BYTES = MAX_FILE_MB * 1024 * 1024;
/** For <input accept>: extensions plus MIME types, so a correctly-typed
 * file with a wrong extension can still be picked. */
export const ACCEPT_ATTR = [
  ...ACCEPTED_EXTENSIONS,
  "application/pdf",
  "image/*",
  "text/plain",
  "text/csv",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
].join(",");

const ACCEPTED_MIME = /^(application\/pdf|image\/(jpeg|png|webp|bmp|gif|tiff)|text\/(plain|csv|tab-separated-values|markdown)|application\/vnd\.ms-excel|application\/vnd\.openxmlformats-officedocument\.(spreadsheetml\.sheet|wordprocessingml\.document)|application\/msword)$/;

export type ExtractedDocument = {
  fileName: string;
  /** Extracted plain text, when the file yielded text. */
  text?: string;
  /** Extracted tabular rows (ALL rows, not just the preview). */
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

/** Backwards-compatible name; now delimiter-detecting with quote support. */
export function parseCsvRows(text: string): string[][] {
  return parseDelimitedText(text);
}

async function readFileText(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buf);
  } catch {
    // Older Windows/Excel exports are often windows-1252.
    return new TextDecoder("windows-1252").decode(buf);
  }
}

/** Validate type/size. Returns an error message, or null when acceptable. */
export function validateUploadFile(file: File): string | null {
  if (file.size === 0) return "File is empty.";
  if (file.size > MAX_FILE_BYTES) {
    return `File is ${(file.size / 1024 / 1024).toFixed(2)} MB — the limit is ${MAX_FILE_MB} MB per file. Try splitting it or saving a smaller copy.`;
  }
  const ext = extOf(file.name);
  if (ACCEPTED_EXTENSIONS.includes(ext)) return null;
  if (!ext || ACCEPTED_MIME.test(file.type)) return null; // content sniffing decides
  return `Unsupported file type "${ext}". Accepted: PDF, image (JPG/PNG/WebP/BMP/GIF/TIFF), Excel, Word, CSV, TSV or TXT — up to ${MAX_FILE_MB} MB.`;
}

type FileKind = "pdf" | "image" | "zip-office" | "ole-office" | "text" | "unknown";

/** Decide what a file really is from its first bytes, not its name. */
async function sniffKind(file: File): Promise<FileKind> {
  const head = new Uint8Array(await file.slice(0, 8192).arrayBuffer());
  const starts = (bytes: number[], offset = 0) =>
    bytes.every((b, i) => head[offset + i] === b);
  const ascii = (s: string, offset = 0) =>
    [...s].every((c, i) => head[offset + i] === c.charCodeAt(0));
  if (ascii("%PDF")) return "pdf";
  if (starts([0x89, 0x50, 0x4e, 0x47])) return "image"; // PNG
  if (starts([0xff, 0xd8, 0xff])) return "image"; // JPEG
  if (ascii("GIF8")) return "image";
  if (ascii("BM")) return "image"; // BMP
  if (starts([0x49, 0x49, 0x2a, 0x00]) || starts([0x4d, 0x4d, 0x00, 0x2a])) return "image"; // TIFF
  if (ascii("RIFF") && ascii("WEBP", 8)) return "image";
  if (starts([0x50, 0x4b, 0x03, 0x04])) return "zip-office"; // xlsx/docx zip
  if (starts([0xd0, 0xcf, 0x11, 0xe0])) return "ole-office"; // xls/doc
  if (!head.includes(0)) return "text";
  return "unknown";
}

type Base = Omit<ExtractedDocument, "detail">;
function makeBase(file: File): Base {
  return { fileName: file.name, storedOnly: false, rowCount: null, preview: [] };
}

function rowsResult(base: Base, rows: string[][], detail: string): ExtractedDocument {
  return {
    ...base,
    // Keep a text form for text-filling tools, but don't build a giant
    // string for huge sheets — tools that need rows get `rows` itself.
    text: rows.length <= 20000 ? rows.map((r) => r.join(",")).join("\n") : undefined,
    rows,
    detail,
    rowCount: rows.length,
    preview: rows.slice(0, 5),
  };
}

function textResult(base: Base, text: string, detail: string): ExtractedDocument {
  return {
    ...base,
    text,
    detail,
    preview: text.split("\n").filter((l) => l.trim()).slice(0, 20).map((l) => [l]),
  };
}

async function serverParse(file: File): Promise<{ rows?: string[][]; text?: string; sheetName?: string; error?: string } | null> {
  try {
    const form = new FormData();
    form.append("file", file);
    const res = await fetch("/api/documents/parse", { method: "POST", body: form });
    const data = (await res.json()) as { rows?: string[][]; text?: string; sheetName?: string; error?: string };
    return res.ok ? data : null;
  } catch {
    return null;
  }
}

async function extractSpreadsheet(file: File, base: Base): Promise<ExtractedDocument> {
  try {
    const XLSX = await import("xlsx");
    const workbook = XLSX.read(await file.arrayBuffer(), { type: "array" });
    if (!workbook.SheetNames.length) throw new Error("The spreadsheet has no sheets.");
    const rows: string[][] = [];
    for (const sheetName of workbook.SheetNames) {
      const sheetRows = XLSX.utils.sheet_to_json<string[]>(workbook.Sheets[sheetName], {
        header: 1,
        defval: "",
        raw: false,
      }) as string[][];
      if (workbook.SheetNames.length > 1) rows.push([`Sheet: ${sheetName}`]);
      for (const r of sheetRows) {
        const cells = Array.isArray(r) ? r.map(String) : [String(r)];
        if (cells.some((c) => c.trim() !== "")) rows.push(cells);
      }
    }
    if (!rows.length) throw new Error("The spreadsheet contains no data rows.");
    return rowsResult(
      base,
      rows,
      `Parsed ${rows.length} row(s) from ${workbook.SheetNames.length} sheet(s): ${workbook.SheetNames.join(", ")}.`,
    );
  } catch (e) {
    if (file.size <= 4 * 1024 * 1024) {
      const parsed = await serverParse(file);
      if (parsed?.rows) return rowsResult(base, parsed.rows, `Parsed ${parsed.rows.length} row(s) server-side.`);
    }
    throw new Error(
      e instanceof Error && /no sheets|no data/.test(e.message)
        ? e.message
        : "This Excel file could not be read — it may be corrupt or password-protected. Try saving it again as .xlsx or .csv.",
    );
  }
}

async function extractDocx(file: File, base: Base): Promise<ExtractedDocument> {
  if (file.size <= 4 * 1024 * 1024) {
    const parsed = await serverParse(file);
    if (parsed && typeof parsed.text === "string" && parsed.text.trim()) {
      return textResult(base, parsed.text, `Extracted ${parsed.text.length} characters of text from the Word document.`);
    }
  }
  try {
    const mammoth = (await import("mammoth/mammoth.browser.js")).default;
    const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    if (!result.value.trim()) throw new Error("empty");
    return textResult(base, result.value, `Extracted ${result.value.length} characters of text from the Word document.`);
  } catch {
    throw new Error(
      "This Word file could not be read — it may be corrupt, password-protected, or an old .doc file. Try saving it as .docx or PDF.",
    );
  }
}

/** One shared tesseract worker for images and scanned-PDF pages. */
async function ocrImages(
  images: (File | Blob)[],
  onStatus?: (detail: string) => void,
  label = "image",
): Promise<string> {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng", undefined, {
    logger: (m) => {
      if (m.status === "recognizing text") {
        onStatus?.(`Running OCR in your browser… ${Math.round(m.progress * 100)}%`);
      }
    },
  });
  try {
    const texts: string[] = [];
    for (let i = 0; i < images.length; i++) {
      if (images.length > 1) onStatus?.(`OCR page ${i + 1} of ${images.length}…`);
      const { data } = await worker.recognize(images[i]);
      if (data.text.trim()) texts.push(data.text.trim());
    }
    void label;
    return texts.join("\n");
  } finally {
    await worker.terminate();
  }
}

async function extractImage(file: File, base: Base, onStatus?: (d: string) => void): Promise<ExtractedDocument> {
  onStatus?.("Running OCR in your browser…");
  try {
    let source: File | Blob = file;
    // Formats tesseract may not decode directly (webp/bmp/gif) are
    // re-encoded to PNG through a canvas first. TIFF cannot be decoded
    // by the browser, so it goes to tesseract as-is (it supports TIFF).
    const ext = extOf(file.name);
    if (![".tif", ".tiff", ".png", ".jpg", ".jpeg"].includes(ext)) {
      try {
        const bitmap = await createImageBitmap(file);
        const canvas = document.createElement("canvas");
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        canvas.getContext("2d")?.drawImage(bitmap, 0, 0);
        source = await new Promise<Blob>((resolve, reject) =>
          canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("encode"))), "image/png"),
        );
      } catch {
        source = file;
      }
    }
    const text = await ocrImages([source], onStatus);
    if (text) return textResult(base, text, `OCR extracted ${text.length} characters of text from the image.`);
    return {
      ...base,
      storedOnly: true,
      detail: "OCR finished but found no readable text in this image. Try a clearer, straight-on photo or scan. No text was invented.",
    };
  } catch {
    return {
      ...base,
      storedOnly: true,
      detail: "OCR failed for this image. Try a JPG or PNG version of it. No text was invented.",
    };
  }
}

const MAX_OCR_PDF_PAGES = 10;

async function extractPdf(file: File, base: Base, onStatus?: (d: string) => void): Promise<ExtractedDocument> {
  onStatus?.("Reading PDF…");
  try {
    const pdfjs = await import("pdfjs-dist");
    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      "pdfjs-dist/build/pdf.worker.min.mjs",
      import.meta.url,
    ).toString();
    const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    const totalPages = doc.numPages;

    // Text layer, reconstructed in visual line order.
    const pageTexts: string[] = [];
    for (let p = 1; p <= totalPages; p++) {
      const page = await doc.getPage(p);
      const content = await page.getTextContent();
      const rawItems = content.items as {
        str?: string;
        transform?: number[];
        width?: number;
      }[];
      const items = rawItems
        .filter((it) => it.str && it.str.trim() !== "" && it.transform)
        .map((it) => ({
          str: it.str as string,
          x: (it.transform as number[])[4],
          y: (it.transform as number[])[5],
          end: (it.transform as number[])[4] + (it.width || 0),
          fontSize: Math.abs((it.transform as number[])[3]) || 12,
        }))
        .sort((a, b) => b.y - a.y || a.x - b.x);
      const lines: { y: number; parts: typeof items }[] = [];
      for (const it of items) {
        const tol = Math.max(2, it.fontSize * 0.6);
        const line = lines.find((l) => Math.abs(l.y - it.y) <= tol);
        if (line) line.parts.push(it);
        else lines.push({ y: it.y, parts: [it] });
      }
      pageTexts.push(
        lines
          .sort((a, b) => b.y - a.y)
          .map((line) => {
            const parts = line.parts.sort((a, b) => a.x - b.x);
            let out = "";
            let prevEnd: number | null = null;
            for (const part of parts) {
              if (prevEnd !== null && part.x - prevEnd > 1 && !out.endsWith(" ") && !part.str.startsWith(" ")) out += " ";
              out += part.str;
              prevEnd = part.end;
            }
            return out.replace(/\s+/g, " ").trim();
          })
          .filter(Boolean)
          .join("\n"),
      );
    }
    const textLayer = pageTexts.filter(Boolean).join("\n").trim();
    // A real text layer has substantial text; a scanned PDF has none
    // (or a stray stamp/watermark). Below ~40 chars/page, OCR instead.
    if (textLayer.length >= Math.max(40, totalPages * 40)) {
      return textResult(base, textLayer, `Extracted ${textLayer.length} characters of text from ${totalPages} page(s).`);
    }

    // Scanned PDF: render pages and OCR them.
    const pagesToOcr = Math.min(totalPages, MAX_OCR_PDF_PAGES);
    onStatus?.(`This PDF looks scanned — running OCR on ${pagesToOcr} page(s)…`);
    const images: Blob[] = [];
    for (let p = 1; p <= pagesToOcr; p++) {
      const page = await doc.getPage(p);
      const viewport = page.getViewport({ scale: 2 });
      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      await page.render({ canvas, viewport }).promise;
      images.push(
        await new Promise<Blob>((resolve, reject) =>
          canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("render"))), "image/png"),
        ),
      );
    }
    const ocrText = await ocrImages(images, onStatus, "page");
    const combined = [textLayer, ocrText].filter(Boolean).join("\n").trim();
    if (combined) {
      const note =
        totalPages > MAX_OCR_PDF_PAGES
          ? ` Only the first ${MAX_OCR_PDF_PAGES} of ${totalPages} pages were OCR'd.`
          : "";
      return textResult(
        base,
        combined,
        `Scanned PDF read by OCR: ${combined.length} characters from ${pagesToOcr} page(s).${note} Check the figures below against the document — OCR can misread digits.`,
      );
    }
    return {
      ...base,
      storedOnly: true,
      detail: "OCR found no readable text in this scanned PDF. Try a clearer scan. No text was invented.",
    };
  } catch (e) {
    // Browser PDF reading failed (e.g. password-protected). Small files
    // get one server-side attempt before giving an honest error.
    if (file.size <= 4 * 1024 * 1024) {
      const parsed = await serverParse(file);
      if (parsed && typeof parsed.text === "string" && parsed.text.trim()) {
        return textResult(base, parsed.text, `Extracted ${parsed.text.length} characters of text from the PDF.`);
      }
    }
    const msg = e instanceof Error ? e.message : "";
    return {
      ...base,
      storedOnly: true,
      detail: /password/i.test(msg)
        ? "This PDF is password-protected, so it cannot be read. Remove the password and upload it again."
        : "This PDF could not be read — it may be corrupt. Try saving or exporting it again. No text was invented.",
    };
  }
}

/**
 * Extract text/rows from one already-validated file.
 * `onStatus` receives progress messages (PDF reading, OCR %).
 */
export async function extractDocument(
  file: File,
  onStatus?: (detail: string) => void,
): Promise<ExtractedDocument> {
  const ext = extOf(file.name);
  const base = makeBase(file);
  const kind = await sniffKind(file);

  if (kind === "pdf" || ext === ".pdf") return extractPdf(file, base, onStatus);
  if (kind === "image") return extractImage(file, base, onStatus);
  if (kind === "zip-office") {
    // xlsx and docx are both zip containers; extension decides, and a
    // wrong guess falls through to the other reader.
    if (ext === ".docx") return extractDocx(file, base);
    try {
      return await extractSpreadsheet(file, base);
    } catch {
      return extractDocx(file, base);
    }
  }
  if (kind === "ole-office") {
    if (ext === ".doc") {
      return {
        ...base,
        storedOnly: true,
        detail:
          "This is an old-format Word (.doc) file, which cannot be read reliably. Open it in Word and save as .docx or PDF, then upload again. The original file is preserved.",
      };
    }
    return extractSpreadsheet(file, base);
  }
  if (kind === "text" || [".csv", ".tsv", ".txt", ".md"].includes(ext)) {
    const text = await readFileText(file);
    if (!text.trim()) throw new Error("File is empty or contains no readable text.");
    const rows = parseDelimitedText(text, ext === ".tsv" ? "\t" : undefined);
    if (ext === ".txt" || ext === ".md") {
      return { ...textResult(base, text, `Read ${text.length} characters of text.`), rows, rowCount: rows.length };
    }
    return { ...rowsResult(base, rows, `Parsed ${rows.length} row(s).`), text };
  }
  if ([".jpg", ".jpeg", ".png", ".webp", ".bmp", ".gif", ".tif", ".tiff"].includes(ext)) {
    return extractImage(file, base, onStatus);
  }
  throw new Error(
    "This file's contents do not match a supported format (PDF, image, Excel, Word, CSV, TSV or TXT). It may be corrupt or a different file renamed.",
  );
}

/** Plain-text form of an extraction, for filling text/CSV inputs. */
export function extractedToText(result: { text?: string; rows?: string[][] }): string {
  if (result.text) return result.text;
  if (result.rows) return result.rows.map((r) => r.join(",")).join("\n");
  return "";
}
