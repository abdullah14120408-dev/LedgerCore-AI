// LedgerCore AI — server-side document parsing (XLSX / DOCX / CSV / PDF).
// Runs only on the server (API route), so real binary parsing replaces
// the old browser behaviour of reading .xlsx/.docx files as plain text.
// PDF text is extracted from the PDF's own text layer with unpdf (no
// API key needed). Scanned PDFs with no text layer return empty text —
// OCR of scanned PDFs is not available (see lib/ocr.ts); image OCR
// runs in the browser with tesseract.js (app/documents/page.tsx).
import * as XLSX from "xlsx";
import mammoth from "mammoth";
import { extractText, extractTextItems } from "unpdf";

export type ParsedDocument =
  | { format: "xlsx"; rows: string[][]; sheetName: string }
  | { format: "docx"; text: string }
  | { format: "csv"; rows: string[][] }
  | { format: "pdf"; text: string; totalPages: number };

export function parseXlsx(buffer: Buffer): ParsedDocument {
  const workbook = XLSX.read(buffer, { type: "buffer" });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) throw new Error("The spreadsheet has no sheets.");
  const sheet = workbook.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json<string[]>(sheet, {
    header: 1,
    defval: "",
    raw: false,
  }) as string[][];
  return {
    format: "xlsx",
    rows: rows.map((r) => (Array.isArray(r) ? r.map(String) : [String(r)])),
    sheetName,
  };
}

export async function parseDocx(buffer: Buffer): Promise<ParsedDocument> {
  const result = await mammoth.extractRawText({ buffer });
  return { format: "docx", text: result.value };
}

export function parseCsvText(text: string): ParsedDocument {
  const rows = text
    .split(/\r?\n/)
    .filter((l) => l.trim() !== "")
    .map((l) => l.split(",").map((c) => c.trim()));
  if (!rows.length) throw new Error("File is empty — no rows to parse.");
  return { format: "csv", rows };
}

// Extracts the text layer of a PDF. A scanned PDF has no text layer,
// so `text` comes back empty — callers must say so honestly and never
// invent text for it.
export async function parsePdf(buffer: Buffer): Promise<ParsedDocument> {
  const data = new Uint8Array(buffer);
  // Position-aware line reconstruction. Plain extractText follows the
  // PDF content-stream order, which for real statements often emits
  // the whole label column first and the value column afterwards, or
  // glues words together ("OperatingExpenses") when the gap between
  // text runs is small — either way label/value pairs are lost and
  // the tools' manual fields stay empty. Grouping text items by
  // their y coordinate and sorting by x restores visual lines like
  // "Total Revenue 1,250,000.00".
  try {
    const { totalPages, items } = await extractTextItems(data);
    const pageTexts = items.map((page) => {
      const sorted = [...page]
        .filter((it) => it.str.trim() !== "")
        .sort((a, b) => b.y - a.y || a.x - b.x);
      const lines: { y: number; parts: { x: number; end: number; str: string }[] }[] = [];
      for (const it of sorted) {
        const tol = Math.max(2, (it.fontSize || 12) * 0.6);
        const line = lines.find((l) => Math.abs(l.y - it.y) <= tol);
        const part = { x: it.x, end: it.x + (it.width || 0), str: it.str };
        if (line) line.parts.push(part);
        else lines.push({ y: it.y, parts: [part] });
      }
      return lines
        .sort((a, b) => b.y - a.y)
        .map((line) => {
          const parts = line.parts.sort((a, b) => a.x - b.x);
          let out = "";
          let prevEnd: number | null = null;
          for (const part of parts) {
            if (prevEnd !== null && part.x - prevEnd > 1 && !out.endsWith(" ") && !part.str.startsWith(" ")) {
              out += " ";
            }
            out += part.str;
            prevEnd = part.end;
          }
          return out.replace(/\s+/g, " ").trim();
        })
        .filter(Boolean)
        .join("\n");
    });
    const text = pageTexts.filter(Boolean).join("\n").trim();
    if (text) return { format: "pdf", text, totalPages };
    return { format: "pdf", text: "", totalPages };
  } catch {
    const { totalPages, text } = await extractText(data, { mergePages: true });
    return { format: "pdf", text: text.trim(), totalPages };
  }
}
