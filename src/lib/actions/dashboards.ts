"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/server";
import { getEffectiveOrgId } from "./organizations";
import { HATS, hatLabel } from "@/lib/types/task-roles";
import type { Database } from "@/lib/types/database";

export type Dashboard = Database["public"]["Tables"]["dashboards"]["Row"];

/** Configured dashboards (created in Settings → Modules). Org-wide + the
 *  team's, if a team is given. */
export async function getDashboards(teamId?: string): Promise<Dashboard[]> {
  const orgId = await getEffectiveOrgId();
  if (!orgId) return [];
  const supabase = await createAdminClient();
  let q = supabase
    .from("dashboards")
    .select("*")
    .eq("org_id", orgId)
    .order("position", { ascending: true });
  if (teamId) q = q.or(`team_id.is.null,team_id.eq.${teamId}`);
  const { data, error } = await q;
  if (error) {
    console.error("Error fetching dashboards:", error);
    return [];
  }
  return (data || []) as Dashboard[];
}

export async function createDashboard(
  name: string,
  lens: string,
  role: string | null,
  teamId?: string | null,
): Promise<{ success: boolean; id?: string; error?: string }> {
  const orgId = await getEffectiveOrgId();
  if (!orgId) return { success: false, error: "No organization in context" };
  if (!name.trim()) return { success: false, error: "Name is required" };
  if (lens === "role" && !role?.trim())
    return { success: false, error: "Role is required for a role dashboard" };

  const supabase = await createAdminClient();
  const { data: last } = await supabase
    .from("dashboards")
    .select("position")
    .eq("org_id", orgId)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();

  const { data, error } = await supabase
    .from("dashboards")
    .insert({
      org_id: orgId,
      team_id: teamId || null,
      name: name.trim(),
      lens,
      role: lens === "role" ? role : null,
      position: (last?.position ?? 0) + 1,
    })
    .select("id")
    .single();

  if (error) {
    console.error("Error creating dashboard:", error);
    return { success: false, error: error.message };
  }
  revalidatePath("/", "layout");
  return { success: true, id: data.id };
}

export async function updateDashboard(
  id: string,
  patch: { name?: string; role?: string; team_id?: string | null },
): Promise<{ success: boolean; error?: string }> {
  const supabase = await createAdminClient();
  const { error } = await supabase.from("dashboards").update(patch).eq("id", id);
  if (error) {
    console.error("Error updating dashboard:", error);
    return { success: false, error: error.message };
  }
  revalidatePath("/", "layout");
  return { success: true };
}

export async function deleteDashboard(
  id: string,
): Promise<{ success: boolean; error?: string }> {
  const supabase = await createAdminClient();
  const { error } = await supabase.from("dashboards").delete().eq("id", id);
  if (error) {
    console.error("Error deleting dashboard:", error);
    return { success: false, error: error.message };
  }
  revalidatePath("/", "layout");
  return { success: true };
}

/**
 * The roles a dashboard can be scoped to. Derived dynamically — every role
 * actually present in task_roles, UNION the canonical HATS registry (itself
 * free-text/extensible). Nothing hardcoded: add a new hat anywhere and a
 * dashboard for it appears automatically.
 */
export interface DashboardRole {
  key: string;
  label: string;
  count: number; // hat assignments across the org
}

