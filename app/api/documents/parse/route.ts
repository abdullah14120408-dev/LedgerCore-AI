// Server-side document parsing: XLSX / DOCX / CSV / PDF.
// Stateless — it parses and returns the content, it does not store the
// file. PDF text is extracted from the PDF's text layer with unpdf
// (no API key needed). A scanned PDF with no text layer returns an
// honest error — OCR of scanned PDFs is not available, and no text is
// invented for it. Image OCR runs in the browser (tesseract.js).
import { NextResponse } from "next/server";
import { parseCsvText, parseDocx, parsePdf, parseXlsx } from "../../../../lib/parse-documents";

export async function POST(req: Request) {
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file was uploaded." }, { status: 400 });
  }
  const name = file.name.toLowerCase();
  const buffer = Buffer.from(await file.arrayBuffer());
  try {
    if (name.endsWith(".xlsx") || name.endsWith(".xls")) {
      return NextResponse.json(parseXlsx(buffer));
    }
    if (name.endsWith(".docx")) {
      return NextResponse.json(await parseDocx(buffer));
    }
    if (name.endsWith(".csv")) {
      return NextResponse.json(parseCsvText(buffer.toString("utf-8")));
    }
    if (name.endsWith(".pdf")) {
      const parsed = await parsePdf(buffer);
      if (parsed.format === "pdf" && !parsed.text) {
        return NextResponse.json(
          {
            format: "pdf",
            text: "",
            totalPages: parsed.totalPages,
            error:
              "No text layer was found in this PDF — it looks like a scanned document. OCR of scanned PDFs is not available yet, so no text was extracted and none was invented. The original file is preserved.",
          },
          { status: 422 }
        );
      }
      return NextResponse.json(parsed);
    }
    return NextResponse.json(
      { error: "This format is not parsed server-side." },
      { status: 400 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not parse the file." },
      { status: 400 }
    );
  }
}
