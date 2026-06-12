"use server";

import { createAdminClient } from "@/lib/supabase/server";
import { revalidatePath, updateTag } from "next/cache";
import { type ActionResult, success, error } from "@/lib/types/actions";
import { getServerContext } from "@/lib/core/context";
import { getLeaveDatesForEmail } from "@/lib/frappe";
import {
  getPeopleCore,
  getPeopleWithStatsCore,
  createPersonCore,
  updatePersonCore,
  deactivatePersonCore,
  reactivatePersonCore,
  addPersonToTeamCore,
  removePersonFromTeamCore,
} from "@/lib/core/people";
import type {
  PersonWithTeams,
  PersonWithStats,
  SimplePerson,
  CreatePersonInput,
  UpdatePersonInput,
} from "@/lib/types/people";

// Simple list of people for dropdowns
export async function getPeople(): Promise<SimplePerson[]> {
  const ctx = await getServerContext();
  if (!ctx) return [];

  const supabase = await createAdminClient();
  const result = await getPeopleCore(ctx, supabase);

  return result.ok ? result.data : [];
}

export async function getPeopleWithStats(): Promise<PersonWithStats[]> {
  const ctx = await getServerContext();
  if (!ctx) return [];

  const supabase = await createAdminClient();
  const result = await getPeopleWithStatsCore(ctx, supabase);

  return result.ok ? result.data : [];
}

// ============================================
// Person Management (Org Owner Only)
// ============================================

/**
 * Create a new person in the organization
 * Only org owners can do this
 */
export async function createPerson(
  input: CreatePersonInput,
): Promise<ActionResult<PersonWithTeams>> {
  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();
  const result = await createPersonCore(input, ctx, supabase);

  if (!result.ok) {
    return error(result.error);
  }

  revalidatePath("/", "layout");
  updateTag("people");
  return success({
    ...result.data,
    teams: [],
  });
}

/**
 * Update an existing person
 * Only org owners can do this
 */
export async function updatePerson(
  personId: string,
  input: UpdatePersonInput,
): Promise<ActionResult<void>> {
  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();
  const result = await updatePersonCore(personId, input, ctx, supabase);

  if (!result.ok) {
    return error(result.error);
  }

  revalidatePath("/", "layout");
  updateTag("people");
  return success(undefined);
}

/**
 * Deactivate a person (soft delete)
 * Only org owners can do this
 */
export async function deactivatePerson(
  personId: string,
): Promise<ActionResult<void>> {
  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();
  const result = await deactivatePersonCore(personId, ctx, supabase);

  if (!result.ok) {
    return error(result.error);
  }

  revalidatePath("/", "layout");
  updateTag("people");
  return success(undefined);
}

/**
 * Reactivate a person
 * Only org owners can do this
 */
export async function reactivatePerson(
  personId: string,
): Promise<ActionResult<void>> {
  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();
  const result = await reactivatePersonCore(personId, ctx, supabase);

  if (!result.ok) {
    return error(result.error);
  }

  revalidatePath("/", "layout");
  updateTag("people");
  return success(undefined);
}

/**
 * Add person to a team
 * Only org owners can do this
 */
export async function addPersonToTeam(
  personId: string,
  teamId: string,
  allocationPercent: number = 100,
): Promise<ActionResult<void>> {
  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();
  const result = await addPersonToTeamCore(
    personId,
    teamId,
    { allocation_percent: allocationPercent },
    ctx,
    supabase,
  );

  if (!result.ok) {
    return error(result.error);
  }

  revalidatePath("/", "layout");
  updateTag("people");
  return success(undefined);
}

/**
 * Remove person from a team
 * Only org owners can do this
 */
export async function removePersonFromTeam(
  personId: string,
  teamId: string,
): Promise<ActionResult<void>> {
  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();
  const result = await removePersonFromTeamCore(
    personId,
    teamId,
    ctx,
    supabase,
  );

  if (!result.ok) {
    return error(result.error);
  }

  revalidatePath("/", "layout");
  updateTag("people");
  return success(undefined);
}

/**
 * Toggle on-leave status for a person
 * Org owners can toggle for anyone, members can toggle for themselves
 */
export async function togglePersonLeave(
  personId: string,
  isOnLeave: boolean,
): Promise<ActionResult<void>> {
  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  // Members can only toggle their own leave
  if (ctx.role !== "org_owner" && ctx.personId !== personId) {
    return error("You can only toggle your own leave status");
  }

  const supabase = await createAdminClient();
  const { error: dbError } = await supabase
    .from("people")
    .update({ is_on_leave: isOnLeave })
    .eq("id", personId)
    .eq("org_id", ctx.orgId);

  if (dbError) {
    return error(dbError.message);
  }

  revalidatePath("/", "layout");
  updateTag("people");
  return success(undefined);
}

// Returns standup dates for a person for the last 12 months (for heatmap)
export async function getPersonActivityHeatmap(personId: string): Promise<{
  person: {
    id: string;
    name: string;
    email: string;
    role: string;
    job_title: string | null;
    is_active: boolean;
    is_on_leave: boolean;
    teams: { id: string; name: string }[];
  } | null;
  activeDates: string[];
  leaveDates: string[];
}> {
  const ctx = await getServerContext();
  if (!ctx) return { person: null, activeDates: [], leaveDates: [] };

  const supabase = await createAdminClient();
  const since = new Date();
  since.setFullYear(since.getFullYear() - 1);
  const sinceStr = since.toISOString().slice(0, 10);
  const todayStr = new Date().toISOString().slice(0, 10);

  const [personResult, standupsResult] = await Promise.all([
    supabase
      .from("people")
      .select(
        "id, name, email, role, job_title, is_active, is_on_leave, person_teams(team_id, teams(id, name))",
      )
      .eq("id", personId)
      .eq("org_id", ctx.orgId)
      .single(),
    supabase
      .from("standups")
      .select("date")
      .eq("person_id", personId)
      .eq("org_id", ctx.orgId)
      .gte("date", sinceStr)
      .order("date"),
  ]);

  if (personResult.error || !personResult.data)
    return { person: null, activeDates: [], leaveDates: [] };

  const raw = personResult.data as Record<string, unknown>;
  const teamRows =
    (raw.person_teams as
      | { team_id: string; teams: { id: string; name: string } | null }[]
      | null) ?? [];
  const person = {
    id: raw.id as string,
    name: raw.name as string,
    email: raw.email as string,
    role: raw.role as string,
    job_title: raw.job_title as string | null,
    is_active: raw.is_active as boolean,
    is_on_leave: raw.is_on_leave as boolean,
    teams: teamRows.map((t) => ({
      id: t.teams?.id ?? t.team_id,
      name: t.teams?.name ?? "",
    })),
  };

  const activeDates = (standupsResult.data ?? []).map((s) => s.date as string);
  const leaveDatesSet = await getLeaveDatesForEmail(
    person.email,
    sinceStr,
    todayStr,
  );
  const leaveDates = Array.from(leaveDatesSet);
  return { person, activeDates, leaveDates };
}