export async function getDashboardRoles(): Promise<DashboardRole[]> {
  const orgId = await getEffectiveOrgId();
  if (!orgId) return [];

  const supabase = await createAdminClient();
  const { data } = await supabase
    .from("task_roles")
    .select("role")
    .eq("org_id", orgId);

  const counts = new Map<string, number>();
  for (const r of data || []) {
    const role = r.role as string;
    counts.set(role, (counts.get(role) || 0) + 1);
  }

  const keys = new Set<string>([
    ...HATS.map((h) => h.key),
    ...counts.keys(),
  ]);

  return Array.from(keys)
    .map((k) => ({ key: k, label: hatLabel(k), count: counts.get(k) || 0 }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

export interface DashboardFeature {
  id: string;
  title: string;
  status: string;
  priority: string | null;
  stage: string | null;
  stageColor: string | null;
  holders: string[]; // people holding the selected hat on this feature
  links: { kind: string; title: string }[]; // delivery context (product/client/…)
}

export interface RoleDashboard {
  role: string;
  label: string;
  totalFeatures: number;
  byStage: { stage: string; count: number; color: string | null }[];
  features: DashboardFeature[];
}

/**
 * Build a role dashboard: every feature where someone holds `role` (optionally
 * narrowed to one person), grouped by pipeline stage, with delivery-context
 * links (Product/Client/…) resolved. All from native tables — always live.
 */
export async function getRoleDashboard(
  role: string,
  personId?: string,
  aliases?: Record<string, string>,
): Promise<RoleDashboard> {
  const orgId = await getEffectiveOrgId();
  const empty: RoleDashboard = {
    role,
    label: hatLabel(role),
    totalFeatures: 0,
    byStage: [],
    features: [],
  };
  if (!orgId) return empty;

  const supabase = await createAdminClient();

  // 1) hat assignments for this role → task ids + holder names
  let rolesQuery = supabase
    .from("task_roles")
    .select("task_id, person_id, person:people(id, name)")
    .eq("org_id", orgId)
    .eq("role", role);
  if (personId) rolesQuery = rolesQuery.eq("person_id", personId);
  const { data: roleRows } = await rolesQuery;

  const holdersByTask = new Map<string, string[]>();
  for (const r of roleRows || []) {
    const taskId = r.task_id as string;
    const person = r.person as unknown as { name?: string } | null;
    const name = person?.name || "Unknown";
    (holdersByTask.get(taskId) ?? holdersByTask.set(taskId, []).get(taskId)!).push(name);
  }
  const taskIds = Array.from(holdersByTask.keys());
  if (taskIds.length === 0) return empty;

  return assembleDashboard(supabase, taskIds, {
    label: hatLabel(role),
    role,
    holdersByTask,
    aliases,
  });
}

type AdminClient = Awaited<ReturnType<typeof createAdminClient>>;

/**
 * Shared assembly: given a set of task ids, build the RoleDashboard shape
 * (features with stage + delivery-context links, grouped by stage). Used by
 * every feature-list lens (role, product/target).
 */
async function assembleDashboard(
  supabase: AdminClient,
  taskIds: string[],
  opts: {
    label: string;
    role?: string;
    holdersByTask?: Map<string, string[]>;
    aliases?: Record<string, string>;
  },
): Promise<RoleDashboard> {
  const { label, role = "", holdersByTask, aliases } = opts;

  const { data: tasks } = await supabase
    .from("tasks")
    .select(
      "id, title, status, priority, pipeline_stage:pipeline_stages!tasks_pipeline_stage_id_fkey(name, color)",
    )
    .in("id", taskIds);

  const { data: refs } = await supabase
    .from("task_workspace_refs")
    .select("task_id, workspace_page_id, database_page_id")
    .in("task_id", taskIds);

  const pageIds = Array.from(
    new Set((refs || []).flatMap((r) => [r.workspace_page_id, r.database_page_id])),
  ).filter((id): id is string => Boolean(id));
  const { data: pages } = pageIds.length
    ? await supabase.from("workspace_pages").select("id, title").in("id", pageIds)
    : { data: [] };
  const pageTitle = new Map(
    (pages || []).map((p) => [p.id as string, (p.title as string) || "Untitled"]),
  );
  const linksByTask = new Map<string, { kind: string; title: string }[]>();
  for (const r of refs || []) {
    const dbTitle = r.database_page_id ? pageTitle.get(r.database_page_id) : null;
    const kind = (dbTitle && (aliases?.[dbTitle] || dbTitle)) || "Other";
    const title = pageTitle.get(r.workspace_page_id) || "Untitled";
    const tid = r.task_id as string;
    (linksByTask.get(tid) ?? linksByTask.set(tid, []).get(tid)!).push({ kind, title });
  }

  const features: DashboardFeature[] = (tasks || []).map((t) => {
    const stage = t.pipeline_stage as unknown as {
      name?: string;
      color?: string;
    } | null;
    return {
      id: t.id as string,
      title: (t.title as string) || "Untitled",
      status: t.status as string,
      priority: (t.priority as string) ?? null,
      stage: stage?.name ?? null,
      stageColor: stage?.color ?? null,
      holders: holdersByTask?.get(t.id as string) ?? [],
      links: linksByTask.get(t.id as string) ?? [],
    };
  });

  const stageAgg = new Map<string, { count: number; color: string | null }>();
  for (const f of features) {
    const key = f.stage ?? "(no stage)";
    const prev = stageAgg.get(key);
    stageAgg.set(key, {
      count: (prev?.count ?? 0) + 1,
      color: prev?.color ?? f.stageColor,
    });
  }

  return {
    role,
    label,
    totalFeatures: features.length,
    byStage: Array.from(stageAgg.entries()).map(([stage, v]) => ({
      stage,
      count: v.count,
      color: v.color,
    })),
    features,
  };
}

// ============================================================
// Product / target lens
// ============================================================

export interface DeliveryTarget {
  id: string; // workspace_page_id of the linked record
  title: string;
  kind: string; // its database label (Product / Client / …)
}

/** Distinct Workspace records that features are linked to — the pickable
 *  targets for a product-lens dashboard. Generic: any linked record, labelled
 *  by its database. */
export async function getDeliveryTargets(
  aliases?: Record<string, string>,
): Promise<DeliveryTarget[]> {
  const orgId = await getEffectiveOrgId();
  if (!orgId) return [];
  const supabase = await createAdminClient();

  const { data: refs } = await supabase
    .from("task_workspace_refs")
    .select("workspace_page_id, database_page_id")
    .eq("org_id", orgId);
  if (!refs || refs.length === 0) return [];

  const ids = Array.from(
    new Set(refs.flatMap((r) => [r.workspace_page_id, r.database_page_id])),
  ).filter((id): id is string => Boolean(id));
  const { data: pages } = await supabase
    .from("workspace_pages")
    .select("id, title")
    .in("id", ids);
  const title = new Map(
    (pages || []).map((p) => [p.id as string, (p.title as string) || "Untitled"]),
  );

  const seen = new Map<string, DeliveryTarget>();
  for (const r of refs) {
    if (seen.has(r.workspace_page_id)) continue;
    const dbTitle = r.database_page_id ? title.get(r.database_page_id) : null;
    seen.set(r.workspace_page_id, {
      id: r.workspace_page_id,
      title: title.get(r.workspace_page_id) || "Untitled",
      kind: (dbTitle && (aliases?.[dbTitle] || dbTitle)) || "Record",
    });
  }
  return Array.from(seen.values()).sort((a, b) =>
    a.kind === b.kind ? a.title.localeCompare(b.title) : a.kind.localeCompare(b.kind),
  );
}

/** Product/target dashboard: every feature linked to a Workspace record,
 *  grouped by stage. Same shape as a role dashboard, reusing the renderer. */
export async function getTargetDashboard(
  workspacePageId: string,
  aliases?: Record<string, string>,
): Promise<RoleDashboard> {
  const orgId = await getEffectiveOrgId();
  const empty: RoleDashboard = {
    role: "",
    label: "",
    totalFeatures: 0,
    byStage: [],
    features: [],
  };
  if (!orgId) return empty;
  const supabase = await createAdminClient();

  const { data: refs } = await supabase
    .from("task_workspace_refs")
    .select("task_id")
    .eq("org_id", orgId)
    .eq("workspace_page_id", workspacePageId);
  const taskIds = Array.from(new Set((refs || []).map((r) => r.task_id as string)));

  const { data: target } = await supabase
    .from("workspace_pages")
    .select("title")
    .eq("id", workspacePageId)
    .maybeSingle();
  const label = (target?.title as string) || "Record";

  if (taskIds.length === 0) return { ...empty, label };
  return assembleDashboard(supabase, taskIds, { label, aliases });
}

// ============================================================
// Leadership lens — org rollup
// ============================================================

export interface LeadershipDashboard {
  totalFeatures: number;
  shipped: number;
  blocked: number;
  byStage: { stage: string; count: number }[];
  byProduct: { label: string; count: number }[];
  byHat: { label: string; count: number }[];
}

export async function getLeadershipDashboard(
  aliases?: Record<string, string>,
): Promise<LeadershipDashboard> {
  const empty: LeadershipDashboard = {
    totalFeatures: 0,
    shipped: 0,
    blocked: 0,
    byStage: [],
    byProduct: [],
    byHat: [],
  };
  const orgId = await getEffectiveOrgId();
  if (!orgId) return empty;
  const supabase = await createAdminClient();

  const { data: tasks } = await supabase
    .from("tasks")
    .select(
      "id, status, pipeline_stage:pipeline_stages!tasks_pipeline_stage_id_fkey(name)",
    )
    .eq("org_id", orgId)
    .limit(2000);

  const stageAgg = new Map<string, number>();
  let shipped = 0;
  let blocked = 0;
  for (const t of tasks || []) {
    const stage = t.pipeline_stage as unknown as { name?: string } | null;
    const key = stage?.name ?? "(no stage)";
    stageAgg.set(key, (stageAgg.get(key) ?? 0) + 1);
    if (t.status === "done") shipped++;
    if (t.status === "blocked") blocked++;
  }

  // by product/target — group delivery links by their record title
  const { data: refs } = await supabase
    .from("task_workspace_refs")
    .select("workspace_page_id")
    .eq("org_id", orgId);
  const targetCount = new Map<string, number>();
  for (const r of refs || [])
    targetCount.set(
      r.workspace_page_id,
      (targetCount.get(r.workspace_page_id) ?? 0) + 1,
    );
  const { data: tPages } = targetCount.size
    ? await supabase
        .from("workspace_pages")
        .select("id, title")
        .in("id", Array.from(targetCount.keys()))
    : { data: [] };
  const tTitle = new Map(
    (tPages || []).map((p) => [p.id as string, (p.title as string) || "Untitled"]),
  );
  const byProduct = Array.from(targetCount.entries())
    .map(([id, count]) => ({ label: tTitle.get(id) || "Untitled", count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  // by hat
  const { data: roleRows } = await supabase
    .from("task_roles")
    .select("role")
    .eq("org_id", orgId);
  const hatAgg = new Map<string, number>();
  for (const r of roleRows || [])
    hatAgg.set(r.role as string, (hatAgg.get(r.role as string) ?? 0) + 1);

  return {
    totalFeatures: (tasks || []).length,
    shipped,
    blocked,
    byStage: Array.from(stageAgg.entries())
      .map(([stage, count]) => ({ stage, count }))
      .sort((a, b) => b.count - a.count),
    byProduct,
    byHat: Array.from(hatAgg.entries())
      .map(([k, count]) => ({ label: hatLabel(k), count }))
      .sort((a, b) => b.count - a.count),
  };
}
