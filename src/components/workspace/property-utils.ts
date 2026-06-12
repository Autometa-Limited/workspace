import type { DatabaseProperty } from "@/lib/actions/workspace";

export interface PropertyOption {
  id?: string;
  label: string;
  color: string;
}

// Auto types are populated from row metadata at render time.
// They have no per-row stored value in row_values / row.properties.
export const AUTO_PROPERTY_TYPES = [
  "created_time",
  "last_edited_time",
  "created_by",
  "last_edited_by",
] as const;

export type AutoPropertyType = (typeof AUTO_PROPERTY_TYPES)[number];

export function isAutoPropertyType(type: string): type is AutoPropertyType {
  return (AUTO_PROPERTY_TYPES as readonly string[]).includes(type);
}

// Read-only types cannot be edited inline.
export const READ_ONLY_PROPERTY_TYPES = new Set<string>([
  ...AUTO_PROPERTY_TYPES,
  "rollup",
  "formula",
  "relation",
]);

export function isReadOnlyPropertyType(type: string): boolean {
  return READ_ONLY_PROPERTY_TYPES.has(type);
}

// Resolve auto-property value from row metadata.
// Caller passes minimal row metadata; we map type → field.
export interface RowMetadataForAuto {
  created_at?: string | null;
  updated_at?: string | null;
  created_by?: string | null;
  last_edited_by?: string | null;
}

export function resolveAutoPropertyValue(
  type: AutoPropertyType,
  row: RowMetadataForAuto,
): string | null {
  switch (type) {
    case "created_time":
      return row.created_at ?? null;
    case "last_edited_time":
      return row.updated_at ?? null;
    case "created_by":
      return row.created_by ?? null;
    case "last_edited_by":
      // Fall back to created_by when row was never edited (NULL post-migration).
      return row.last_edited_by ?? row.created_by ?? null;
  }
}

/**
 * Notion-style status groups. Each group holds an ordered list of
 * option labels that belong to it; the same option must not appear
 * in more than one group. The four group keys (to_do, in_progress,
 * complete, custom) match Notion's vocabulary. `custom` covers user-
 * defined groupings Notion exposes alongside the default three.
 */
export interface StatusGroups {
  to_do: string[];
  in_progress: string[];
  complete: string[];
  custom?: { name: string; labels: string[] }[];
}

export const STATUS_GROUP_LABELS: Record<
  "to_do" | "in_progress" | "complete",
  string
> = {
  to_do: "To-do",
  in_progress: "In progress",
  complete: "Complete",
};

/**
 * Read status groups from the property options. Returns null when the
 * property has no groups configured — caller should render flat
 * columns in that case (today's behaviour, preserved as a fallback).
 */
export function parseStatusGroups(
  prop: DatabaseProperty,
): StatusGroups | null {
  const opts = prop.options as Record<string, unknown> | null;
  if (!opts) return null;
  const groups = opts.groups as Record<string, unknown> | undefined;
  if (!groups || typeof groups !== "object") return null;

  const labelArray = (key: string): string[] => {
    const v = groups[key];
    if (!Array.isArray(v)) return [];
    // Two accepted shapes: array of strings, or array of {label} / {name}.
    return v.map((item) => {
      if (typeof item === "string") return item;
      if (item && typeof item === "object") {
        const obj = item as Record<string, unknown>;
        if (typeof obj.label === "string") return obj.label;
        if (typeof obj.name === "string") return obj.name;
      }
      return "";
    }).filter((s) => s.length > 0);
  };

  const to_do = labelArray("to_do");
  const in_progress = labelArray("in_progress");
  const complete = labelArray("complete");
  const customRaw = groups.custom;
  const custom = Array.isArray(customRaw)
    ? (customRaw as Array<Record<string, unknown>>).map((g) => ({
        name: typeof g.name === "string" ? g.name : "Other",
        labels: Array.isArray(g.labels)
          ? (g.labels as unknown[]).filter(
              (l): l is string => typeof l === "string",
            )
          : [],
      }))
    : undefined;

  // Treat as "no groups" if every bucket is empty — the property
  // exists but the author never configured groups. Avoids showing
  // empty group headers in the kanban.
  if (
    to_do.length === 0 &&
    in_progress.length === 0 &&
    complete.length === 0 &&
    (!custom || custom.length === 0)
  ) {
    return null;
  }
  return { to_do, in_progress, complete, custom };
}

/**
 * Parse property options from either format:
 * - New: { options: [{ label, color }] }
 * - Seed: { values: [...], colors: { label: color } }
 */
