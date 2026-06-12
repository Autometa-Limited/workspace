/**
 * Core KPI Business Logic
 *
 * Contains the core business logic for KPI operations.
 * Used by both server actions and MCP tools.
 */

import { SupabaseClient } from "@supabase/supabase-js";
import type { CoreContext, CoreResult } from "./types";
import { ok, err } from "./types";
import {
  isOwner,
  getTeamFilter,
  canAccessTeam,
} from "./helpers/team-filtering";
import { logCreate, logUpdate, logDelete, toAuditContext } from "./audit";
import type {
  Kpi,
  KpiWithRelations,
  KpiMeasurement,
  KpiMeasurementAggregated,
  KpiContribution,
} from "@/lib/types/kpis";

/**
 * Input for creating a KPI
 */
export interface CreateKpiInput {
  name: string;
  description?: string | null;
  team_id?: string | null;
  owner_id?: string | null;
  target_value: number;
  unit?: string | null;
  frequency?: string | null;
  direction?: string | null;
  source?: string | null;
}

/**
 * Input for updating a KPI
 */
export interface UpdateKpiInput {
  name?: string | null;
  description?: string | null;
  team_id?: string | null;
  owner_id?: string | null;
  target_value?: number | null;
  unit?: string | null;
  frequency?: string | null;
  direction?: string | null;
  is_active?: boolean | null;
}

/**
 * Input for creating a measurement
 */
export interface CreateMeasurementInput {
  kpi_id: string;
  value: number;
  date?: string | null;
  notes?: string | null;
}

/**
 * Get all KPIs for the organization.
 * Non-owners only see KPIs for their teams.
 */
