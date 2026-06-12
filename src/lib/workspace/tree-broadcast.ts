/**
 * Client-side event used to invalidate the sidebar's workspace tree
 * after a mutation that the sidebar might not otherwise notice.
 *
 * Sidebar fetches its tree once on mount via a useEffect whose
 * dependencies (currentOrg.id, hasWorkspace, workspacePagesProp.length)
 * don't change after the initial render — so router.refresh() and
 * revalidateTag("workspace-tree") on the server side never propagated
 * into the client component. The "About Us" page created from the
 * workspace landing page didn't appear in the sidebar, and pages
 * deleted via the context menu kept showing.
 *
 * Sidebar listens for the "workspace-tree-changed" window event and
 * bumps an internal counter that's in its background-fetch effect's
 * dep list. Mutation callers dispatch this event after their action
 * settles (next to router.refresh) so the sidebar refetches.
 */
export const WORKSPACE_TREE_CHANGED_EVENT = "workspace-tree-changed";

export function broadcastWorkspaceTreeChanged(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(WORKSPACE_TREE_CHANGED_EVENT));
}
