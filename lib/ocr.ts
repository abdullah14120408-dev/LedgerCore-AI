// LedgerCore AI — server OCR abstraction (honest BLOCKED state).
// No server OCR provider is configured in this build, and none is
// invented here. This module is only about server-side OCR: PDF text
// is extracted from the PDF text layer with unpdf
// (lib/parse-documents.ts) and image OCR runs in the browser with
// tesseract.js (app/documents/page.tsx), both without any API key.
// Scanned PDFs are OCR'd in the BROWSER (pdf.js render + tesseract.js,
// lib/extract-document.ts), so no server provider is needed for them.
// To enable that on the server, the owner must choose a provider and
// set OCR_PROVIDER plus OCR_API_KEY (server only) in Vercel, then
// implement the provider call in extractText() below. Until then every
// caller gets a BLOCKED result and must say so in the UI — never
// invent extracted text.
export type OcrResult =
  | { status: "ok"; text: string }
  | { status: "blocked"; text: null; reason: string };

export function ocrStatus(): { configured: boolean; reason: string } {
  const provider = process.env.OCR_PROVIDER;
  const key = process.env.OCR_API_KEY;
  if (!provider || !key) {
    return {
      configured: false,
      reason:
        "No server OCR provider is configured. Scanned PDFs and images are OCR'd in the browser instead (lib/extract-document.ts), without any key.",
    };
  }
  return {
    configured: false,
    reason: `OCR provider "${provider}" has a key set, but no provider client is implemented for it yet — server OCR is still BLOCKED until the provider integration is written.`,
  };
}

export async function extractText(
  _buffer: Buffer,
  _mimeType: string,
  _fileName: string
): Promise<OcrResult> {
  const status = ocrStatus();
  return { status: "blocked", text: null, reason: status.reason };
}