export async function getKpisCore(
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<KpiWithRelations[]>> {
  let query = supabase
    .from("kpis")
    .select(
      `
      *,
      team:teams!kpis_team_id_fkey(id, name),
      owner:people!kpis_owner_id_fkey(id, name)
    `,
    )
    .eq("org_id", ctx.orgId)
    .is("archived_at", null);

  // Non-owners see KPIs for their teams + KPIs they own
  if (!isOwner(ctx)) {
    const teamFilter = getTeamFilter(ctx);
    if (teamFilter && teamFilter.length === 0) {
      // No teams — only show KPIs they own
      query = query.eq("owner_id", ctx.personId);
    } else if (teamFilter) {
      // Show team KPIs OR KPIs they own (even if no team or different team)
      query = query.or(
        `team_id.in.(${teamFilter.join(",")}),owner_id.eq.${ctx.personId}`,
      );
    }
  }

  const { data: kpis, error: queryError } = await query.order("name");

  if (queryError) {
    console.error("Error fetching KPIs:", queryError);
    return err("Failed to fetch KPIs");
  }

  // Get latest measurements for each KPI
  const kpiIds = kpis?.map((k) => k.id) || [];
  if (kpiIds.length === 0) {
    return ok([]);
  }

  const { data: measurements } = await supabase
    .from("kpi_measurements")
    .select("*")
    .in("kpi_id", kpiIds)
    .is("archived_at", null)
    .order("date", { ascending: false });

  // Map latest measurement to each KPI
  const latestByKpi: Record<string, KpiMeasurement> = {};
  measurements?.forEach((m) => {
    if (!latestByKpi[m.kpi_id]) {
      latestByKpi[m.kpi_id] = m;
    }
  });

  const result: KpiWithRelations[] = (kpis || []).map((kpi) => ({
    ...kpi,
    team: kpi.team || null,
    owner: kpi.owner || null,
    latest_measurement: latestByKpi[kpi.id] || null,
  }));

  return ok(result);
}

/**
 * Get a single KPI by ID with measurements.
 */
export async function getKpiByIdCore(
  kpiId: string,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<KpiWithRelations>> {
  const { data: kpi, error: queryError } = await supabase
    .from("kpis")
    .select(
      `
      *,
      team:teams!kpis_team_id_fkey(id, name),
      owner:people!kpis_owner_id_fkey(id, name)
    `,
    )
    .eq("id", kpiId)
    .eq("org_id", ctx.orgId)
    .is("archived_at", null)
    .single();

  if (queryError) {
    console.error("Error fetching KPI:", queryError);
    return err("KPI not found");
  }

  // Verify team access for non-owners
  if (kpi.team_id && !canAccessTeam(ctx, kpi.team_id)) {
    return err("You don't have access to this KPI");
  }

  // Get measurements for this KPI
  const { data: measurements } = await supabase
    .from("kpi_measurements")
    .select("*")
    .eq("kpi_id", kpiId)
    .is("archived_at", null)
    .order("date", { ascending: false })
    .limit(30);

  return ok({
    ...kpi,
    team: kpi.team || null,
    owner: kpi.owner || null,
    measurements: measurements || [],
    latest_measurement: measurements?.[0] || null,
  });
}

/**
 * Create a new KPI.
 */
export async function createKpiCore(
  input: CreateKpiInput,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<Kpi>> {
  // Verify team access if team_id is provided
  if (input.team_id && !canAccessTeam(ctx, input.team_id)) {
    return err("You don't have access to create KPIs for this team");
  }

  const { data, error: insertError } = await supabase
    .from("kpis")
    .insert({
      org_id: ctx.orgId,
      name: input.name,
      description: input.description || null,
      team_id: input.team_id || null,
      owner_id: input.owner_id || null,
      target_value: input.target_value,
      unit: input.unit || null,
      frequency: input.frequency || "weekly",
      direction: input.direction || "higher_is_better",
      source: input.source || "manual",
    })
    .select()
    .single();

  if (insertError) {
    console.error("Error creating KPI:", insertError);
    return err(insertError.message);
  }

  await logCreate("kpis", data, toAuditContext(ctx), supabase);

  return ok(data);
}

/**
 * Update an existing KPI.
 */
export async function updateKpiCore(
  kpiId: string,
  input: UpdateKpiInput,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<Kpi>> {
  // Fetch existing record for audit diff
  const { data: existing } = await supabase
    .from("kpis")
    .select("*")
    .eq("id", kpiId)
    .eq("org_id", ctx.orgId)
    .single();

  if (!existing) {
    return err("KPI not found");
  }

  // Verify team access for non-owners (check both current and target team)
  if (existing.team_id && !canAccessTeam(ctx, existing.team_id)) {
    return err("You don't have access to update this KPI");
  }
  if (input.team_id && !canAccessTeam(ctx, input.team_id)) {
    return err("You don't have access to move KPI to this team");
  }

  // Strip undefined values to avoid overwriting with null
  const cleanInput: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (value !== undefined) cleanInput[key] = value;
  }

  const { data, error: updateError } = await supabase
    .from("kpis")
    .update(cleanInput)
    .eq("id", kpiId)
    .eq("org_id", ctx.orgId)
    .select()
    .single();

  if (updateError) {
    console.error("Error updating KPI:", updateError);
    return err(updateError.message);
  }

  if (existing) {
    await logUpdate(
      "kpis",
      kpiId,
      existing,
      data,
      toAuditContext(ctx),
      supabase,
    );
  }

  return ok(data);
}

/**
 * Delete a KPI and its measurements.
 */
export async function deleteKpiCore(
  kpiId: string,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<void>> {
  // Fetch existing record for audit log
  const { data: existing } = await supabase
    .from("kpis")
    .select("*")
    .eq("id", kpiId)
    .eq("org_id", ctx.orgId)
    .single();

  if (!existing) {
    return err("KPI not found");
  }

  // Verify team access for non-owners
  if (existing.team_id && !canAccessTeam(ctx, existing.team_id)) {
    return err("You don't have access to delete this KPI");
  }

  // Archive measurements
  await supabase
    .from("kpi_measurements")
    .update({ archived_at: new Date().toISOString() })
    .eq("kpi_id", kpiId);

  // Archive the KPI (soft delete)
  const { error: archiveError } = await supabase
    .from("kpis")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", kpiId)
    .eq("org_id", ctx.orgId);

  if (archiveError) {
    console.error("Error archiving KPI:", archiveError);
    return err(archiveError.message);
  }

  if (existing) {
    await logDelete("kpis", existing, toAuditContext(ctx), supabase);
  }

  return ok(undefined);
}

/**
 * Record a KPI measurement.
 */
export async function createMeasurementCore(
  input: CreateMeasurementInput,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<KpiMeasurement>> {
  // Verify KPI exists and belongs to org
  const { data: kpi } = await supabase
    .from("kpis")
    .select("id, team_id, owner_id")
    .eq("id", input.kpi_id)
    .eq("org_id", ctx.orgId)
    .single();

  if (!kpi) {
    return err("KPI not found");
  }

  // Check permissions: org_owner, KPI owner, or team member can record
  const isKpiOwner = kpi.owner_id === ctx.personId;
  const hasTeamAccess = !kpi.team_id || canAccessTeam(ctx, kpi.team_id);

  if (!isOwner(ctx) && !isKpiOwner && !hasTeamAccess) {
    return err("You don't have access to record measurements for this KPI");
  }

  const date = input.date || new Date().toISOString().split("T")[0];

  const { data, error: insertError } = await supabase
    .from("kpi_measurements")
    .insert({
      kpi_id: input.kpi_id,
      value: input.value,
      date,
      notes: input.notes || null,
      recorded_by: ctx.personId,
      source: "manual",
    })
    .select()
    .single();

  if (insertError) {
    console.error("Error creating measurement:", insertError);
    return err(insertError.message);
  }

  await logCreate("kpi_measurements", data, toAuditContext(ctx), supabase);

  return ok(data);
}

/**
 * Delete a KPI measurement.
 */
export async function deleteMeasurementCore(
  measurementId: string,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<void>> {
  // Verify measurement belongs to org via KPI and fetch for audit
  const { data: measurement } = await supabase
    .from("kpi_measurements")
    .select("*")
    .eq("id", measurementId)
    .single();

  if (!measurement) {
    return err("Measurement not found");
  }

  const { data: kpi } = await supabase
    .from("kpis")
    .select("id, team_id")
    .eq("id", measurement.kpi_id)
    .eq("org_id", ctx.orgId)
    .single();

  if (!kpi) {
    return err("Not authorized");
  }

  // Verify team access for non-owners
  if (kpi.team_id && !canAccessTeam(ctx, kpi.team_id)) {
    return err("You don't have access to delete measurements for this KPI");
  }

  // Soft delete — set archived_at. Reads filter by .is("archived_at", null),
  // so archived measurements disappear from lists without losing history.
  const { error: archiveError } = await supabase
    .from("kpi_measurements")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", measurementId);

  if (archiveError) {
    console.error("Error archiving measurement:", archiveError);
    return err(archiveError.message);
  }

  await logDelete(
    "kpi_measurements",
    measurement,
    toAuditContext(ctx),
    supabase,
  );

  return ok(undefined);
}

/**
 * Update an existing KPI measurement (value / date / notes).
 * Access rules match record: org_owner, KPI owner, or team member.
 */
export async function updateMeasurementCore(
  measurementId: string,
  input: { value?: number; date?: string; notes?: string | null },
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<KpiMeasurement>> {
  const { data: measurement } = await supabase
    .from("kpi_measurements")
    .select("*")
    .eq("id", measurementId)
    .is("archived_at", null)
    .single();

  if (!measurement) {
    return err("Measurement not found");
  }

  const { data: kpi } = await supabase
    .from("kpis")
    .select("id, team_id, owner_id")
    .eq("id", measurement.kpi_id)
    .eq("org_id", ctx.orgId)
    .single();

  if (!kpi) {
    return err("Not authorized");
  }

  const isKpiOwner = kpi.owner_id === ctx.personId;
  const hasTeamAccess = !kpi.team_id || canAccessTeam(ctx, kpi.team_id);
  if (!isOwner(ctx) && !isKpiOwner && !hasTeamAccess) {
    return err("You don't have access to update measurements for this KPI");
  }

  const patch: Record<string, unknown> = {};
  if (input.value !== undefined) patch.value = input.value;
  if (input.date !== undefined) patch.date = input.date;
  if (input.notes !== undefined) patch.notes = input.notes;

  if (Object.keys(patch).length === 0) {
    return err("No fields to update");
  }

  const { data, error: updateError } = await supabase
    .from("kpi_measurements")
    .update(patch)
    .eq("id", measurementId)
    .select()
    .single();

  if (updateError) {
    console.error("Error updating measurement:", updateError);
    return err(updateError.message);
  }

  return ok(data);
}

/**
 * Get aggregated KPI measurements by date.
 * Returns measurements grouped by date with individual contributions.
 * Supports multi-contributor KPIs (e.g., each person records their own value).
 */
export async function getKpiMeasurementsAggregatedCore(
  kpiId: string,
  ctx: CoreContext,
  supabase: SupabaseClient,
  limit = 30,
): Promise<CoreResult<KpiMeasurementAggregated[]>> {
  // Verify KPI exists and belongs to org
  const { data: kpi } = await supabase
    .from("kpis")
    .select("id")
    .eq("id", kpiId)
    .eq("org_id", ctx.orgId)
    .single();

  if (!kpi) {
    return err("KPI not found");
  }

  // Fetch measurements with recorder info
  const { data: measurements, error } = await supabase
    .from("kpi_measurements")
    .select(
      `
      id,
      kpi_id,
      date,
      value,
      notes,
      recorded_by,
      created_at,
      recorder:people!kpi_measurements_recorded_by_fkey(id, name)
    `,
    )
    .eq("kpi_id", kpiId)
    .order("date", { ascending: false })
    .order("created_at", { ascending: true });

  if (error) {
    console.error("Error fetching measurements:", error);
    return err("Failed to fetch measurements");
  }

  // Aggregate by date
  const byDate = new Map<string, KpiMeasurementAggregated>();

  for (const m of measurements || []) {
    // Handle array or single object from Supabase join
    const recorderRaw = m.recorder;
    const recorder = Array.isArray(recorderRaw)
      ? (recorderRaw[0] as { id: string; name: string } | undefined)
      : (recorderRaw as { id: string; name: string } | null);
    const contribution: KpiContribution = {
      id: m.id,
      value: m.value,
      notes: m.notes,
      recorded_by: m.recorded_by,
      recorder: recorder || null,
      created_at: m.created_at,
    };

    const existing = byDate.get(m.date);
    if (existing) {
      existing.total_value += m.value;
      existing.contributor_count += 1;
      existing.contributions.push(contribution);
    } else {
      byDate.set(m.date, {
        kpi_id: m.kpi_id,
        date: m.date,
        total_value: m.value,
        contributor_count: 1,
        contributions: [contribution],
      });
    }
  }

  // Return limited results
  const results = Array.from(byDate.values()).slice(0, limit);
  return ok(results);
}
