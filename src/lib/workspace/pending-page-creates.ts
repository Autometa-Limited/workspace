/**
 * Module-level registry of in-flight createPage promises, keyed by the
 * client-allocated optimistic pageId.
 *
 * The /page slash command fires createPage as a fire-and-forget IIFE and
 * inserts a pageMention block immediately. If the user clicks the mention
 * before createPage settles, the new page route runs getWorkspacePage
 * against an id that isn't in the DB yet — the route would either retry
 * for ~13s and then 404, or render a "creating" state. Both feel broken.
 *
 * Instead: register the in-flight promise here keyed by id, and have the
 * mention's navigate() await it before pushing the route. Almost every
 * real click lands AFTER createPage has resolved (typing /page + reaching
 * for the mouse takes ~600ms; createPage on a warm path takes ~150–500ms),
 * so the await is effectively free; pathological "click within 200ms"
 * cases now defer for the remaining few hundred ms instead of crashing
 * into a 404.
 *
 * Entries clean themselves up on settle to avoid memory leaks.
 */

const pending = new Map<string, Promise<unknown>>();

export function registerPendingPageCreate(
  pageId: string,
  promise: Promise<unknown>,
): void {
  pending.set(pageId, promise);
  // Clean up on settle (resolve OR reject). A two-arg .then is used instead
  // of .finally() on purpose: .finally() returns a derived promise that stays
  // REJECTED when `promise` rejects, and nothing catches it — so a failed
  // createPage would leak an unhandled rejection out of this registry. Passing
  // the same handler to both onFulfilled and onRejected lets this cleanup chain
  // absorb the rejection. Real awaiters still see the rejection via their own
  // handlers on the original `promise` (each .then/.catch is independent).
  const cleanup = () => {
    if (pending.get(pageId) === promise) pending.delete(pageId);
  };
  void promise.then(cleanup, cleanup);
}

export function getPendingPageCreate(
  pageId: string,
): Promise<unknown> | undefined {
  return pending.get(pageId);
}
