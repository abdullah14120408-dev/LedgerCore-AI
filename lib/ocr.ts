// LedgerCore AI — OCR abstraction (honest BLOCKED state).
// No OCR provider is configured in this build, and no provider is
// invented here. To enable OCR, the owner must choose a provider and
// set OCR_PROVIDER plus OCR_API_KEY (server only) in Vercel, then
// implement the provider call in extractText() below. Until then every
// caller gets a BLOCKED result and must say so in the UI — never invent
// extracted text for a PDF or image.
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
        "No OCR provider is configured. Set OCR_PROVIDER and OCR_API_KEY (server only) in Vercel after choosing a provider; no OCR provider key has been supplied.",
    };
  }
  return {
    configured: false,
    reason: `OCR provider "${provider}" has a key set, but no provider client is implemented for it yet — the call is still BLOCKED until the provider integration is written.`,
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
