"use server";

import { createAdminClient, createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { type ActionResult, success, error } from "@/lib/types/actions";
import { getServerContext } from "@/lib/core/context";
import {
  getTeamsCore,
  getUserVisibleTeamsCore,
  getTeamBySlugCore,
  getTeamsWithStatsCore,
  createTeamCore,
  updateTeamCore,
  deleteTeamCore,
  permanentlyDeleteTeamCore,
  reactivateTeamCore,
} from "@/lib/core/teams";
import type {
  Team,
  TeamWithStats,
  CreateTeamInput,
  UpdateTeamInput,
} from "@/lib/types/teams";

// Get teams visible to current user (filtered by membership for non-owners)
// NOTE: This now properly filters by team membership - use for all dropdowns/selectors
export async function getTeams(): Promise<Team[]> {
  const ctx = await getServerContext();
  if (!ctx) return [];

  const supabase = await createAdminClient();
  // Use filtered version - owners see all, members see only their teams
  const result = await getUserVisibleTeamsCore(ctx, supabase);

  return result.ok ? result.data : [];
}

/**
 * Get teams visible to the current user
 * - Org owners see all teams
 * - Members only see teams they belong to
 */
export async function getUserVisibleTeams(): Promise<Team[]> {
  const ctx = await getServerContext();
  if (!ctx) return [];

  const supabase = await createAdminClient();
  const result = await getUserVisibleTeamsCore(ctx, supabase);

  return result.ok ? result.data : [];
}

/**
 * Returns the slug of the first team the current user can see in the given
 * target org. Used by the org switcher to land users on a team board across
 * orgs — bypasses the current user's server context (which is tied to the
 * source org). Returns null if no visible team or no person record in target.
 */
export async function getFirstVisibleTeamSlugInOrg(
  targetOrgId: string,
): Promise<string | null> {
  const authClient = await createClient();
  const {
    data: { user },
  } = await authClient.auth.getUser();
  if (!user) return null;

  const supabase = await createAdminClient();

  const { data: person } = await supabase
    .from("people")
    .select("id, role")
    .eq("org_id", targetOrgId)
    .eq("auth_user_id", user.id)
    .eq("is_active", true)
    .maybeSingle();

  if (!person) return null;

  if (person.role === "org_owner") {
    const { data } = await supabase
      .from("teams")
      .select("slug")
      .eq("org_id", targetOrgId)
      .eq("is_active", true)
      .order("name")
      .limit(1)
      .maybeSingle();
    return data?.slug ?? null;
  }

  const { data: memberships } = await supabase
    .from("person_teams")
    .select("teams!inner(slug, name, is_active, org_id)")
    .eq("person_id", person.id)
    .is("left_team_at", null);

  if (!memberships?.length) return null;

  const teams = memberships
    .map((m) => (m as unknown as { teams: { slug: string; name: string; is_active: boolean; org_id: string } }).teams)
    .filter((t) => t && t.is_active && t.org_id === targetOrgId)
    .sort((a, b) => a.name.localeCompare(b.name));

  return teams[0]?.slug ?? null;
}

/**
 * Get teams visible to a specific user (for use when user context is already known)
 * This avoids re-fetching the user and using potentially stale cookie data.
 */
export async function getUserVisibleTeamsForUser(user: {
  id: string;
  org_id: string;
  role: string;
  team_ids: string[];
}): Promise<Team[]> {
  const ctx = {
    orgId: user.org_id,
    personId: user.id,
    role: user.role,
    teamIds: user.team_ids,
  };

  const supabase = await createAdminClient();
  const result = await getUserVisibleTeamsCore(ctx, supabase);

  return result.ok ? result.data : [];
}

// Get a team by its slug (orgId is kept for API compatibility but uses current user's org)
export async function getTeamBySlug(
  orgId: string,
  slug: string,
): Promise<Team | null> {
  const ctx = await getServerContext();
  if (!ctx) return null;

  const supabase = await createAdminClient();
  // Use the orgId from the URL (source of truth during org switches)
  // instead of the cookie-based ctx.orgId which may lag behind.
  const result = await getTeamBySlugCore(slug, { ...ctx, orgId }, supabase);

  return result.ok ? result.data : null;
}

// Get team ID by slug (convenience function)
export async function getTeamIdBySlug(
  orgId: string,
  slug: string,
): Promise<string | null> {
  const team = await getTeamBySlug(orgId, slug);
  return team?.id || null;
}

export async function getTeamsWithStats(): Promise<TeamWithStats[]> {
  const ctx = await getServerContext();
  if (!ctx) return [];

  const supabase = await createAdminClient();
  const result = await getTeamsWithStatsCore(ctx, supabase);

  return result.ok ? result.data : [];
}

// ============================================
// Team Management (Org Owner Only)
// ============================================

/**
 * Create a new team
 * Only org owners can do this
 */
export async function createTeam(
  input: CreateTeamInput,
): Promise<ActionResult<Team>> {
  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();
  const result = await createTeamCore(input, ctx, supabase);

  if (!result.ok) {
    return error(result.error);
  }

  revalidatePath("/", "layout");
  return success(result.data);
}

/**
 * Update an existing team
 * Only org owners can do this
 */
export async function updateTeam(
  teamId: string,
  input: UpdateTeamInput,
): Promise<ActionResult<Team>> {
  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();
  const result = await updateTeamCore(teamId, input, ctx, supabase);

  if (!result.ok) {
    return error(result.error);
  }

  revalidatePath("/", "layout");
  return success(result.data);
}

/**
 * Delete a team (soft delete by setting is_active = false)
 * Only org owners can do this
 */
export async function deleteTeam(teamId: string): Promise<ActionResult<void>> {
  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();
  const result = await deleteTeamCore(teamId, ctx, supabase);

  if (!result.ok) {
    return error(result.error);
  }

  revalidatePath("/", "layout");
  return success(undefined);
}

/**
 * Permanently delete a team (hard delete)
 * Only org owners can do this
 * Warning: This will cascade delete related data
 */
export async function permanentlyDeleteTeam(
  teamId: string,
): Promise<ActionResult<void>> {
  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();
  const result = await permanentlyDeleteTeamCore(teamId, ctx, supabase);

  if (!result.ok) {
    return error(result.error);
  }

  revalidatePath("/", "layout");
  return success(undefined);
}

/**
 * Reactivate a team
 * Only org owners can do this
 */
export async function reactivateTeam(
  teamId: string,
): Promise<ActionResult<void>> {
  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();
  const result = await reactivateTeamCore(teamId, ctx, supabase);

  if (!result.ok) {
    return error(result.error);
  }

  revalidatePath("/", "layout");
  return success(undefined);
}
