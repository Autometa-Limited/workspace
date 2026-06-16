/**
 * Pure helpers for the workspace sidebar's page tree.
 *
 * Extracted so the (otherwise client-only) sidebar's selection logic can be
 * unit-tested: which pages are top-level, which belong to a teamspace, which
 * are children of a given parent, and how optimistic deletes are applied.
 */

export interface SidebarPageNode {
  id: string;
  title: string;
  icon: string | null;
  page_type: string;
  parent_id: string | null;
  teamspace_id: string | null;
}

type WithParent = { parent_id: string | null; page_type: string };
type WithTeamspace = WithParent & { teamspace_id: string | null };

/**
 * Top-level, navigable pages: no parent, and not a database row. Database
 * rows live inside the database view, never in the sidebar tree.
 */
export function selectTopLevelPages<T extends WithParent>(pages: T[]): T[] {
  return pages.filter((p) => !p.parent_id && p.page_type !== "database_row");
}

/**
 * Top-level pages belonging to a teamspace (null = the "Private" bucket).
 */
export function pagesInTeamspace<T extends WithTeamspace>(
  pages: T[],
  teamspaceId: string | null,
): T[] {
  return selectTopLevelPages(pages).filter(
    (p) => (p.teamspace_id ?? null) === teamspaceId,
  );
}

/**
 * Immediate children of a parent for the expandable tree — excludes database
 * rows so a database node doesn't dump hundreds of rows into the sidebar.
 */
export function selectChildPages<T extends WithParent>(
  pages: T[],
  parentId: string,
): T[] {
  return pages.filter(
    (p) => p.parent_id === parentId && p.page_type !== "database_row",
  );
}

/** Drop optimistically-removed ids (pending/confirmed deletes). */
export function excludeHidden<T extends { id: string }>(
  pages: T[],
  hidden: ReadonlySet<string>,
): T[] {
  return hidden.size === 0 ? pages : pages.filter((p) => !hidden.has(p.id));
}

/**
 * Move the node with `activeId` to where `overId` currently sits (drag-to-
 * reorder among siblings). Returns a new array; the input is unchanged. If
 * either id is missing or they're equal, the original list is returned as-is.
 */
export function reorderByIds<T extends { id: string }>(
  nodes: T[],
  activeId: string,
  overId: string,
): T[] {
  if (activeId === overId) return nodes;
  const from = nodes.findIndex((n) => n.id === activeId);
  const to = nodes.findIndex((n) => n.id === overId);
  if (from === -1 || to === -1) return nodes;
  const next = nodes.slice();
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}
