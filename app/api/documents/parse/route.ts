// Server-side document parsing: XLSX / DOCX / CSV / TSV / TXT / PDF.
// Stateless — it parses and returns the content, it does not store the
// file. This is a fallback: the browser parses most files itself
// (lib/extract-document.ts), which is how big files and scanned PDFs
// (browser OCR) are handled. Type is decided by content sniffing
// first, extension second. Errors are specific, never generic.
import { NextResponse } from "next/server";
import {
  parseCsvText,
  parseDocx,
  parsePdf,
  parsePlainText,
  parseXlsx,
} from "../../../../lib/parse-documents";

const MAX_BYTES = 25 * 1024 * 1024;

function sniff(buffer: Buffer): "pdf" | "zip-office" | "ole-office" | "text" | "unknown" {
  const head = buffer.subarray(0, 8192);
  if (head.subarray(0, 4).toString("latin1") === "%PDF") return "pdf";
  if (head[0] === 0x50 && head[1] === 0x4b && head[2] === 0x03 && head[3] === 0x04) return "zip-office";
  if (head[0] === 0xd0 && head[1] === 0xcf && head[2] === 0x11 && head[3] === 0xe0) return "ole-office";
  if (!head.includes(0)) return "text";
  return "unknown";
}

export async function POST(req: Request) {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "Upload was not readable — try again." }, { status: 400 });
  }
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file was uploaded." }, { status: 400 });
  }
  if (file.size === 0) {
    return NextResponse.json({ error: "File is empty." }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json(
      { error: `File is ${(file.size / 1024 / 1024).toFixed(2)} MB — the limit is 25 MB per file.` },
      { status: 413 },
    );
  }
  const name = file.name.toLowerCase();
  const buffer = Buffer.from(await file.arrayBuffer());
  const kind = sniff(buffer);
  try {
    if (kind === "pdf" || name.endsWith(".pdf")) {
      const parsed = await parsePdf(buffer);
      if (parsed.format === "pdf" && !parsed.text) {
        return NextResponse.json(
          {
            format: "pdf",
            text: "",
            totalPages: parsed.totalPages,
            scanned: true,
            error:
              "No text layer was found in this PDF — it looks scanned. The browser OCR path reads scanned PDFs; no text was invented here.",
          },
          { status: 422 },
        );
      }
      return NextResponse.json(parsed);
    }
    if (kind === "zip-office") {
      if (name.endsWith(".docx")) return NextResponse.json(await parseDocx(buffer));
      try {
        return NextResponse.json(parseXlsx(buffer));
      } catch {
        return NextResponse.json(await parseDocx(buffer));
      }
    }
    if (kind === "ole-office") {
      if (name.endsWith(".doc")) {
        return NextResponse.json(
          { error: "Old-format Word (.doc) files cannot be read reliably. Save as .docx or PDF and upload again." },
          { status: 422 },
        );
      }
      return NextResponse.json(parseXlsx(buffer));
    }
    if (kind === "text" || /\.(csv|tsv|txt|md)$/.test(name)) {
      const text = buffer.toString("utf-8");
      if (/\.(txt|md)$/.test(name)) return NextResponse.json(parsePlainText(text));
      return NextResponse.json(parseCsvText(text));
    }
    return NextResponse.json(
      { error: "This file's contents do not match a supported format (PDF, Excel, Word, CSV, TSV or TXT). It may be corrupt or a different file renamed." },
      { status: 415 },
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not parse the file." },
      { status: 422 },
    );
  }
}
