/**
 * Core People Business Logic
 *
 * Contains the core business logic for people operations.
 * Used by both server actions and MCP tools.
 */

import { SupabaseClient } from "@supabase/supabase-js";
import type { CoreContext, CoreResult } from "./types";
import { ok, err } from "./types";
import { isOwner } from "./context";
import { logCreate, logUpdate, logDelete, toAuditContext } from "./audit";
import type {
  Person,
  PersonWithTeams,
  PersonWithStats,
  SimplePerson,
  CreatePersonInput,
  UpdatePersonInput,
} from "@/lib/types/people";

// Re-export types for convenience
export type {
  Person,
  PersonWithTeams,
  PersonWithStats,
  SimplePerson,
  CreatePersonInput,
  UpdatePersonInput,
};

/**
 * Get simple list of people for dropdowns.
 * - If teamId is provided, returns people from that team
 * - If no teamId, org owners see all people, members see only people from their teams
 */
export async function getPeopleCore(
  ctx: CoreContext,
  supabase: SupabaseClient,
  options?: { teamId?: string },
): Promise<CoreResult<SimplePerson[]>> {
  // If filtering by specific team, get from person_teams
  if (options?.teamId) {
    const { data, error: queryError } = await supabase
      .from("person_teams")
      .select("person:people(id, name, email, role)")
      .eq("team_id", options.teamId)
      .is("left_team_at", null);

    if (queryError) {
      console.error("Error fetching team people:", queryError);
      return err("Failed to fetch people");
    }

    const people = (data || []).map((d) => {
      const person = Array.isArray(d.person) ? d.person[0] : d.person;
      return {
        id: person?.id || "",
        name: person?.name || "",
        email: person?.email,
        role: person?.role,
      };
    });

    return ok(people);
  }

  // Org owners see all active people
  if (isOwner(ctx)) {
    const { data, error: queryError } = await supabase
      .from("people")
      .select("id, name, email, role")
      .eq("org_id", ctx.orgId)
      .eq("is_active", true)
      .order("name");

    if (queryError) {
      console.error("Error fetching people:", queryError);
      return err("Failed to fetch people");
    }

    return ok(data || []);
  }

  // Non-owners see only people from their teams
  if (ctx.teamIds.length === 0) {
    return ok([]);
  }

  // Get people who are members of the user's teams
  const { data: teamMembers, error: membersError } = await supabase
    .from("person_teams")
    .select("person_id")
    .in("team_id", ctx.teamIds)
    .is("left_team_at", null);

  if (membersError) {
    console.error("Error fetching team members:", membersError);
    return err("Failed to fetch people");
  }

  const personIds = [...new Set(teamMembers?.map((m) => m.person_id) || [])];

  if (personIds.length === 0) {
    return ok([]);
  }

  const { data, error: queryError } = await supabase
    .from("people")
    .select("id, name, email, role")
    .eq("org_id", ctx.orgId)
    .eq("is_active", true)
    .in("id", personIds)
    .order("name");

  if (queryError) {
    console.error("Error fetching people:", queryError);
    return err("Failed to fetch people");
  }

  return ok(data || []);
}

/**
 * Get a person by ID with team memberships.
 */
