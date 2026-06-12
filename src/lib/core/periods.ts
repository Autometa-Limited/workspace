/**
 * Core Period Business Logic
 *
 * Contains the core business logic for period operations.
 * Used by both server actions and MCP tools.
 */

import { SupabaseClient } from "@supabase/supabase-js";
import type { CoreContext, CoreResult } from "./types";
import { ok, err } from "./types";
import { logCreate, logUpdate, logDelete, toAuditContext } from "./audit";
import type { Period } from "@/lib/types/periods";

/**
 * Input for creating a period
 */
export interface CreatePeriodInput {
  name: string;
  type: string;
  start_date?: string | null;
  end_date?: string | null;
  status?: string | null;
  goals?: string | null;
  parent_period_id?: string | null;
}

/**
 * Input for updating a period
 */
export interface UpdatePeriodInput {
  name?: string | null;
  type?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  status?: string | null;
  goals?: string | null;
  parent_period_id?: string | null;
}

/**
 * Period with KR counts
 */
export interface PeriodWithCounts extends Period {
  company_kr_count?: number;
  team_kr_count?: number;
}

/**
 * Get all periods for the organization with KR counts.
 */
export async function getPeriodsCore(
  ctx: CoreContext,
  supabase: SupabaseClient
): Promise<CoreResult<PeriodWithCounts[]>> {
  const { data, error: queryError } = await supabase
    .from("periods")
    .select(`
      *,
      parent_period:periods!parent_period_id(id, name)
    `)
    .eq("org_id", ctx.orgId)
    .is("archived_at", null)
    .order("start_date", { ascending: false, nullsFirst: false });

  if (queryError) {
    console.error("Error fetching periods:", queryError);
    return err("Failed to fetch periods");
  }

  if (!data || data.length === 0) {
    return ok([]);
  }

  // Get counts of linked KRs for each period
  const periodIds = data.map((p) => p.id);

  // Get company KR counts
  const { data: companyKrCounts } = await supabase
    .from("company_key_results")
    .select("period_id")
    .in("period_id", periodIds);

  // Get team KR counts
  const { data: teamKrCounts } = await supabase
    .from("team_key_results")
    .select("period_id")
    .in("period_id", periodIds);

  // Build count maps
  const companyCountMap: Record<string, number> = {};
  const teamCountMap: Record<string, number> = {};

  (companyKrCounts || []).forEach((kr) => {
    if (kr.period_id) {
      companyCountMap[kr.period_id] = (companyCountMap[kr.period_id] || 0) + 1;
    }
  });

  (teamKrCounts || []).forEach((kr) => {
    if (kr.period_id) {
      teamCountMap[kr.period_id] = (teamCountMap[kr.period_id] || 0) + 1;
    }
  });

  // Add counts to periods
  const result: PeriodWithCounts[] = data.map((period) => ({
    ...period,
    company_kr_count: companyCountMap[period.id] || 0,
    team_kr_count: teamCountMap[period.id] || 0,
  }));

  return ok(result);
}

/**
 * Get a single period by ID.
 */
export async function getPeriodByIdCore(
  periodId: string,
  ctx: CoreContext,
  supabase: SupabaseClient
): Promise<CoreResult<Period>> {
  const { data, error: queryError } = await supabase
    .from("periods")
    .select(`
      *,
      parent_period:periods!parent_period_id(id, name)
    `)
    .eq("id", periodId)
    .eq("org_id", ctx.orgId)
    .is("archived_at", null)
    .single();

  if (queryError) {
    console.error("Error fetching period:", queryError);
    return err("Period not found");
  }

  return ok(data);
}

/**
 * Get parent periods (annual and quarter only) for dropdown.
 */
export async function getParentPeriodsCore(
  ctx: CoreContext,
  supabase: SupabaseClient
): Promise<CoreResult<{ id: string; name: string }[]>> {
  const { data, error: queryError } = await supabase
    .from("periods")
    .select("id, name")
    .eq("org_id", ctx.orgId)
    .in("type", ["annual", "quarter"])
    .order("start_date", { ascending: false });

  if (queryError) {
    console.error("Error fetching parent periods:", queryError);
    return err("Failed to fetch parent periods");
  }

  return ok(data || []);
}

/**
 * Create a new period.
 */
export async function createPeriodCore(
  input: CreatePeriodInput,
  ctx: CoreContext,
  supabase: SupabaseClient
): Promise<CoreResult<Period>> {
  const validTypes = ["annual", "quarter", "month", "sprint", "custom", "ongoing"];
  if (!validTypes.includes(input.type)) {
    return err(`Invalid type. Must be one of: ${validTypes.join(", ")}`);
  }

  const { data, error: insertError } = await supabase
    .from("periods")
    .insert({
      org_id: ctx.orgId,
      name: input.name,
      type: input.type,
      start_date: input.start_date || null,
      end_date: input.end_date || null,
      status: input.status || "active",
      goals: input.goals || null,
      parent_period_id: input.parent_period_id || null,
    })
    .select()
    .single();

  if (insertError) {
    console.error("Error creating period:", insertError);
    return err(insertError.message);
  }

  // Audit logging
  await logCreate("periods", data, toAuditContext(ctx), supabase);

  return ok(data);
}

/**
 * Update an existing period.
 */
export async function updatePeriodCore(
  periodId: string,
  input: UpdatePeriodInput,
  ctx: CoreContext,
  supabase: SupabaseClient
): Promise<CoreResult<Period>> {
  // Fetch existing for audit
  const { data: existing, error: fetchError } = await supabase
    .from("periods")
    .select("*")
    .eq("id", periodId)
    .eq("org_id", ctx.orgId)
    .single();

  if (fetchError || !existing) {
    return err("Period not found");
  }

  // Validate type if provided
  if (input.type) {
    const validTypes = ["annual", "quarter", "month", "sprint", "custom", "ongoing"];
    if (!validTypes.includes(input.type)) {
      return err(`Invalid type. Must be one of: ${validTypes.join(", ")}`);
    }
  }

  const { data, error: updateError } = await supabase
    .from("periods")
    .update(input)
    .eq("id", periodId)
    .eq("org_id", ctx.orgId)
    .select()
    .single();

  if (updateError) {
    console.error("Error updating period:", updateError);
    return err(updateError.message);
  }

  // Audit logging
  await logUpdate("periods", periodId, existing, data, toAuditContext(ctx), supabase);

  return ok(data);
}

/**
 * Delete a period.
 */
export async function deletePeriodCore(
  periodId: string,
  ctx: CoreContext,
  supabase: SupabaseClient
): Promise<CoreResult<void>> {
  // Fetch period before delete for audit
  const { data: period, error: fetchError } = await supabase
    .from("periods")
    .select("*")
    .eq("id", periodId)
    .eq("org_id", ctx.orgId)
    .single();

  if (fetchError || !period) {
    return err("Period not found");
  }

  const { error: archiveError } = await supabase
    .from("periods")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", periodId)
    .eq("org_id", ctx.orgId);

  if (archiveError) {
    console.error("Error archiving period:", archiveError);
    return err(archiveError.message);
  }

  // Audit logging
  await logDelete("periods", period, toAuditContext(ctx), supabase);

  return ok(undefined);
}
