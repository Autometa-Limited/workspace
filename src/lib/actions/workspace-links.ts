"use server";

import { createAdminClient } from "@/lib/supabase/server";
import { getEffectiveOrgId } from "./organizations";

export interface LinkableWorkspacePage {
  id: string;
  title: string;
  page_type: string;
}

/**
 * Workspace pages/databases/rows the current org can link to a task as an
 * artifact ("Doc"). Used by the WorkspaceDocLink picker on the task detail.
 * Returns a light list (id, title, type) — the caller builds the href.
 */
export async function listLinkableWorkspacePages(): Promise<
  LinkableWorkspacePage[]
> {
  const orgId = await getEffectiveOrgId();
  if (!orgId) return [];

  const supabase = await createAdminClient();
  const { data, error } = await supabase
    .from("workspace_pages")
    .select("id, title, page_type")
    .eq("org_id", orgId)
    .is("archived_at", null)
    .order("title", { ascending: true })
    .limit(500);

  if (error) {
    console.error("Error listing linkable workspace pages:", error);
    return [];
  }
  return (data || []).map((p) => ({
    id: p.id as string,
    title: (p.title as string) || "Untitled",
    page_type: (p.page_type as string) || "page",
  }));
}

/** Rows inside a given database — used to pick an existing row to link. */
export async function listDatabaseRows(
  databaseId: string,
): Promise<LinkableWorkspacePage[]> {
  const orgId = await getEffectiveOrgId();
  if (!orgId) return [];

  const supabase = await createAdminClient();
  const { data, error } = await supabase
    .from("workspace_pages")
    .select("id, title, page_type")
    .eq("org_id", orgId)
    .eq("parent_id", databaseId)
    .eq("page_type", "database_row")
    .is("archived_at", null)
    .order("created_at", { ascending: false })
    .limit(200);

  if (error) {
    console.error("Error listing database rows:", error);
    return [];
  }
  return (data || []).map((p) => ({
    id: p.id as string,
    title: (p.title as string) || "Untitled",
    page_type: (p.page_type as string) || "database_row",
  }));
}
