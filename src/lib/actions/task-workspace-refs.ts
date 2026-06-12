"use server";

import { createAdminClient } from "@/lib/supabase/server";
import { getEffectiveOrgId } from "./organizations";
import { revalidatePath } from "next/cache";
import type { TaskWorkspaceRefView } from "@/lib/types/task-workspace-refs";

/**
 * All delivery-context links on a task (Product / Client / BRD / …), each with
 * its linked row + parent database joined. Both workspace_page_id and
 * database_page_id are FKs to workspace_pages, so we resolve titles in a single
 * follow-up query and map in JS rather than fight the dual-embed.
 */
export async function getTaskWorkspaceRefs(
  taskId: string,
): Promise<TaskWorkspaceRefView[]> {
  const supabase = await createAdminClient();
  const { data, error } = await supabase
    .from("task_workspace_refs")
    .select("*")
    .eq("task_id", taskId)
    .order("created_at", { ascending: true });

  if (error || !data) {
    if (error) console.error("Error fetching task workspace refs:", error);
    return [];
  }

  const pageIds = Array.from(
    new Set(
      data.flatMap((r) => [r.workspace_page_id, r.database_page_id]),
    ),
  ).filter((id): id is string => Boolean(id));

  const { data: pages } = pageIds.length
    ? await supabase
        .from("workspace_pages")
        .select("id, title, page_type")
        .in("id", pageIds)
    : { data: [] };

  const byId = new Map(
    (pages || []).map((p) => [p.id, p as { id: string; title: string; page_type: string }]),
  );

  return data.map((r) => ({
    ...r,
    page: byId.get(r.workspace_page_id) ?? null,
    database: r.database_page_id ? (byId.get(r.database_page_id) ?? null) : null,
  })) as TaskWorkspaceRefView[];
}

/**
 * Link a task to a Workspace row. The "kind" is derived from the row's parent
 * database (denormalised into database_page_id for fast grouping/filtering).
 * Idempotent via the UNIQUE(task_id, workspace_page_id) constraint.
 */
export async function linkTaskToWorkspaceRow(
  taskId: string,
  workspacePageId: string,
): Promise<{ success: boolean; error?: string }> {
  const supabase = await createAdminClient();
  const orgId = await getEffectiveOrgId();
  if (!orgId) return { success: false, error: "No organization in context" };

  // Resolve the linked page's parent database (the "lens"). A database_row's
  // parent is its database; a database page is its own lens; a plain page has
  // no lens (null).
  const { data: page } = await supabase
    .from("workspace_pages")
    .select("id, parent_id, page_type")
    .eq("id", workspacePageId)
    .single();

  const databasePageId =
    page?.page_type === "database_row"
      ? page.parent_id
      : page?.page_type === "database"
        ? page.id
        : null;

  const { error } = await supabase.from("task_workspace_refs").insert({
    org_id: orgId,
    task_id: taskId,
    workspace_page_id: workspacePageId,
    database_page_id: databasePageId,
  });

  if (error) {
    if (error.code === "23505") return { success: true }; // already linked
    console.error("Error linking task to workspace row:", error);
    return { success: false, error: error.message };
  }

  revalidatePath("/", "layout");
  return { success: true };
}

/** Remove a single delivery-context link by its row id. */
export async function unlinkTaskWorkspaceRef(
  id: string,
): Promise<{ success: boolean; error?: string }> {
  const supabase = await createAdminClient();
  const { error } = await supabase
    .from("task_workspace_refs")
    .delete()
    .eq("id", id);

  if (error) {
    console.error("Error unlinking task workspace ref:", error);
    return { success: false, error: error.message };
  }

  revalidatePath("/", "layout");
  return { success: true };
}
