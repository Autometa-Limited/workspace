/**
 * Core Standup Business Logic
 *
 * Contains the core business logic for standup operations.
 * Used by both server actions and MCP tools.
 */

import { SupabaseClient } from "@supabase/supabase-js";
import type { CoreContext, CoreResult } from "./types";
import { ok, err } from "./types";
import { isOwner } from "./context";
import { logCreate, logUpdate, logDelete, toAuditContext } from "./audit";
import type { Standup } from "@/lib/types/standups";
import type {
  StandupKpiMeasurement,
  StandupKpiWithRelations,
} from "@/lib/types/standup-tasks";

/**
 * Input for creating a standup
 */
export interface CreateStandupInput {
  date?: string | null;
  yesterday?: string | null;
  today?: string | null;
  notes?: string | null;
  mood?: number | null;
}

/**
 * Input for updating a standup
 */
export interface UpdateStandupInput {
  yesterday?: string | null;
  today?: string | null;
  notes?: string | null;
  mood?: number | null;
}

/**
 * Options for listing standups
 */
export interface GetStandupsOptions {
  limit?: number;
  personId?: string;
  date?: string;
  since?: string;
}

/**
 * Get person IDs of all teammates (people who share at least one team with current user).
 */
async function getTeammatePersonIds(
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<string[]> {
  if (ctx.teamIds.length === 0) {
    return ctx.personId ? [ctx.personId] : [];
  }

  // Get all people who are in ANY of the user's teams
  const { data } = await supabase
    .from("person_teams")
    .select("person_id")
    .in("team_id", ctx.teamIds)
    .is("left_team_at", null);

  if (!data) return ctx.personId ? [ctx.personId] : [];

  // Get unique person IDs
  const personIds = [...new Set(data.map((pt) => pt.person_id))];
  return personIds;
}

/**
 * Get all standups for the organization with optional filters.
 * Non-owners only see standups from teammates (people who share at least one team).
 */
export async function getStandupsCore(
  ctx: CoreContext,
  supabase: SupabaseClient,
  options?: GetStandupsOptions,
): Promise<CoreResult<Standup[]>> {
  // For non-owners, get teammate person IDs first
  let teammateIds: string[] | null = null;
  if (!isOwner(ctx)) {
    teammateIds = await getTeammatePersonIds(ctx, supabase);
    if (teammateIds.length === 0) {
      return ok([]); // No teammates, no standups to show
    }
  }

  let query = supabase
    .from("standups")
    .select(
      `
      *,
      person:people!person_id(id, name, avatar_url, is_on_leave, leave_until),
      standup_tasks(
        id,
        task_id,
        worked_yesterday,
        working_today,
        comment,
        status_before,
        status_after,
        task:tasks!task_id(id, title, status, priority, team_id),
        blocker:blockers!blocker_id(id, title, status, priority)
      ),
      standup_kpi_measurements(
        id,
        kpi_measurement_id,
        measurement:kpi_measurements!kpi_measurement_id(
          id,
          value,
          notes,
          date,
          kpi:kpis!kpi_id(id, name, unit, target_value)
        )
      )
    `,
    )
    .eq("org_id", ctx.orgId)
    .is("archived_at", null)
    .order("date", { ascending: false })
    .order("submitted_at", { ascending: false });

  // Filter by teammates for non-owners
  if (teammateIds) {
    query = query.in("person_id", teammateIds);
  }

  if (options?.limit) {
    query = query.limit(options.limit);
  }

  if (options?.personId) {
    query = query.eq("person_id", options.personId);
  }

  if (options?.date) {
    query = query.eq("date", options.date);
  }

  if (options?.since) {
    query = query.gte("date", options.since);
  }

  const { data, error: queryError } = await query;

  if (queryError) {
    console.error("Error fetching standups:", queryError);
    return err("Failed to fetch standups");
  }

  return ok(data || []);
}

/**
 * Get standups for a specific date.
 */
export async function getStandupsByDateCore(
  date: string,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<Standup[]>> {
  const { data, error: queryError } = await supabase
    .from("standups")
    .select(
      `
      *,
      person:people!person_id(id, name, avatar_url, is_on_leave, leave_until),
      standup_tasks(
        id,
        task_id,
        worked_yesterday,
        working_today,
        comment,
        status_before,
        status_after,
        task:tasks!task_id(id, title, status, priority, team_id),
        blocker:blockers!blocker_id(id, title, status, priority)
      ),
      standup_kpi_measurements(
        id,
        kpi_measurement_id,
        measurement:kpi_measurements!kpi_measurement_id(
          id,
          value,
          notes,
          date,
          kpi:kpis!kpi_id(id, name, unit, target_value)
        )
      )
    `,
    )
    .eq("org_id", ctx.orgId)
    .eq("date", date)
    .is("archived_at", null)
    .order("submitted_at", { ascending: false });

  if (queryError) {
    console.error("Error fetching standups by date:", queryError);
    return err("Failed to fetch standups");
  }

  return ok(data || []);
}

/**
 * Get the current user's standup for a specific date (defaults to today).
 */
export async function getMyStandupCore(
  ctx: CoreContext,
  supabase: SupabaseClient,
  date?: string,
): Promise<CoreResult<Standup | null>> {
  if (!ctx.personId) {
    return err("No person ID available");
  }

  const targetDate = date || new Date().toISOString().split("T")[0];

  const { data, error: queryError } = await supabase
    .from("standups")
    .select(
      `
      *,
      person:people!person_id(id, name, avatar_url, is_on_leave, leave_until),
      standup_tasks(
        id,
        task_id,
        worked_yesterday,
        working_today,
        comment,
        status_before,
        status_after,
        task:tasks!task_id(id, title, status, priority, team_id),
        blocker:blockers!blocker_id(id, title, status, priority)
      ),
      standup_kpi_measurements(
        id,
        kpi_measurement_id,
        measurement:kpi_measurements!kpi_measurement_id(
          id,
          value,
          notes,
          date,
          kpi:kpis!kpi_id(id, name, unit, target_value)
        )
      )
    `,
    )
    .eq("org_id", ctx.orgId)
    .eq("person_id", ctx.personId)
    .eq("date", targetDate)
    .is("archived_at", null)
    .maybeSingle();

  if (queryError) {
    console.error("Error fetching today's standup:", queryError);
    return err("Failed to fetch standup");
  }

  return ok(data);
}

/**
 * Create a new standup.
 */
export async function createStandupCore(
  input: CreateStandupInput,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<Standup>> {
  if (!ctx.personId) {
    return err("No person ID available");
  }

  const standupDate = input.date || new Date().toISOString().split("T")[0];

  // Check if a row already exists for this (person, date) — including archived
  // ones. The unique constraint historically covered archived rows too, so a
  // soft-deleted standup would block re-creation for the same day. If we
  // find a LIVE row, refuse with a clear "edit instead" message; if we find
  // an ARCHIVED row, un-archive it and overwrite — the user clearly wants
  // a fresh standup for this date.
  const { data: existing } = await supabase
    .from("standups")
    .select("id, archived_at")
    .eq("org_id", ctx.orgId)
    .eq("person_id", ctx.personId)
    .eq("date", standupDate)
    .maybeSingle();

  if (existing && !existing.archived_at) {
    return err(
      `Standup already exists for ${standupDate}. Use update instead.`,
    );
  }

  const { data, error: insertError } = existing?.archived_at
    ? await supabase
        .from("standups")
        .update({
          archived_at: null,
          yesterday: input.yesterday || null,
          today: input.today || null,
          notes: input.notes || null,
          mood: input.mood || null,
          submitted_at: new Date().toISOString(),
        })
        .eq("id", existing.id)
        .select(
          `
      *,
      person:people!person_id(id, name, avatar_url)
    `,
        )
        .single()
    : await supabase
        .from("standups")
        .insert({
          org_id: ctx.orgId,
          person_id: ctx.personId,
          date: standupDate,
          yesterday: input.yesterday || null,
          today: input.today || null,
          notes: input.notes || null,
          mood: input.mood || null,
        })
        .select(
          `
      *,
      person:people!person_id(id, name, avatar_url)
    `,
        )
        .single();

  if (insertError) {
    console.error("Error creating standup:", insertError);
    return err(insertError.message);
  }

  await logCreate("standups", data, toAuditContext(ctx), supabase);

  // Auto-clear leave status when someone submits a standup
  // (they're clearly working, so mark them as back from leave)
  const { data: person } = await supabase
    .from("people")
    .select("is_on_leave")
    .eq("id", ctx.personId)
    .single();

  if (person?.is_on_leave) {
    await supabase
      .from("people")
      .update({ is_on_leave: false })
      .eq("id", ctx.personId);
  }

  return ok(data);
}

/**
 * Update an existing standup by ID.
 */
export async function updateStandupCore(
  standupId: string,
  input: UpdateStandupInput,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<Standup>> {
  // Fetch existing record for audit diff
  const { data: existing } = await supabase
    .from("standups")
    .select("*")
    .eq("id", standupId)
    .eq("org_id", ctx.orgId)
    .single();

  const { data, error: updateError } = await supabase
    .from("standups")
    .update(input)
    .eq("id", standupId)
    .eq("org_id", ctx.orgId)
    .select(
      `
      *,
      person:people!person_id(id, name, avatar_url)
    `,
    )
    .single();

  if (updateError) {
    console.error("Error updating standup:", updateError);
    return err(updateError.message);
  }

  if (existing) {
    await logUpdate(
      "standups",
      standupId,
      existing,
      data,
      toAuditContext(ctx),
      supabase,
    );
  }

  return ok(data);
}

/**
 * Update the current user's standup for a specific date.
 */
export async function updateMyStandupCore(
  input: UpdateStandupInput,
  ctx: CoreContext,
  supabase: SupabaseClient,
  date?: string,
): Promise<CoreResult<Standup>> {
  if (!ctx.personId) {
    return err("No person ID available");
  }

  const targetDate = date || new Date().toISOString().split("T")[0];

  // Fetch existing record for audit diff
  const { data: existing } = await supabase
    .from("standups")
    .select("*")
    .eq("org_id", ctx.orgId)
    .eq("person_id", ctx.personId)
    .eq("date", targetDate)
    .single();

  const { data, error: updateError } = await supabase
    .from("standups")
    .update(input)
    .eq("org_id", ctx.orgId)
    .eq("person_id", ctx.personId)
    .eq("date", targetDate)
    .select()
    .single();

  if (updateError) {
    console.error("Error updating standup:", updateError);
    return err(updateError.message);
  }

  if (existing) {
    await logUpdate(
      "standups",
      data.id,
      existing,
      data,
      toAuditContext(ctx),
      supabase,
    );
  }

  return ok(data);
}

/**
 * Delete a standup by ID.
 */
export async function deleteStandupCore(
  standupId: string,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<void>> {
  // Fetch existing record for audit log
  const { data: existing } = await supabase
    .from("standups")
    .select("*")
    .eq("id", standupId)
    .eq("org_id", ctx.orgId)
    .single();

  const { error: archiveError } = await supabase
    .from("standups")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", standupId)
    .eq("org_id", ctx.orgId);

  if (archiveError) {
    console.error("Error archiving standup:", archiveError);
    return err(archiveError.message);
  }

  if (existing) {
    await logDelete("standups", existing, toAuditContext(ctx), supabase);
  }

  return ok(undefined);
}

/**
 * Delete the current user's standup for a specific date.
 */
export async function deleteMyStandupCore(
  ctx: CoreContext,
  supabase: SupabaseClient,
  date?: string,
): Promise<CoreResult<void>> {
  if (!ctx.personId) {
    return err("No person ID available");
  }

  const targetDate = date || new Date().toISOString().split("T")[0];

  // Fetch existing record for audit log
  const { data: existing } = await supabase
    .from("standups")
    .select("*")
    .eq("org_id", ctx.orgId)
    .eq("person_id", ctx.personId)
    .eq("date", targetDate)
    .single();

  const { error: archiveError } = await supabase
    .from("standups")
    .update({ archived_at: new Date().toISOString() })
    .eq("org_id", ctx.orgId)
    .eq("person_id", ctx.personId)
    .eq("date", targetDate);

  if (archiveError) {
    console.error("Error archiving standup:", archiveError);
    return err(archiveError.message);
  }

  if (existing) {
    await logDelete("standups", existing, toAuditContext(ctx), supabase);
  }

  return ok(undefined);
}

/**
 * Get unique dates that have standups.
 */
export async function getStandupDatesCore(
  ctx: CoreContext,
  supabase: SupabaseClient,
  limit?: number,
): Promise<CoreResult<string[]>> {
  const { data, error: queryError } = await supabase
    .from("standups")
    .select("date")
    .eq("org_id", ctx.orgId)
    .is("archived_at", null)
    .order("date", { ascending: false })
    .limit(limit || 30);

  if (queryError) {
    console.error("Error fetching standup dates:", queryError);
    return err("Failed to fetch standup dates");
  }

  // Get unique dates
  const uniqueDates = [...new Set(data?.map((d) => d.date) || [])];
  return ok(uniqueDates);
}

// ============================================
// KPI Measurement Junction Table Functions
// ============================================

/**
 * Link a KPI measurement to a standup.
 */
export async function linkKpiMeasurementToStandupCore(
  standupId: string,
  measurementId: string,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<StandupKpiMeasurement>> {
  const { data, error } = await supabase
    .from("standup_kpi_measurements")
    .insert({
      standup_id: standupId,
      kpi_measurement_id: measurementId,
    })
    .select()
    .single();

  if (error) {
    console.error("Error linking KPI measurement to standup:", error);
    return err(error.message);
  }

  return ok(data);
}

/**
 * Get KPI measurements linked to a standup.
 */
export async function getStandupKpiMeasurementsCore(
  standupId: string,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<StandupKpiWithRelations[]>> {
  const { data, error } = await supabase
    .from("standup_kpi_measurements")
    .select(
      `
      id,
      kpi_measurement_id,
      measurement:kpi_measurements!kpi_measurement_id(
        id,
        value,
        notes,
        date,
        kpi:kpis!kpi_id(
          id,
          name,
          unit,
          target_value
        )
      )
    `,
    )
    .eq("standup_id", standupId);

  if (error) {
    console.error("Error fetching standup KPI measurements:", error);
    return err("Failed to fetch KPI measurements");
  }

  // Transform the data to match our type
  const result: StandupKpiWithRelations[] = (data || [])
    .map((item) => {
      // Handle array from Supabase join
      const measurementRaw = item.measurement;
      const measurementObj = Array.isArray(measurementRaw)
        ? measurementRaw[0]
        : measurementRaw;

      if (!measurementObj) {
        return null;
      }

      // Handle nested kpi join
      const kpiRaw = measurementObj.kpi;
      const kpiObj = Array.isArray(kpiRaw) ? kpiRaw[0] : kpiRaw;

      return {
        id: item.id,
        kpi_measurement_id: item.kpi_measurement_id,
        measurement: {
          id: measurementObj.id,
          value: measurementObj.value,
          notes: measurementObj.notes,
          date: measurementObj.date,
        },
        kpi: kpiObj || { id: "", name: "Unknown", unit: null, target_value: 0 },
      };
    })
    .filter((item): item is StandupKpiWithRelations => item !== null);

  return ok(result);
}

/**
 * Unlink a KPI measurement from a standup.
 */
export async function unlinkKpiMeasurementFromStandupCore(
  linkId: string,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<void>> {
  const { error } = await supabase
    .from("standup_kpi_measurements")
    .delete()
    .eq("id", linkId);

  if (error) {
    console.error("Error unlinking KPI measurement:", error);
    return err(error.message);
  }

  return ok(undefined);
}
