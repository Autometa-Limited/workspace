/**
 * Resolve the title a freshly-created database row / page should get.
 *
 * New rows default to "New Page" (NOT "Untitled") so a just-created page
 * reads as an actionable name everywhere — board cards, the row list, the
 * sidebar — without the user having to rename each one. Callers that pass
 * the placeholder "Untitled" (the optimistic title used while navigating)
 * are treated the same as passing nothing.
 *
 * Used by createDatabaseRow + createDatabaseRowFromTemplate in
 * actions/workspace.ts. Pure function, no I/O — unit-testable directly.
 */
export function defaultRowTitle(
  title: string | null | undefined,
  fallback = "New Page",
): string {
  return title && title !== "Untitled" ? title : fallback;
}
