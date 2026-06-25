// Central MCP argument-normalization layer.
//
// WHY THIS EXISTS
// MCP callers are coding agents / LLM clients, and every one of them serializes
// structured arguments differently. Some pass a real JSON object/array; many
// pass it as a JSON-ENCODED STRING ('{"groupBy":"Type"}', '["a","b"]'). Our
// JSONB columns store a string verbatim as a JSON string, so any reader that
// does `obj.someKey` on what is actually a string gets undefined — silently.
// That was the Atlas board "No Value 100" bug (database_properties.options
// stored as a string → no option columns → every row collapsed to "No Value").
//
// Rather than patch each write door — and re-discover the bug every time a new
// client serializes things its own way — we normalize ONCE at the dispatcher
// boundary (executeTool). Whatever shape a tool arg arrives in, it is converted
// to the workspace-canonical shape before any handler runs.
//
// SAFETY
// This is schema-driven, not a blanket "parse every string that looks like
// JSON". Only the arg keys explicitly declared below, for the specific tool,
// are considered — and a value is only UPGRADED when a string successfully
// parses to the declared kind. Real string fields (titles, text-cell values,
// urls, etc.) are never in the table and are never touched. A string that
// fails to parse is left exactly as-is so the handler/DB can reject it loudly
// instead of this layer destroying data.

/**
 * Coerce a value destined for a JSONB *object* column to a real object.
 * Parses a JSON-string object back into an object; passes real objects through;
 * maps null/undefined/array/invalid-JSON to null so callers can fall back to {}.
 */
export function coerceJsonObject(raw: unknown): Record<string, unknown> | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    try {
      const parsed = JSON.parse(trimmed);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null;
    } catch {
      return null;
    }
  }
  if (typeof raw === "object" && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  return null;
}

/**
 * Array sibling of coerceJsonObject, for JSONB *array* columns/fields.
 * Parses a JSON-string array back into an array; passes real arrays through;
 * maps everything else to null.
 */
export function coerceJsonArray(raw: unknown): unknown[] | null {
  if (raw === null || raw === undefined) return null;
  if (Array.isArray(raw)) return raw;
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    try {
      const parsed = JSON.parse(trimmed);
      return Array.isArray(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }
  return null;
}

type JsonArgKind = "object" | "array";

// Per-tool declaration of which args are JSON object/array shaped. Add a line
// here whenever a tool gains a JSONB-backed arg.
//
// NOT listed (handled elsewhere, on purpose):
//   - page/template block content (`content`, `content_after`): normalizeBlockContent
//     in workspace.ts already parses string→array AND validates, returning a
//     loud error for garbage. Leaving it there keeps that single source of truth.
//   - per-row cell values (update_row_value `value`, create_database_row item
//     `value`): their correct shape depends on the property TYPE, so they need a
//     DB lookup (normalizeRowValueForWrite) the boundary can't do.
const TOOL_JSON_ARGS: Record<string, Record<string, JsonArgKind>> = {
  create_database_property: { options: "object" },
  update_database_property: { options: "object" },
  create_database_view: { config: "object" },
  update_database_view: { config: "object" },
  create_template: { default_properties: "object", child_pages: "array" },
  update_template: { default_properties: "object", child_pages: "array" },
  create_page_from_template: { property_overrides: "object" },
  // The `values` array of {property_id, value} initialisers (each value is then
  // type-normalised per-property inside the handler).
  create_database_row: { values: "array" },
};

/**
 * Normalize a tool call's args in place at the dispatcher boundary. Upgrades a
 * JSON-string arg to the declared object/array shape; leaves everything else
 * untouched. Returns the same `args` reference for convenience.
 */
// An empty string is never a valid UUID. Some MCP clients (incl. Claude) send
// `""` for an id arg they mean to omit (e.g. parent_id / teamspace_id /
// database_id with no value), which reached a uuid column and made Postgres
// throw: `invalid input syntax for type uuid: ""`. Matches `id` and any
// `*_id` key.
const ID_KEY = /(^id$|_id$)/;

export function normalizeToolArgs(
  tool: string,
  args: Record<string, unknown>,
): Record<string, unknown> {
  // Universal (every tool): drop empty-string id-like args so they read as
  // "not provided" — optional ids fall back to null, required ids surface a
  // clean "Missing …" error instead of crashing on the bad uuid.
  for (const key of Object.keys(args)) {
    if (args[key] === "" && ID_KEY.test(key)) {
      delete args[key];
    }
  }

  const spec = TOOL_JSON_ARGS[tool];
  if (!spec) return args;
  for (const [key, kind] of Object.entries(spec)) {
    const v = args[key];
    // Only strings need unwrapping; real objects/arrays are already canonical.
    if (typeof v !== "string") continue;
    const parsed = kind === "array" ? coerceJsonArray(v) : coerceJsonObject(v);
    // Upgrade only on a successful parse — never overwrite with null, so an
    // unparseable string survives for the handler to reject.
    if (parsed !== null) args[key] = parsed;
  }
  return args;
}
