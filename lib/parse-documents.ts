// LedgerCore AI — server-side document parsing (XLSX / DOCX / CSV / PDF).
// Runs only on the server (API route), so real binary parsing replaces
// the old browser behaviour of reading .xlsx/.docx files as plain text.
// PDF text is extracted from the PDF's own text layer with unpdf (no
// API key needed). Scanned PDFs with no text layer return empty text —
// OCR of scanned PDFs is not available (see lib/ocr.ts); image OCR
// runs in the browser with tesseract.js (app/documents/page.tsx).
import * as XLSX from "xlsx";
import mammoth from "mammoth";
import { extractText } from "unpdf";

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
  const { totalPages, text } = await extractText(new Uint8Array(buffer), {
    mergePages: true,
  });
  return { format: "pdf", text: text.trim(), totalPages };
}