export function parsePropertyOptions(prop: DatabaseProperty): PropertyOption[] {
  const opts = prop.options as Record<string, unknown>;
  if (!opts) return [];

  // Format 1: { options: [{ id?, label, color }] }
  if (Array.isArray(opts.options)) {
    return (
      opts.options as { id?: string; label: string; color?: string }[]
    ).map((o) => ({
      id: o.id,
      label: o.label,
      color: o.color || "default",
    }));
  }

  // Format 2: { values: [...], colors: { label: color } }
  if (Array.isArray(opts.values)) {
    const colors = (opts.colors as Record<string, string>) || {};
    return (opts.values as string[]).map((v) => ({
      label: v,
      color: colors[v] || "default",
    }));
  }

  return [];
}

/**
 * Badge color classes for status/select badges
 */
export function getStatusBadgeColor(color: string): string {
  const colorMap: Record<string, string> = {
    red: "border-red-300 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950 dark:text-red-300",
    orange:
      "border-orange-300 bg-orange-50 text-orange-700 dark:border-orange-800 dark:bg-orange-950 dark:text-orange-300",
    yellow:
      "border-yellow-300 bg-yellow-50 text-yellow-700 dark:border-yellow-800 dark:bg-yellow-950 dark:text-yellow-300",
    green:
      "border-green-300 bg-green-50 text-green-700 dark:border-green-800 dark:bg-green-950 dark:text-green-300",
    blue: "border-blue-300 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950 dark:text-blue-300",
    purple:
      "border-purple-300 bg-purple-50 text-purple-700 dark:border-purple-800 dark:bg-purple-950 dark:text-purple-300",
    pink: "border-pink-300 bg-pink-50 text-pink-700 dark:border-pink-800 dark:bg-pink-950 dark:text-pink-300",
    gray: "border-gray-300 bg-gray-50 text-gray-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300",
    brown:
      "border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-300",
    default:
      "border-gray-200 bg-gray-50 text-gray-600 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-400",
  };
  return colorMap[color] || colorMap.default;
}

/**
 * Subtle tinted card background for board view cards
 * (Notion-style cards that take the color of their column group)
 */
export function getCardTintColor(color: string): string {
  const colorMap: Record<string, string> = {
    red: "bg-red-50 border-red-200 hover:bg-red-100 dark:bg-red-950/40 dark:border-red-900/40 dark:hover:bg-red-950/60",
    orange:
      "bg-orange-50 border-orange-200 hover:bg-orange-100 dark:bg-orange-950/40 dark:border-orange-900/40 dark:hover:bg-orange-950/60",
    yellow:
      "bg-yellow-50 border-yellow-200 hover:bg-yellow-100 dark:bg-yellow-950/40 dark:border-yellow-900/40 dark:hover:bg-yellow-950/60",
    green:
      "bg-green-50 border-green-200 hover:bg-green-100 dark:bg-green-950/40 dark:border-green-900/40 dark:hover:bg-green-950/60",
    blue: "bg-blue-50 border-blue-200 hover:bg-blue-100 dark:bg-blue-950/40 dark:border-blue-900/40 dark:hover:bg-blue-950/60",
    purple:
      "bg-purple-50 border-purple-200 hover:bg-purple-100 dark:bg-purple-950/40 dark:border-purple-900/40 dark:hover:bg-purple-950/60",
    pink: "bg-pink-50 border-pink-200 hover:bg-pink-100 dark:bg-pink-950/40 dark:border-pink-900/40 dark:hover:bg-pink-950/60",
    gray: "bg-gray-50 border-gray-200 hover:bg-gray-100 dark:bg-gray-900/50 dark:border-gray-800/50 dark:hover:bg-gray-900/70",
    brown:
      "bg-amber-50 border-amber-200 hover:bg-amber-100 dark:bg-amber-950/40 dark:border-amber-900/40 dark:hover:bg-amber-950/60",
    default: "bg-card/80 border-border/40 hover:bg-card hover:border-border",
  };
  return colorMap[color] || colorMap.default;
}

/**
 * Dot color for board column headers
 */
export function getColumnDotColor(color: string): string {
  const colorMap: Record<string, string> = {
    red: "bg-red-500",
    orange: "bg-orange-500",
    yellow: "bg-yellow-500",
    green: "bg-green-500",
    blue: "bg-blue-500",
    purple: "bg-purple-500",
    pink: "bg-pink-500",
    gray: "bg-gray-500",
    brown: "bg-amber-600",
    default: "bg-gray-400",
  };
  return colorMap[color] || colorMap.default;
}
