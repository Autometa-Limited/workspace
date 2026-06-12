/**
 * CSV / spreadsheet → chart data.
 *
 * Workspace chart blocks store their data as a JSON array of
 * `{ label, value }` points. This module turns a pasted/uploaded CSV (or
 * the rows SheetJS extracts from an .xlsx/.xls file) into that shape so a
 * user can build a chart straight from a spreadsheet instead of hand-
 * editing JSON.
 *
 * Pure functions, no I/O and no `xlsx` import — the Excel binary is read in
 * the client component (lazy `import("xlsx")`); it hands the resulting cell
 * grid to `rowsToChartData` here. That keeps this layer unit-testable and
 * out of the main bundle.
 */

export interface ChartPoint {
  label: string;
  value: number;
}

/** Hard cap matching the chart renderer's own `.slice(0, 50)`. */
const MAX_POINTS = 50;

/**
 * Coerce a single cell to a number, tolerating the formatting real
 * spreadsheets carry: thousands separators, currency symbols, %, spaces.
 * Returns null when the cell isn't numeric (so it can be treated as a label).
 */
export function toNumber(cell: unknown): number | null {
  if (typeof cell === "number") return Number.isFinite(cell) ? cell : null;
  if (typeof cell !== "string") return null;
  const cleaned = cell.replace(/[$€£%,\s]/g, "");
  if (cleaned === "") return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/** Pick the most likely delimiter from the first non-empty line. */
function sniffDelimiter(text: string): string {
  const firstLine = text.split(/\r?\n/).find((l) => l.trim() !== "") || "";
  const candidates = [",", "\t", ";"];
  let best = ",";
  let bestCount = -1;
  for (const d of candidates) {
    const count = firstLine.split(d).length - 1;
    if (count > bestCount) {
      best = d;
      bestCount = count;
    }
  }
  return best;
}

/**
 * Parse delimited text into a grid of string cells. A proper little CSV
 * state machine: respects double-quoted fields (with `""` escapes) so
 * quoted commas and embedded newlines don't split a field. Delimiter is
 * sniffed (comma / tab / semicolon) unless one is passed.
 */
export function parseDelimited(text: string, delimiter?: string): string[][] {
  const delim = delimiter || sniffDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delim) {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (ch === "\r") {
      // swallow — \r\n handled by the \n branch
    } else {
      field += ch;
    }
  }
  // Flush the trailing field/row (file may not end in a newline).
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/**
 * Map a grid of cells to chart points.
 *
 * - Drops fully-blank rows.
 * - Treats row 0 as a header when it has no numeric cells (the common
 *   "Label, Value" header row), and skips it.
 * - Value column = the first column that is numeric across the data rows.
 * - Label column = the first remaining column (falls back to the row index
 *   when there is only a value column).
 * - Skips rows whose value cell isn't numeric. Caps at 50 points.
 */
export function rowsToChartData(rows: unknown[][]): ChartPoint[] {
  const cleaned = rows
    .map((r) => (Array.isArray(r) ? r : [r]))
    .filter((r) =>
      r.some((c) => c !== null && c !== undefined && String(c).trim() !== ""),
    );
  if (cleaned.length === 0) return [];

  const colCount = Math.max(...cleaned.map((r) => r.length));

  const headerLikely =
    cleaned.length > 1 && cleaned[0].every((c) => toNumber(c) === null);
  const dataRows = headerLikely ? cleaned.slice(1) : cleaned;
  if (dataRows.length === 0) return [];

  const numericInColumn = (c: number) =>
    dataRows.filter((r) => toNumber(r[c]) !== null).length;
  const isValueColumn = (c: number) => {
    const n = numericInColumn(c);
    return n > 0 && n >= dataRows.length / 2;
  };

  let valueCol: number;
  let labelCol: number;
  if (colCount === 1) {
    // Single column: it's the values; labels become the row index.
    if (!isValueColumn(0)) return [];
    valueCol = 0;
    labelCol = -1;
  } else {
    // Conventional layout: labels in column 0, value in the first numeric
    // column after it (column 0 is often a numeric index/year — don't
    // mistake it for the value). Fall back to a reversed "value,label"
    // layout if no later column is numeric but column 0 is.
    valueCol = -1;
    for (let c = 1; c < colCount; c++) {
      if (isValueColumn(c)) {
        valueCol = c;
        break;
      }
    }
    if (valueCol === -1) {
      if (!isValueColumn(0)) return [];
      valueCol = 0;
    }
    labelCol = valueCol === 0 ? 1 : 0;
  }

  const out: ChartPoint[] = [];
  for (let i = 0; i < dataRows.length; i++) {
    const r = dataRows[i];
    const value = toNumber(r[valueCol]);
    if (value === null) continue;
    const label =
      labelCol === -1
        ? String(i + 1)
        : String(r[labelCol] ?? "").trim() || String(i + 1);
    out.push({ label, value });
    if (out.length >= MAX_POINTS) break;
  }
  return out;
}

/** Convenience: CSV/TSV text → chart points. */
export function parseCsvToChartData(text: string): ChartPoint[] {
  return rowsToChartData(parseDelimited(text));
}
