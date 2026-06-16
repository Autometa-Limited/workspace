import type { WorkspacePage, DatabaseProperty } from "@/lib/actions/workspace";

/**
 * Pure filter → sort → search pipeline for database rows.
 *
 * Extracted from workspace-page-client so the per-render computation can be
 * memoised (and unit-tested in isolation). Running these directly in the
 * component render body re-ran the whole pipeline on every unrelated state
 * change (e.g. opening a dropdown) — noticeable on databases with 100+ rows.
 */

export interface ViewFilter {
  propertyId: string;
  operator: "equals" | "not_equals" | "contains" | "is_empty" | "is_not_empty";
  value: string;
}

export function applyFilters(
  rows: WorkspacePage[],
  values: Record<string, Record<string, unknown>>,
  filters: ViewFilter[],
  properties: DatabaseProperty[],
  titlePropId?: string,
): WorkspacePage[] {
  if (filters.length === 0) return rows;
  return rows.filter((row) => {
    const rowValues = values[row.id] || {};
    return filters.every((f) => {
      // Get value — for title property, use row.title
      const prop = properties.find((p) => p.id === f.propertyId);
      let raw: unknown;
      if (prop?.type === "title" || f.propertyId === titlePropId) {
        raw = row.title || rowValues[f.propertyId];
      } else {
        raw = rowValues[f.propertyId];
      }

      const str = raw != null ? String(raw).toLowerCase() : "";
      const filterVal = f.value.toLowerCase();

      switch (f.operator) {
        case "equals":
          return str === filterVal;
        case "not_equals":
          return str !== filterVal;
        case "contains":
          return str.includes(filterVal);
        case "is_empty":
          return raw == null || str === "";
        case "is_not_empty":
          return raw != null && str !== "";
        default:
          return true;
      }
    });
  });
}

export function applySort(
  rows: WorkspacePage[],
  values: Record<string, Record<string, unknown>>,
  properties: DatabaseProperty[],
  sortBy: string | undefined,
  sortDir: "asc" | "desc",
  titlePropId?: string,
): WorkspacePage[] {
  if (!sortBy) return rows;
  const prop = properties.find((p) => p.id === sortBy);

  const getKey = (row: WorkspacePage): string | number => {
    // Title property: use the row title instead of the value map.
    if (prop?.type === "title" || sortBy === titlePropId) {
      return (row.title || "").toLowerCase();
    }
    const raw = values[row.id]?.[sortBy];
    if (raw == null || raw === "") return "";
    // Date & number: coerce so numeric comparison is stable.
    if (prop?.type === "date") {
      const t = Date.parse(String(raw));
      return Number.isNaN(t) ? 0 : t;
    }
    if (prop?.type === "number") {
      const n = Number(raw);
      return Number.isNaN(n) ? 0 : n;
    }
    // Person: sort by the first id — good enough for a "group by person".
    if (prop?.type === "person") {
      const first = Array.isArray(raw) ? raw[0] : raw;
      return String(first ?? "").toLowerCase();
    }
    return String(raw).toLowerCase();
  };

  const sign = sortDir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const ak = getKey(a);
    const bk = getKey(b);
    // Push empty values to the bottom regardless of direction so an asc
    // sort on a mostly-empty column doesn't leave the user staring at gaps.
    if (ak === "" && bk !== "") return 1;
    if (bk === "" && ak !== "") return -1;
    if (ak < bk) return -1 * sign;
    if (ak > bk) return 1 * sign;
    return 0;
  });
}

/** Free-text search over the row title + any string property values. */
export function applySearch(
  rows: WorkspacePage[],
  values: Record<string, Record<string, unknown>>,
  searchQuery: string,
): WorkspacePage[] {
  const q = searchQuery.trim().toLowerCase();
  if (!q) return rows;
  return rows.filter((row) => {
    if (row.title.toLowerCase().includes(q)) return true;
    const rowVals = values[row.id];
    if (rowVals) {
      for (const val of Object.values(rowVals)) {
        if (typeof val === "string" && val.toLowerCase().includes(q))
          return true;
      }
    }
    return false;
  });
}

export interface FilterSortSearchArgs {
  rows: WorkspacePage[];
  values: Record<string, Record<string, unknown>>;
  filters: ViewFilter[];
  properties: DatabaseProperty[];
  sortBy: string | undefined;
  sortDir: "asc" | "desc";
  searchQuery: string;
  titlePropId?: string;
}

/** filter → sort → search, in that order. */
export function filterSortSearchRows({
  rows,
  values,
  filters,
  properties,
  sortBy,
  sortDir,
  searchQuery,
  titlePropId,
}: FilterSortSearchArgs): WorkspacePage[] {
  const filtered = applyFilters(rows, values, filters, properties, titlePropId);
  const sorted = applySort(
    filtered,
    values,
    properties,
    sortBy,
    sortDir,
    titlePropId,
  );
  return applySearch(sorted, values, searchQuery);
}