export async function getPersonByIdCore(
  personId: string,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<PersonWithTeams>> {
  const { data: person, error: queryError } = await supabase
    .from("people")
    .select(
      "id, org_id, name, email, role, job_title, is_active, is_on_leave, created_at",
    )
    .eq("id", personId)
    .eq("org_id", ctx.orgId)
    .single();

  if (queryError) {
    console.error("Error fetching person:", queryError);
    return err("Person not found");
  }

  // Get team memberships
  const { data: teamData } = await supabase
    .from("person_teams")
    .select(
      `
      allocation_percent,
      is_primary,
      team:teams(id, name)
    `,
    )
    .eq("person_id", personId)
    .is("left_team_at", null);

  const teams = (teamData || []).map((pt) => {
    const team = Array.isArray(pt.team) ? pt.team[0] : pt.team;
    return {
      id: team?.id || "",
      name: team?.name || "",
      allocation_percent: pt.allocation_percent || 100,
      is_primary: pt.is_primary || false,
    };
  });

  return ok({ ...person, teams });
}

/**
 * Get people with stats (task counts, KR ownership).
 */
export async function getPeopleWithStatsCore(
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<PersonWithStats[]>> {
  // Get all people with their teams
  const { data: people, error: queryError } = await supabase
    .from("people")
    .select(
      `
      id,
      org_id,
      name,
      email,
      role,
      job_title,
      is_active,
      is_on_leave,
      created_at,
      person_teams(
        allocation_percent,
        is_primary,
        left_team_at,
        team:teams(id, name)
      )
    `,
    )
    .eq("org_id", ctx.orgId)
    .order("name");

  if (queryError) {
    console.error("Error fetching people:", queryError);
    return err("Failed to fetch people");
  }

  // Get task counts per person
  const { data: taskCounts } = await supabase
    .from("tasks")
    .select("assignee_id")
    .is("archived_at", null)
    .in("status", ["todo", "in_progress"]);

  const taskCountMap = new Map<string, number>();
  (taskCounts || []).forEach((t) => {
    if (t.assignee_id) {
      taskCountMap.set(
        t.assignee_id,
        (taskCountMap.get(t.assignee_id) || 0) + 1,
      );
    }
  });

  // Get KR ownership counts
  const { data: companyKRs } = await supabase
    .from("company_key_results")
    .select("owner_id");

  const { data: teamKRs } = await supabase
    .from("team_key_results")
    .select("owner_id");

  const krCountMap = new Map<string, number>();
  [...(companyKRs || []), ...(teamKRs || [])].forEach((kr) => {
    if (kr.owner_id) {
      krCountMap.set(kr.owner_id, (krCountMap.get(kr.owner_id) || 0) + 1);
    }
  });

  const result = (people || []).map((p) => ({
    id: p.id,
    org_id: p.org_id,
    name: p.name,
    email: p.email,
    role: p.role,
    job_title: p.job_title,
    is_active: p.is_active,
    is_on_leave: p.is_on_leave ?? false,
    created_at: p.created_at,
    teams: (p.person_teams || [])
      .filter((pt) => !pt.left_team_at)
      .map((pt) => {
        const team = Array.isArray(pt.team) ? pt.team[0] : pt.team;
        return {
          id: team?.id || "",
          name: team?.name || "",
          allocation_percent: pt.allocation_percent || 100,
          is_primary: pt.is_primary || false,
        };
      }),
    open_tasks: taskCountMap.get(p.id) || 0,
    owned_krs: krCountMap.get(p.id) || 0,
  }));

  return ok(result);
}

/**
 * Get current user's info.
 */
export async function getMyInfoCore(
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<
  CoreResult<{
    personId: string | null;
    orgId: string;
    orgSlug?: string;
    orgName?: string;
    role: string;
    teamIds: string[];
  }>
> {
  const { data: org } = await supabase
    .from("organizations")
    .select("id, name, slug")
    .eq("id", ctx.orgId)
    .single();

  return ok({
    personId: ctx.personId,
    orgId: ctx.orgId,
    orgSlug: org?.slug,
    orgName: org?.name,
    role: ctx.role,
    teamIds: ctx.teamIds,
  });
}

/**
 * Create a new person.
 * Requires org owner permissions.
 */
export async function createPersonCore(
  input: CreatePersonInput,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<Person>> {
  if (!isOwner(ctx)) {
    return err("Only organization owners can create people");
  }

  const validRoles = ["org_owner", "member"];
  if (!validRoles.includes(input.role)) {
    return err(`Invalid role. Must be one of: ${validRoles.join(", ")}`);
  }

  const { data, error: insertError } = await supabase
    .from("people")
    .insert({
      org_id: ctx.orgId,
      name: input.name,
      email: input.email,
      role: input.role,
      job_title: input.job_title || null,
      is_active: true,
    })
    .select()
    .single();

  if (insertError) {
    console.error("Error creating person:", insertError);
    return err(insertError.message);
  }

  await logCreate("people", data, toAuditContext(ctx), supabase);

  return ok(data);
}

/**
 * Update an existing person.
 * Requires org owner permissions.
 */
export async function updatePersonCore(
  personId: string,
  input: UpdatePersonInput,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<Person>> {
  if (!isOwner(ctx)) {
    return err("Only organization owners can update people");
  }

  if (input.role) {
    const validRoles = ["org_owner", "member"];
    if (!validRoles.includes(input.role)) {
      return err(`Invalid role. Must be one of: ${validRoles.join(", ")}`);
    }
  }

  // Fetch existing record for audit diff
  const { data: existing } = await supabase
    .from("people")
    .select("*")
    .eq("id", personId)
    .eq("org_id", ctx.orgId)
    .single();

  const updateData: Record<string, unknown> = {};
  if (input.name) updateData.name = input.name;
  if (input.email) updateData.email = input.email;
  if (input.role) updateData.role = input.role;
  if (input.job_title !== undefined) updateData.job_title = input.job_title;
  if (input.is_active !== undefined) updateData.is_active = input.is_active;
  if (input.is_on_leave !== undefined)
    updateData.is_on_leave = input.is_on_leave;

  const { data, error: updateError } = await supabase
    .from("people")
    .update(updateData)
    .eq("id", personId)
    .eq("org_id", ctx.orgId)
    .select()
    .single();

  if (updateError) {
    console.error("Error updating person:", updateError);
    return err(updateError.message);
  }

  if (existing) {
    await logUpdate(
      "people",
      personId,
      existing,
      data,
      toAuditContext(ctx),
      supabase,
    );
  }

  return ok(data);
}

/**
 * Deactivate a person (soft delete).
 * Requires org owner permissions.
 */
export async function deactivatePersonCore(
  personId: string,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<{ id: string; name: string }>> {
  if (!isOwner(ctx)) {
    return err("Only organization owners can deactivate people");
  }

  // Prevent self-deactivation
  if (personId === ctx.personId) {
    return err("You cannot deactivate yourself");
  }

  // Fetch existing record for audit diff
  const { data: existing } = await supabase
    .from("people")
    .select("*")
    .eq("id", personId)
    .eq("org_id", ctx.orgId)
    .single();

  const { data, error: updateError } = await supabase
    .from("people")
    .update({ is_active: false })
    .eq("id", personId)
    .eq("org_id", ctx.orgId)
    .select("id, name")
    .single();

  if (updateError) {
    console.error("Error deactivating person:", updateError);
    return err(updateError.message);
  }

  if (existing) {
    await logUpdate(
      "people",
      personId,
      existing,
      { ...existing, is_active: false },
      toAuditContext(ctx),
      supabase,
    );
  }

  return ok(data);
}

/**
 * Reactivate a person.
 * Requires org owner permissions.
 */
export async function reactivatePersonCore(
  personId: string,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<Person>> {
  if (!isOwner(ctx)) {
    return err("Only organization owners can reactivate people");
  }

  // Fetch existing record for audit diff
  const { data: existing } = await supabase
    .from("people")
    .select("*")
    .eq("id", personId)
    .eq("org_id", ctx.orgId)
    .single();

  const { data, error: updateError } = await supabase
    .from("people")
    .update({ is_active: true })
    .eq("id", personId)
    .eq("org_id", ctx.orgId)
    .select()
    .single();

  if (updateError) {
    console.error("Error reactivating person:", updateError);
    return err(updateError.message);
  }

  if (existing) {
    await logUpdate(
      "people",
      personId,
      existing,
      data,
      toAuditContext(ctx),
      supabase,
    );
  }

  return ok(data);
}

/**
 * Add person to a team.
 * Requires org owner permissions.
 */
export async function addPersonToTeamCore(
  personId: string,
  teamId: string,
  options: { allocation_percent?: number; is_primary?: boolean },
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<void>> {
  if (!isOwner(ctx)) {
    return err("Only organization owners can manage team membership");
  }

  const { data, error: insertError } = await supabase
    .from("person_teams")
    .insert({
      person_id: personId,
      team_id: teamId,
      allocation_percent: options.allocation_percent || 100,
      is_primary: options.is_primary || false,
      joined_team_at: new Date().toISOString(),
    })
    .select()
    .single();

  if (insertError) {
    console.error("Error adding person to team:", insertError);
    return err(insertError.message);
  }

  await logCreate(
    "person_teams",
    { id: data.id || `${personId}-${teamId}`, ...data },
    toAuditContext(ctx),
    supabase,
  );

  return ok(undefined);
}

/**
 * Remove person from a team.
 * Requires org owner permissions.
 */
export async function removePersonFromTeamCore(
  personId: string,
  teamId: string,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<void>> {
  if (!isOwner(ctx)) {
    return err("Only organization owners can manage team membership");
  }

  // Fetch existing for audit log
  const { data: existing } = await supabase
    .from("person_teams")
    .select("*")
    .eq("person_id", personId)
    .eq("team_id", teamId)
    .is("left_team_at", null)
    .single();

  const { error: deleteError } = await supabase
    .from("person_teams")
    .update({ left_team_at: new Date().toISOString() })
    .eq("person_id", personId)
    .eq("team_id", teamId)
    .is("left_team_at", null);

  if (deleteError) {
    console.error("Error removing person from team:", deleteError);
    return err(deleteError.message);
  }

  if (existing) {
    await logUpdate(
      "person_teams",
      existing.id || `${personId}-${teamId}`,
      existing,
      { ...existing, left_team_at: new Date().toISOString() },
      toAuditContext(ctx),
      supabase,
    );
  }

  return ok(undefined);
}
