// Same-tab signal that a database's schema or rows changed.
//
// An inline database embed (DatabaseEmbedRenderer) fetches its own data
// client-side, so it doesn't pick up edits made in its table — renaming a
// column, adding a property, etc. persist on the server but the embed's cached
// data would only refresh on a full page reload (`router.refresh()` re-runs
// server components but the embed reads from client state, not props). This
// lightweight window event lets the table tell any embed of the same database,
// in the same tab, to refetch immediately.

export const DB_MUTATED_EVENT = "workspace:db-mutated";

export function notifyDbMutated(databaseId: string | undefined) {
  if (typeof window === "undefined" || !databaseId) return;
  window.dispatchEvent(
    new CustomEvent(DB_MUTATED_EVENT, { detail: { databaseId } }),
  );
}
