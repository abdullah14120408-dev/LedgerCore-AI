// Server-side document parsing: XLSX / DOCX / CSV.
// Stateless — it parses and returns the content, it does not store the
// file. PDF is not parsed here: PDF text extraction needs an OCR
// provider (see lib/ocr.ts) and returns BLOCKED.
import { NextResponse } from "next/server";
import { parseCsvText, parseDocx, parseXlsx } from "../../../../lib/parse-documents";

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
      return NextResponse.json(
        {
          error:
            "PDF text extraction is BLOCKED — no OCR provider is configured. Set OCR_PROVIDER and OCR_API_KEY after choosing a provider; no text was extracted and none was invented.",
        },
        { status: 503 }
      );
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
