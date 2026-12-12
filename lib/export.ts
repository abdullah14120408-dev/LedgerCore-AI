// LedgerCore AI — client-side export of real results.
// PDF is generated locally (no server, no external service) with a
// small deterministic PDF writer; Excel uses the already-bundled
// SheetJS (xlsx) via dynamic import so it only loads on demand.

export type ExportRow = [string, string];

export function flattenToRows(data: unknown, prefix = ""): ExportRow[] {
  if (data === null || data === undefined) return [[prefix || "Value", ""]];
  if (typeof data === "string") {
    return data.split("\n").map((line, i) => [i === 0 ? prefix || "Result" : "", line] as ExportRow);
  }
  if (typeof data === "number" || typeof data === "boolean") {
    return [[prefix || "Value", String(data)]];
  }
  if (Array.isArray(data)) {
    if (data.length === 0) return [[prefix || "Items", "(none)"]];
    return data.flatMap((item, i) =>
      typeof item === "object" && item !== null
        ? flattenToRows(item, `${prefix ? prefix + " " : ""}${i + 1}.`)
        : [[`${prefix ? prefix + " " : ""}${i + 1}`, String(item)] as ExportRow],
    );
  }
  return Object.entries(data as Record<string, unknown>).flatMap(([key, value]) =>
    typeof value === "object" && value !== null
      ? flattenToRows(value, prefix ? `${prefix} — ${key}` : key)
      : [[prefix ? `${prefix} — ${key}` : key, String(value ?? "")] as ExportRow],
  );
}

function csvCell(value: string): string {
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export function rowsToCsv(title: string, rows: ExportRow[]): string {
  const lines = [[title, ""], ["Field", "Value"], ...rows];
  return "﻿" + lines.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

function wrapLine(line: string, max = 92): string[] {
  const out: string[] = [];
  let rest = line;
  while (rest.length > max) {
    let cut = rest.lastIndexOf(" ", max);
    if (cut < 20) cut = max;
    out.push(rest.slice(0, cut));
    rest = rest.slice(cut).trimStart();
  }
  out.push(rest);
  return out;
}

function pdfEscape(text: string): string {
  return text
    .replace(/[^\x20-\x7E]/g, "-")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

/** Build a valid multi-page A4 PDF (Helvetica) from title + rows. */
export function buildPdfBytes(title: string, rows: ExportRow[]): Uint8Array {
  const lines: { text: string; size: number; bold: boolean }[] = [
    { text: "LedgerCore AI", size: 11, bold: true },
    { text: title, size: 17, bold: true },
    { text: `Generated ${new Date().toLocaleString("en-GB")}`, size: 9, bold: false },
    { text: "", size: 11, bold: false },
  ];
  for (const [label, value] of rows) {
    const text = label ? `${label}: ${value}` : value;
    for (const part of wrapLine(text)) lines.push({ text: part, size: 11, bold: false });
  }
  const perPage = 44;
  const pages: (typeof lines)[] = [];
  for (let i = 0; i < lines.length; i += perPage) pages.push(lines.slice(i, i + perPage));
  if (pages.length === 0) pages.push([]);

  const objects: string[] = [];
  const add = (body: string) => objects.push(body);
  // 1 catalog, 2 pages, 3 font regular, 4 font bold, then page/content pairs
  const pageObjNums = pages.map((_, i) => 5 + i * 2);
  add("<< /Type /Catalog /Pages 2 0 R >>");
  add(`<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(" ")}] /Count ${pages.length} >>`);
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>");
  pages.forEach((pageLines, i) => {
    const contentNum = 6 + i * 2;
    add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${contentNum} 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> >>`);
    let y = 800;
    let stream = "";
    for (const line of pageLines) {
      y -= line.size + 6;
      if (line.text) {
        stream += `BT /${line.bold ? "F2" : "F1"} ${line.size} Tf 48 ${y} Td (${pdfEscape(line.text)}) Tj ET\n`;
      }
    }
    stream += `BT /F1 8 Tf 48 36 Td (Page ${i + 1} of ${pages.length} - LedgerCore AI) Tj ET\n`;
    add(`<< /Length ${stream.length} >>\nstream\n${stream}endstream`);
  });

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefAt = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) pdf += `${String(off).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}

function safeName(title: string): string {
  return title.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "ledgercore-export";
}

function download(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadCsv(title: string, rows: ExportRow[]) {
  download(`${safeName(title)}.csv`, new Blob([rowsToCsv(title, rows)], { type: "text/csv;charset=utf-8" }));
}

export function downloadPdf(title: string, rows: ExportRow[]) {
  const bytes = buildPdfBytes(title, rows);
  download(`${safeName(title)}.pdf`, new Blob([bytes.buffer as ArrayBuffer], { type: "application/pdf" }));
}

export async function downloadExcel(title: string, rows: ExportRow[]) {
  const XLSX = await import("xlsx");
  const sheet = XLSX.utils.aoa_to_sheet([[title, ""], ["Field", "Value"], ...rows]);
  sheet["!cols"] = [{ wch: 42 }, { wch: 60 }];
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "LedgerCore AI");
  XLSX.writeFile(book, `${safeName(title)}.xlsx`);
}

export function printRows(title: string, rows: ExportRow[]) {
  const win = window.open("", "_blank");
  if (!win) return false;
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  win.document.write(
    `<!doctype html><html><head><title>${esc(title)}</title><style>` +
      `body{font-family:Georgia,serif;color:#0a0a0f;margin:48px}h1{font-size:22px;border-bottom:3px solid #0a0a0f;padding-bottom:10px}` +
      `table{width:100%;border-collapse:collapse;margin-top:16px}td{border-bottom:1px solid #ddd;padding:7px 8px;font-size:13px;vertical-align:top}` +
      `td:first-child{font-weight:600;width:40%}.meta{color:#666;font-size:12px}</style></head><body>` +
      `<p class="meta">LedgerCore AI</p><h1>${esc(title)}</h1><p class="meta">Generated ${esc(new Date().toLocaleString("en-GB"))}</p>` +
      `<table>${rows.map(([l, v]) => `<tr><td>${esc(l)}</td><td>${esc(v)}</td></tr>`).join("")}</table>` +
      `</body></html>`,
  );
  win.document.close();
  win.focus();
  win.print();
  return true;
}
