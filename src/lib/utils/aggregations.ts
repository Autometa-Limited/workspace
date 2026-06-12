// Per-column aggregation helpers for database table views.
//
// Notion-parity menu: count_all, count_values, count_empty,
// count_unique, sum, avg, median, min, max, range, earliest, latest.
// Each function takes the raw cell values for one column and returns
// a string for the footer cell. Strings (not numbers) so we can
// render "—" for "no aggregation" and "0" / "32%" / "$1,200" all
// in the same slot without conditionals at the call site.
//
// Cell values arrive as `unknown` because the DB stores everything
// in a JSONB blob. parseNumeric and parseDate cope with the common
// shapes (string, number, ISO date) and silently drop anything they
// can't make sense of — aggregations should never throw on a
// half-typed cell.

export type AggregationType =
  | "none"
  | "count_all"
  | "count_values"
  | "count_empty"
  | "count_unique"
  | "percent_empty"
  | "percent_not_empty"
  | "sum"
  | "avg"
  | "median"
  | "min"
  | "max"
  | "range"
  | "earliest"
  | "latest";

export interface AggregationOption {
  value: AggregationType;
  label: string;
  /** Property types this option makes sense for. "all" = any type. */
  applicableTo: "all" | "numeric" | "date";
}

export const AGGREGATION_OPTIONS: AggregationOption[] = [
  { value: "none", label: "None", applicableTo: "all" },
  { value: "count_all", label: "Count all", applicableTo: "all" },
  { value: "count_values", label: "Count values", applicableTo: "all" },
  { value: "count_empty", label: "Count empty", applicableTo: "all" },
  { value: "count_unique", label: "Count unique", applicableTo: "all" },
  { value: "percent_empty", label: "Percent empty", applicableTo: "all" },
  {
    value: "percent_not_empty",
    label: "Percent not empty",
    applicableTo: "all",
  },
  { value: "sum", label: "Sum", applicableTo: "numeric" },
  { value: "avg", label: "Average", applicableTo: "numeric" },
  { value: "median", label: "Median", applicableTo: "numeric" },
  { value: "min", label: "Min", applicableTo: "numeric" },
  { value: "max", label: "Max", applicableTo: "numeric" },
  { value: "range", label: "Range", applicableTo: "numeric" },
  { value: "earliest", label: "Earliest", applicableTo: "date" },
  { value: "latest", label: "Latest", applicableTo: "date" },
];

const NUMERIC_TYPES = new Set(["number", "rollup", "formula"]);
const DATE_TYPES = new Set(["date", "created_time", "last_edited_time"]);

export function optionsForPropertyType(type: string): AggregationOption[] {
  return AGGREGATION_OPTIONS.filter((opt) => {
    if (opt.applicableTo === "all") return true;
    if (opt.applicableTo === "numeric") return NUMERIC_TYPES.has(type);
    if (opt.applicableTo === "date") return DATE_TYPES.has(type);
    return false;
  });
}

function isEmpty(value: unknown): boolean {
  if (value == null) return true;
  if (value === "") return true;
  if (Array.isArray(value) && value.length === 0) return true;
  return false;
}

function parseNumeric(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function parseDate(value: unknown): Date | null {
  if (value instanceof Date) return value;
  if (typeof value === "string") {
    const d = new Date(value);
    return isNaN(d.getTime()) ? null : d;
  }
  return null;
}

const formatNumber = (n: number): string => {
  // Notion uses up to 2 decimals on aggregations like Average; integers
  // stay clean. toLocaleString gives us thousands separators for free.
  if (Number.isInteger(n)) return n.toLocaleString();
  return n.toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
};

const formatDate = (d: Date): string =>
  d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

const formatPercent = (ratio: number): string => `${Math.round(ratio * 100)}%`;

/**
 * Compute an aggregation over a column's cell values.
 * Returns null when the type isn't applicable so the caller can
 * fall back to "—" instead of "0".
 */
export function aggregate(
  type: AggregationType,
  values: unknown[],
): string | null {
  if (type === "none") return null;
  const total = values.length;
  if (total === 0) {
    // Empty input still yields a meaningful 0 for count_all.
    return type === "count_all" ? "0" : null;
  }

  const nonEmpty = values.filter((v) => !isEmpty(v));
  const empty = total - nonEmpty.length;

  switch (type) {
    case "count_all":
      return formatNumber(total);
    case "count_values":
      return formatNumber(nonEmpty.length);
    case "count_empty":
      return formatNumber(empty);
    case "count_unique": {
      const seen = new Set<string>();
      for (const v of nonEmpty) {
        seen.add(JSON.stringify(v));
      }
      return formatNumber(seen.size);
    }
    case "percent_empty":
      return formatPercent(empty / total);
    case "percent_not_empty":
      return formatPercent(nonEmpty.length / total);

    case "sum":
    case "avg":
    case "median":
    case "min":
    case "max":
    case "range": {
      const nums = nonEmpty
        .map(parseNumeric)
        .filter((n): n is number => n !== null);
      if (nums.length === 0) return null;
      switch (type) {
        case "sum":
          return formatNumber(nums.reduce((a, b) => a + b, 0));
        case "avg":
          return formatNumber(nums.reduce((a, b) => a + b, 0) / nums.length);
        case "median": {
          const sorted = [...nums].sort((a, b) => a - b);
          const mid = Math.floor(sorted.length / 2);
          return formatNumber(
            sorted.length % 2 === 0
              ? (sorted[mid - 1] + sorted[mid]) / 2
              : sorted[mid],
          );
        }
        case "min":
          return formatNumber(Math.min(...nums));
        case "max":
          return formatNumber(Math.max(...nums));
        case "range":
          return formatNumber(Math.max(...nums) - Math.min(...nums));
      }
      return null;
    }

    case "earliest":
    case "latest": {
      const dates = nonEmpty
        .map(parseDate)
        .filter((d): d is Date => d !== null);
      if (dates.length === 0) return null;
      const target =
        type === "earliest"
          ? new Date(Math.min(...dates.map((d) => d.getTime())))
          : new Date(Math.max(...dates.map((d) => d.getTime())));
      return formatDate(target);
    }

    default:
      return null;
  }
}
