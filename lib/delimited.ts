// LedgerCore AI — delimited text parsing (CSV / TSV / semicolon / pipe).
// Pure and dependency-free so the browser and the server share exactly
// the same behaviour. Handles quoted fields (including commas and
// newlines inside quotes), BOM, CRLF, and auto-detects the delimiter
// from the first line. Thousands of rows parse in one linear pass.

export function detectDelimiter(text: string): string {
  // Score over the first lines, not just the first: exports often
  // start with a title row ("Monthly Statement") that contains no
  // delimiter at all, which used to force "," for a ";" file.
  const lines = text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .filter((l) => l.trim() !== "")
    .slice(0, 10);
  const candidates = [",", "\t", ";", "|"];
  let best = ",";
  let bestScore = 0;
  for (const d of candidates) {
    let total = 0;
    let linesWith = 0;
    for (const line of lines) {
      let count = 0;
      let inQuotes = false;
      for (const ch of line) {
        if (ch === '"') inQuotes = !inQuotes;
        else if (ch === d && !inQuotes) count++;
      }
      total += count;
      if (count > 0) linesWith++;
    }
    // Consistency across lines beats a one-off burst (e.g. commas
    // inside grouped amounts in a semicolon file).
    const score = linesWith * 1000 + total;
    if (score > bestScore) {
      best = d;
      bestScore = score;
    }
  }
  return best;
}

export function parseDelimitedText(text: string, delimiter?: string): string[][] {
  const src = text.replace(/^\uFEFF/, "");
  if (!src.trim()) throw new Error("File is empty — no rows to parse.");
  const delim = delimiter ?? detectDelimiter(src);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"' && cell.trim() === "") {
      inQuotes = true;
      cell = "";
    } else if (ch === delim) {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell.trim());
      cell = "";
      if (row.some((c) => c !== "")) rows.push(row);
      row = [];
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c !== "")) rows.push(row);
  if (!rows.length) throw new Error("File is empty — no rows to parse.");
  return rows;
}
