// Rollup aggregation utilities.
//
// A rollup property follows a relation property in the SAME database to a
// target property in the RELATED database, then aggregates the resulting
// list of values into a single cell value.
//
// Config lives in database_properties.options for type='rollup':
//   { relation_property_id, target_property_id, aggregation }
//
// This module is pure — no DB calls. The caller is responsible for loading
// related row values and passing them in.

export type RollupAggregation =
  | "show_original"
  | "count_all"
  | "count_values"
  | "count_unique"
  | "sum"
  | "average"
  | "min"
  | "max"
  | "median"
  | "range"
  | "percent_empty"
  | "percent_not_empty";

export const ROLLUP_AGGREGATIONS: {
  value: RollupAggregation;
  label: string;
}[] = [
  { value: "show_original", label: "Show original" },
  { value: "count_all", label: "Count all" },
  { value: "count_values", label: "Count values" },
  { value: "count_unique", label: "Count unique" },
  { value: "sum", label: "Sum" },
  { value: "average", label: "Average" },
  { value: "min", label: "Min" },
  { value: "max", label: "Max" },
  { value: "median", label: "Median" },
  { value: "range", label: "Range (max - min)" },
  { value: "percent_empty", label: "Percent empty" },
  { value: "percent_not_empty", label: "Percent not empty" },
];

function isEmpty(v: unknown): boolean {
  if (v === null || v === undefined) return true;
  if (typeof v === "string") return v.trim() === "";
  if (Array.isArray(v)) return v.length === 0;
  if (typeof v === "object") return Object.keys(v as object).length === 0;
  return false;
}

function toNumber(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

// For min/max/median/range on dates we compare via epoch ms. Returns null
// if the value isn't parseable.
function toComparableNumber(v: unknown): number | null {
  const n = toNumber(v);
  if (n !== null) return n;
  if (typeof v === "string") {
    const t = Date.parse(v);
    if (Number.isFinite(t)) return t;
  }
  if (v instanceof Date) return v.getTime();
  return null;
}

function stableKey(v: unknown): string {
  if (v === null || v === undefined) return "\0null";
  if (typeof v === "object") {
    try {
      return JSON.stringify(v);
    } catch {
      return String(v);
    }
  }
  return String(v);
}

// Aggregates the raw list of target-property values pulled from all rows
// reachable through the relation. `values` preserves nulls/empties so
// count_all / percent_empty can see them.
export function applyRollup(
  values: unknown[],
  aggregation: RollupAggregation,
): unknown {
  const total = values.length;

  switch (aggregation) {
    case "show_original": {
      // Flatten nested arrays (multi-select, multi-person) so the UI gets
      // a single flat list to render as badges. Skip empties.
      const flat: unknown[] = [];
      for (const v of values) {
        if (isEmpty(v)) continue;
        if (Array.isArray(v)) flat.push(...v.filter((x) => !isEmpty(x)));
        else flat.push(v);
      }
      if (flat.length === 0) return null;
      if (flat.length === 1) return flat[0];
      return flat;
    }

    case "count_all":
      return total;

    case "count_values": {
      let c = 0;
      for (const v of values) if (!isEmpty(v)) c += 1;
      return c;
    }

    case "count_unique": {
      const seen = new Set<string>();
      for (const v of values) {
        if (isEmpty(v)) continue;
        if (Array.isArray(v)) {
          for (const x of v) if (!isEmpty(x)) seen.add(stableKey(x));
        } else {
          seen.add(stableKey(v));
        }
      }
      return seen.size;
    }

    case "sum": {
      let s = 0;
      let any = false;
      for (const v of values) {
        const n = toNumber(v);
        if (n !== null) {
          s += n;
          any = true;
        }
      }
      return any ? s : 0;
    }

    case "average": {
      let s = 0;
      let c = 0;
      for (const v of values) {
        const n = toNumber(v);
        if (n !== null) {
          s += n;
          c += 1;
        }
      }
      return c > 0 ? s / c : null;
    }

    case "min": {
      let best: number | null = null;
      for (const v of values) {
        const n = toComparableNumber(v);
        if (n === null) continue;
        if (best === null || n < best) best = n;
      }
      return best;
    }

    case "max": {
      let best: number | null = null;
      for (const v of values) {
        const n = toComparableNumber(v);
        if (n === null) continue;
        if (best === null || n > best) best = n;
      }
      return best;
    }

    case "median": {
      const nums: number[] = [];
      for (const v of values) {
        const n = toNumber(v);
        if (n !== null) nums.push(n);
      }
      if (nums.length === 0) return null;
      nums.sort((a, b) => a - b);
      const mid = Math.floor(nums.length / 2);
      return nums.length % 2 === 0
        ? (nums[mid - 1] + nums[mid]) / 2
        : nums[mid];
    }

    case "range": {
      let lo: number | null = null;
      let hi: number | null = null;
      for (const v of values) {
        const n = toComparableNumber(v);
        if (n === null) continue;
        if (lo === null || n < lo) lo = n;
        if (hi === null || n > hi) hi = n;
      }
      return lo !== null && hi !== null ? hi - lo : null;
    }

    case "percent_empty": {
      if (total === 0) return 0;
      let c = 0;
      for (const v of values) if (isEmpty(v)) c += 1;
      return (c / total) * 100;
    }

    case "percent_not_empty": {
      if (total === 0) return 0;
      let c = 0;
      for (const v of values) if (!isEmpty(v)) c += 1;
      return (c / total) * 100;
    }

    default:
      return null;
  }
}

export interface RollupConfig {
  relation_property_id: string;
  target_property_id: string;
  aggregation: RollupAggregation;
}

export function parseRollupConfig(
  options: Record<string, unknown> | null | undefined,
): RollupConfig | null {
  if (!options) return null;
  const relId = options.relation_property_id;
  const targId = options.target_property_id;
  const agg = options.aggregation;
  if (typeof relId !== "string" || typeof targId !== "string") return null;
  if (typeof agg !== "string") return null;
  // Guard against unknown aggregations in old data.
  const valid = ROLLUP_AGGREGATIONS.some((a) => a.value === agg);
  if (!valid) return null;
  return {
    relation_property_id: relId,
    target_property_id: targId,
    aggregation: agg as RollupAggregation,
  };
}
