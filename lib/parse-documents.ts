// LedgerCore AI — server-side document parsing (XLSX / DOCX / CSV).
// Runs only on the server (API route), so real binary parsing replaces
// the old browser behaviour of reading .xlsx/.docx files as plain text.
// PDF text extraction is NOT done here — that needs an OCR provider
// (see lib/ocr.ts) and remains BLOCKED.
import * as XLSX from "xlsx";
import mammoth from "mammoth";

export type ParsedDocument =
  | { format: "xlsx"; rows: string[][]; sheetName: string }
  | { format: "docx"; text: string }
  | { format: "csv"; rows: string[][] };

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
