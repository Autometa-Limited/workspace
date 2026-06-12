/**
 * Core Team Business Logic
 *
 * Contains the core business logic for team operations.
 * Used by both server actions and MCP tools.
 */

import { SupabaseClient } from "@supabase/supabase-js";
import type { CoreContext, CoreResult } from "./types";
import { ok, err } from "./types";
import { isOwner } from "./context";
import { logCreate, logUpdate, logDelete, toAuditContext } from "./audit";
import type {
  Team,
  TeamWithMembers,
  TeamWithStats,
  CreateTeamInput,
  UpdateTeamInput,
} from "@/lib/types/teams";

// Re-export types for convenience
export type {
  Team,
  TeamWithMembers,
  TeamWithStats,
  CreateTeamInput,
  UpdateTeamInput,
};

/**
 * Generate slug from name
 */
export function generateSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .trim();
}

/**
 * Get all active teams for the organization.
 */
export async function getTeamsCore(
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<Team[]>> {
  const { data, error: queryError } = await supabase
    .from("teams")
    .select("id, org_id, name, slug, type, description, is_active, created_at")
    .eq("org_id", ctx.orgId)
    .eq("is_active", true)
    .order("name");

  if (queryError) {
    console.error("Error fetching teams:", queryError);
    return err("Failed to fetch teams");
  }

  return ok(data || []);
}

/**
 * Get teams visible to the current user.
 * Owners see all teams, members only see their teams.
 */
export async function getUserVisibleTeamsCore(
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<Team[]>> {
  // Owners see all teams
  if (isOwner(ctx)) {
    return getTeamsCore(ctx, supabase);
  }

  // Non-owners only see teams they belong to
  if (ctx.teamIds.length === 0) {
    return ok([]);
  }

  const { data, error: queryError } = await supabase
    .from("teams")
    .select("id, org_id, name, slug, type, description, is_active, created_at")
    .eq("org_id", ctx.orgId)
    .eq("is_active", true)
    .in("id", ctx.teamIds)
    .order("name");

  if (queryError) {
    console.error("Error fetching user teams:", queryError);
    return err("Failed to fetch teams");
  }

  return ok(data || []);
}

/**
 * Get a team by ID with members.
 */
export async function getTeamByIdCore(
  teamId: string,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<TeamWithMembers>> {
  const { data: team, error: queryError } = await supabase
    .from("teams")
    .select("id, org_id, name, slug, type, description, is_active, created_at")
    .eq("id", teamId)
    .eq("org_id", ctx.orgId)
    .single();

  if (queryError) {
    console.error("Error fetching team:", queryError);
    return err("Team not found");
  }

  // Get members
  const { data: memberData } = await supabase
    .from("person_teams")
    .select(
      `
      allocation_percent,
      is_primary,
      person:people(id, name, email, role)
    `,
    )
    .eq("team_id", teamId)
    .is("left_team_at", null);

  const members = (memberData || []).map((pt) => {
    const person = Array.isArray(pt.person) ? pt.person[0] : pt.person;
    return {
      id: person?.id || "",
      name: person?.name || "",
      email: person?.email,
      role: person?.role || "",
      allocation_percent: pt.allocation_percent || 100,
      is_primary: pt.is_primary || false,
    };
  });

  return ok({ ...team, members });
}

/**
 * Get a team by slug.
 */
export async function getTeamBySlugCore(
  slug: string,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<Team | null>> {
  const { data, error: queryError } = await supabase
    .from("teams")
    .select("id, org_id, name, slug, type, description, is_active, created_at")
    .eq("org_id", ctx.orgId)
    .eq("slug", slug)
    .maybeSingle();

  if (queryError) {
    console.error("Error fetching team by slug:", queryError);
    return err("Failed to fetch team");
  }

  return ok(data);
}

/**
 * Get teams with stats (OKR progress, task counts).
 */
export async function getTeamsWithStatsCore(
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<TeamWithStats[]>> {
  // Get all teams with members
  const { data: teams, error: queryError } = await supabase
    .from("teams")
    .select(
      `
      id,
      org_id,
      name,
      slug,
      type,
      description,
      is_active,
      created_at,
      person_teams(
        allocation_percent,
        left_team_at,
        person:people(id, name, role, is_active)
      )
    `,
    )
    .eq("org_id", ctx.orgId)
    .order("name");

  if (queryError) {
    console.error("Error fetching teams:", queryError);
    return err("Failed to fetch teams");
  }

  // Get team OKR stats with key results and tasks to calculate real progress
  const { data: teamOKRs } = await supabase
    .from("team_okrs")
    .select(
      "team_id, key_results:team_key_results(target_value, current_value, start_value, tasks(status))",
    )
    .eq("status", "active");

  const okrStatsMap = new Map<
    string,
    { count: number; totalProgress: number }
  >();
  (teamOKRs || []).forEach((okr) => {
    // Calculate progress from key results - prefer tasks, fall back to values
    const krs =
      (
        okr as {
          key_results?: {
            target_value?: number;
            current_value?: number;
            start_value?: number;
            tasks?: { status: string }[];
          }[];
        }
      ).key_results || [];
    const progress =
      krs.length > 0
        ? krs.reduce((sum: number, kr) => {
            const hasTasks = kr.tasks && kr.tasks.length > 0;
            if (hasTasks) {
              // Task-based progress: done / total
              const done = kr.tasks!.filter((t) => t.status === "done").length;
              return sum + (done / kr.tasks!.length) * 100;
            }
            // Value-based progress
            const target = kr.target_value || 0;
            const current = kr.current_value || 0;
            const start = kr.start_value || 0;
            if (target === start) return sum + (current >= target ? 100 : 0);
            return (
              sum +
              Math.min(
                100,
                Math.max(0, ((current - start) / (target - start)) * 100),
              )
            );
          }, 0) / krs.length
        : 0;

    const existing = okrStatsMap.get(okr.team_id) || {
      count: 0,
      totalProgress: 0,
    };
    okrStatsMap.set(okr.team_id, {
      count: existing.count + 1,
      totalProgress: existing.totalProgress + progress,
    });
  });

  // Get task counts per team (via team_key_results)
  const { data: tasks } = await supabase
    .from("tasks")
    .select("team_kr_id, status")
    .is("archived_at", null)
    .not("team_kr_id", "is", null)
    .in("status", ["todo", "in_progress"]);

  const { data: teamKRs } = await supabase
    .from("team_key_results")
    .select("id, okr:team_okrs(team_id)");

  const krTeamMap = new Map<string, string>();
  (teamKRs || []).forEach((kr) => {
    const okr = Array.isArray(kr.okr) ? kr.okr[0] : kr.okr;
    if (okr?.team_id) {
      krTeamMap.set(kr.id, okr.team_id);
    }
  });

  const taskCountMap = new Map<string, number>();
  (tasks || []).forEach((t) => {
    if (t.team_kr_id) {
      const teamId = krTeamMap.get(t.team_kr_id);
      if (teamId) {
        taskCountMap.set(teamId, (taskCountMap.get(teamId) || 0) + 1);
      }
    }
  });

  const result = (teams || []).map((t) => {
    const okrStats = okrStatsMap.get(t.id);
    return {
      id: t.id,
      org_id: t.org_id,
      name: t.name,
      slug: t.slug,
      type: t.type,
      description: t.description,
      is_active: t.is_active,
      created_at: t.created_at,
      members: (t.person_teams || [])
        .filter((pt) => {
          if (pt.left_team_at) return false;
          const person = Array.isArray(pt.person) ? pt.person[0] : pt.person;
          return person?.is_active !== false;
        })
        .map((pt) => {
          const person = Array.isArray(pt.person) ? pt.person[0] : pt.person;
          return {
            id: person?.id || "",
            name: person?.name || "",
            role: person?.role || "",
            allocation_percent: pt.allocation_percent || 100,
          };
        }),
      okr_count: okrStats?.count || 0,
      okr_progress: okrStats
        ? Math.round(okrStats.totalProgress / okrStats.count)
        : 0,
      open_tasks: taskCountMap.get(t.id) || 0,
    };
  });

  return ok(result);
}

/**
 * Create a new team.
 * Requires org owner permissions.
 */
export async function createTeamCore(
  input: CreateTeamInput,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<Team>> {
  if (!isOwner(ctx)) {
    return err("Only organization owners can create teams");
  }

  const slug = input.slug || generateSlug(input.name);

  // Check if slug already exists
  const { data: existing } = await supabase
    .from("teams")
    .select("id")
    .eq("org_id", ctx.orgId)
    .eq("slug", slug)
    .maybeSingle();

  if (existing) {
    return err("A team with this name already exists");
  }

  const { data, error: insertError } = await supabase
    .from("teams")
    .insert({
      org_id: ctx.orgId,
      name: input.name,
      slug,
      type: input.type || "revenue_center",
      description: input.description || null,
      is_active: true,
    })
    .select()
    .single();

  if (insertError) {
    console.error("Error creating team:", insertError);
    return err(insertError.message);
  }

  await logCreate("teams", data, toAuditContext(ctx), supabase);

  return ok(data);
}

/**
 * Update an existing team.
 * Requires org owner permissions.
 */
export async function updateTeamCore(
  teamId: string,
  input: UpdateTeamInput,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<Team>> {
  if (!isOwner(ctx)) {
    return err("Only organization owners can update teams");
  }

  // Fetch existing record for audit diff
  const { data: existing } = await supabase
    .from("teams")
    .select("*")
    .eq("id", teamId)
    .eq("org_id", ctx.orgId)
    .single();

  // Build update data, including slug if name changes
  const updateData: Record<string, unknown> = {};
  if (input.name) {
    updateData.name = input.name;
    updateData.slug = input.slug || generateSlug(input.name);
  }
  if (input.type) {
    updateData.type = input.type;
  }
  if (input.description !== undefined) {
    updateData.description = input.description;
  }
  if (input.is_active !== undefined) {
    updateData.is_active = input.is_active;
  }

  const { data, error: updateError } = await supabase
    .from("teams")
    .update(updateData)
    .eq("id", teamId)
    .eq("org_id", ctx.orgId)
    .select()
    .single();

  if (updateError) {
    console.error("Error updating team:", updateError);
    return err(updateError.message);
  }

  if (existing) {
    await logUpdate(
      "teams",
      teamId,
      existing,
      data,
      toAuditContext(ctx),
      supabase,
    );
  }

  return ok(data);
}

/**
 * Delete a team (soft delete by setting is_active = false).
 * Requires org owner permissions.
 */
export async function deleteTeamCore(
  teamId: string,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<{ id: string; name: string }>> {
  if (!isOwner(ctx)) {
    return err("Only organization owners can delete teams");
  }

  // Fetch existing record for audit diff
  const { data: existing } = await supabase
    .from("teams")
    .select("*")
    .eq("id", teamId)
    .eq("org_id", ctx.orgId)
    .single();

  const { data, error: updateError } = await supabase
    .from("teams")
    .update({ is_active: false })
    .eq("id", teamId)
    .eq("org_id", ctx.orgId)
    .select("id, name")
    .single();

  if (updateError) {
    console.error("Error deleting team:", updateError);
    return err(updateError.message);
  }

  if (existing) {
    await logUpdate(
      "teams",
      teamId,
      existing,
      { ...existing, is_active: false },
      toAuditContext(ctx),
      supabase,
    );
  }

  return ok(data);
}

/**
 * Permanently delete a team (hard delete).
 * Requires org owner permissions.
 * Warning: This will cascade delete related data.
 */
export async function permanentlyDeleteTeamCore(
  teamId: string,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<void>> {
  if (!isOwner(ctx)) {
    return err("Only organization owners can permanently delete teams");
  }

  // Fetch existing record for audit log
  const { data: existing } = await supabase
    .from("teams")
    .select("*")
    .eq("id", teamId)
    .eq("org_id", ctx.orgId)
    .single();

  // Remove team memberships first
  await supabase.from("person_teams").delete().eq("team_id", teamId);

  const { error: deleteError } = await supabase
    .from("teams")
    .delete()
    .eq("id", teamId)
    .eq("org_id", ctx.orgId);

  if (deleteError) {
    console.error("Error permanently deleting team:", deleteError);
    return err(deleteError.message);
  }

  if (existing) {
    await logDelete("teams", existing, toAuditContext(ctx), supabase);
  }

  return ok(undefined);
}

/**
 * Reactivate a team.
 * Requires org owner permissions.
 */
export async function reactivateTeamCore(
  teamId: string,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<Team>> {
  if (!isOwner(ctx)) {
    return err("Only organization owners can reactivate teams");
  }

  // Fetch existing record for audit diff
  const { data: existing } = await supabase
    .from("teams")
    .select("*")
    .eq("id", teamId)
    .eq("org_id", ctx.orgId)
    .single();

  const { data, error: updateError } = await supabase
    .from("teams")
    .update({ is_active: true })
    .eq("id", teamId)
    .eq("org_id", ctx.orgId)
    .select()
    .single();

  if (updateError) {
    console.error("Error reactivating team:", updateError);
    return err(updateError.message);
  }

  if (existing) {
    await logUpdate(
      "teams",
      teamId,
      existing,
      data,
      toAuditContext(ctx),
      supabase,
    );
  }

  return ok(data);
}

/**
 * Add a member to a team.
 * Requires org owner or team management permissions.
 */
export async function addTeamMemberCore(
  teamId: string,
  personId: string,
  options: { allocation_percent?: number; is_primary?: boolean },
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<
  CoreResult<{
    team_id: string;
    person_id: string;
    allocation_percent: number;
    is_primary: boolean;
  }>
> {
  // Check if already a member
  const { data: existing } = await supabase
    .from("person_teams")
    .select("id")
    .eq("team_id", teamId)
    .eq("person_id", personId)
    .is("left_team_at", null)
    .maybeSingle();

  if (existing) {
    return err("Person is already a member of this team");
  }

  const { data, error: insertError } = await supabase
    .from("person_teams")
    .insert({
      team_id: teamId,
      person_id: personId,
      allocation_percent: options.allocation_percent || 100,
      is_primary: options.is_primary || false,
      joined_team_at: new Date().toISOString(),
    })
    .select("team_id, person_id, allocation_percent, is_primary")
    .single();

  if (insertError) {
    console.error("Error adding team member:", insertError);
    return err(insertError.message);
  }

  await logCreate(
    "person_teams",
    { id: `${teamId}-${personId}`, ...data },
    toAuditContext(ctx),
    supabase,
  );

  return ok(data);
}

/**
 * Remove a member from a team (soft delete by setting left_team_at).
 */
export async function removeTeamMemberCore(
  teamId: string,
  personId: string,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<void>> {
  // Fetch existing for audit log
  const { data: existing } = await supabase
    .from("person_teams")
    .select("*")
    .eq("team_id", teamId)
    .eq("person_id", personId)
    .is("left_team_at", null)
    .single();

  const { error: updateError } = await supabase
    .from("person_teams")
    .update({ left_team_at: new Date().toISOString() })
    .eq("team_id", teamId)
    .eq("person_id", personId)
    .is("left_team_at", null);

  if (updateError) {
    console.error("Error removing team member:", updateError);
    return err(updateError.message);
  }

  if (existing) {
    await logUpdate(
      "person_teams",
      existing.id || `${teamId}-${personId}`,
      existing,
      { ...existing, left_team_at: new Date().toISOString() },
      toAuditContext(ctx),
      supabase,
    );
  }

  return ok(undefined);
}
