// LedgerCore AI — server-side document parsing (XLSX / DOCX / CSV / PDF).
// Runs only on the server (API route), so real binary parsing replaces
// the old browser behaviour of reading .xlsx/.docx files as plain text.
// PDF text is extracted from the PDF's own text layer with unpdf (no
// API key needed). Scanned PDFs with no text layer return empty text
// here; the browser path (lib/extract-document.ts) renders and OCRs
// them with pdf.js + tesseract.js.
import * as XLSX from "xlsx";
import mammoth from "mammoth";
import { extractText, extractTextItems } from "unpdf";
import { parseDelimitedText } from "./delimited.ts";

export type ParsedDocument =
  | { format: "xlsx"; rows: string[][]; sheetName: string }
  | { format: "docx"; text: string }
  | { format: "csv"; rows: string[][] }
  | { format: "text"; text: string; rows: string[][] }
  | { format: "pdf"; text: string; totalPages: number };

export function parseXlsx(buffer: Buffer): ParsedDocument {
  let workbook;
  try {
    workbook = XLSX.read(buffer, { type: "buffer" });
  } catch {
    throw new Error("This Excel file could not be read — it may be corrupt or password-protected.");
  }
  if (!workbook.SheetNames.length) throw new Error("The spreadsheet has no sheets.");
  // Every sheet is read, not just the first — figures are often on a
  // later sheet, and reading only sheet 1 silently gave wrong results.
  const rows: string[][] = [];
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    const sheetRows = XLSX.utils.sheet_to_json<string[]>(sheet, {
      header: 1,
      defval: "",
      raw: false,
    }) as string[][];
    if (workbook.SheetNames.length > 1) rows.push([`Sheet: ${sheetName}`]);
    for (const r of sheetRows) {
      const cells = (Array.isArray(r) ? r.map(String) : [String(r)]);
      if (cells.some((c) => c.trim() !== "")) rows.push(cells);
    }
  }
  if (!rows.length) throw new Error("The spreadsheet contains no data rows.");
  return { format: "xlsx", rows, sheetName: workbook.SheetNames.join(", ") };
}

export async function parseDocx(buffer: Buffer): Promise<ParsedDocument> {
  try {
    const result = await mammoth.extractRawText({ buffer });
    if (!result.value.trim()) throw new Error("empty");
    return { format: "docx", text: result.value };
  } catch {
    throw new Error("This Word file could not be read — it may be corrupt, password-protected, or an old .doc file renamed to .docx.");
  }
}

export function parseCsvText(text: string): ParsedDocument {
  return { format: "csv", rows: parseDelimitedText(text) };
}

export function parsePlainText(text: string): ParsedDocument {
  if (!text.trim()) throw new Error("File is empty — no text to read.");
  let rows: string[][] = [];
  try {
    rows = parseDelimitedText(text);
  } catch {
    rows = [];
  }
  return { format: "text", text, rows };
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
