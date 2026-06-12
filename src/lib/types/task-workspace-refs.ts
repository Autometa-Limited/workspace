import type { Database } from "./database";

export type TaskWorkspaceRef =
  Database["public"]["Tables"]["task_workspace_refs"]["Row"];

/**
 * A delivery-context link resolved for display: the linked Workspace row plus
 * the database it belongs to. The database title is the "kind" (Product /
 * Client / BRD …) — pass it through orgAlias() for the per-org label. There is
 * deliberately NO fixed role enum: the kind is just whichever database the row
 * lives in, so new delivery types need zero schema work.
 */
export interface TaskWorkspaceRefView extends TaskWorkspaceRef {
  page: { id: string; title: string; page_type: string } | null;
  database: { id: string; title: string } | null;
}
