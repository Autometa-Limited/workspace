// Typed key builder for the IndexedDB cache. One source of truth for the
// `v1:` prefix so we can bump the cache schema version (to invalidate every
// previously-written entry) by changing it here.
//
// Why one file instead of inlining strings: a typo in a key silently splits
// reads from writes — the reader never sees the writer's value. Centralising
// catches that at compile time.

const VERSION = "v1";

export const cacheKeys = {
  /** Sidebar workspace tree for an org (top-level pages). */
  tree: (orgId: string) => `${VERSION}:tree:${orgId}`,
  /** Sidebar teamspaces for an org. */
  teamspaces: (orgId: string) => `${VERSION}:teamspaces:${orgId}`,
  /** Sidebar favorite pages for an org. */
  favorites: (orgId: string) => `${VERSION}:favorites:${orgId}`,
  /** Page metadata (title, icon, cover, parent, type — no content). */
  pageMeta: (pageId: string) => `${VERSION}:page:meta:${pageId}`,
  /** Page content (BlockNote JSON blocks). IDB-only — never KV. */
  pageContent: (pageId: string) => `${VERSION}:page:content:${pageId}`,
  /** Direct children of a parent page. */
  children: (parentId: string) => `${VERSION}:children:${parentId}`,
  /** Database properties. */
  dbProperties: (databaseId: string) =>
    `${VERSION}:db:props:${databaseId}`,
  /** Database views. */
  dbViews: (databaseId: string) => `${VERSION}:db:views:${databaseId}`,
  /** Database rows + per-row values, batched into one envelope so we
   * don't end up with the rows hit and the values miss. */
  dbRows: (databaseId: string) => `${VERSION}:db:rows:${databaseId}`,
} as const;

export type CacheKey = ReturnType<(typeof cacheKeys)[keyof typeof cacheKeys]>;
