/**
 * Core Retro Business Logic
 *
 * Contains the core business logic for retrospective operations.
 * Used by both server actions and MCP tools.
 */

import { SupabaseClient } from "@supabase/supabase-js";
import type { CoreContext, CoreResult } from "./types";
import { ok, err } from "./types";
import { isOwner, canAccessTeam } from "./helpers/team-filtering";
import { logCreate, logUpdate, logDelete, toAuditContext } from "./audit";
import type { Retro, RetroColumn } from "@/lib/types/retros";

/**
 * Input for creating a retro
 */
export interface CreateRetroInput {
  sprint_id: string;
  team_id: string;
  facilitator_id?: string | null;
  notes?: string | null;
}

/**
 * Input for updating a retro
 */
export interface UpdateRetroInput {
  notes?: string | null;
  lead_accuracy_score?: number | null;
  team_health_score?: number | null;
  what_went_well?: string[] | null;
  what_didnt_go_well?: string[] | null;
  action_items?: string[] | null;
}

/**
 * Options for listing retros
 */
export interface GetRetrosOptions {
  limit?: number;
  teamId?: string;
  sprintId?: string;
}

/**
 * Get all retros for the organization with optional filters.
 * Non-owners only see retros from their teams.
 */
export async function getRetrosCore(
  ctx: CoreContext,
  supabase: SupabaseClient,
  options?: GetRetrosOptions
): Promise<CoreResult<Retro[]>> {
  // For non-owners, restrict to their teams
  if (!isOwner(ctx) && ctx.teamIds.length === 0) {
    return ok([]); // No teams, no retros to show
  }

  let query = supabase
    .from("sprint_retros")
    .select(`
      *,
      sprint:sprints!sprint_id(id, name, number),
      team:teams!team_id(id, name),
      facilitator:people!facilitator_id(id, name)
    `)
    .eq("org_id", ctx.orgId)
    .is("archived_at", null)
    .order("created_at", { ascending: false });

  // Filter by user's teams for non-owners
  if (!isOwner(ctx)) {
    query = query.in("team_id", ctx.teamIds);
  }

  if (options?.limit) {
    query = query.limit(options.limit);
  }

  if (options?.teamId) {
    query = query.eq("team_id", options.teamId);
  }

  if (options?.sprintId) {
    query = query.eq("sprint_id", options.sprintId);
  }

  const { data, error: queryError } = await query;

  if (queryError) {
    console.error("Error fetching retros:", queryError);
    return err("Failed to fetch retros");
  }

  return ok(data || []);
}

/**
 * Get a single retro by ID.
 * Non-owners can only access retros from their teams.
 */
export async function getRetroByIdCore(
  retroId: string,
  ctx: CoreContext,
  supabase: SupabaseClient
): Promise<CoreResult<Retro>> {
  let query = supabase
    .from("sprint_retros")
    .select(`
      *,
      sprint:sprints!sprint_id(id, name, number),
      team:teams!team_id(id, name),
      facilitator:people!facilitator_id(id, name)
    `)
    .eq("id", retroId)
    .eq("org_id", ctx.orgId)
    .is("archived_at", null);

  // For non-owners, restrict to their teams
  if (!isOwner(ctx)) {
    if (ctx.teamIds.length === 0) {
      return err("Access denied: not a member of any team");
    }
    query = query.in("team_id", ctx.teamIds);
  }

  const { data, error: queryError } = await query.single();

  if (queryError) {
    console.error("Error fetching retro:", queryError);
    return err("Retro not found");
  }

  return ok(data);
}

/**
 * Get retro for a specific sprint.
 * Non-owners can only access retros from their teams.
 */
export async function getRetroForSprintCore(
  sprintId: string,
  ctx: CoreContext,
  supabase: SupabaseClient
): Promise<CoreResult<Retro | null>> {
  let query = supabase
    .from("sprint_retros")
    .select(`
      *,
      sprint:sprints!sprint_id(id, name, number),
      team:teams!team_id(id, name),
      facilitator:people!facilitator_id(id, name)
    `)
    .eq("sprint_id", sprintId)
    .eq("org_id", ctx.orgId)
    .is("archived_at", null);

  // For non-owners, restrict to their teams
  if (!isOwner(ctx)) {
    if (ctx.teamIds.length === 0) {
      return ok(null); // No teams, no retro access
    }
    query = query.in("team_id", ctx.teamIds);
  }

  const { data, error: queryError } = await query.maybeSingle();

  if (queryError) {
    console.error("Error fetching retro for sprint:", queryError);
    return err("Failed to fetch retro");
  }

  return ok(data);
}

/**
 * Create a new retro.
 */
export async function createRetroCore(
  input: CreateRetroInput,
  ctx: CoreContext,
  supabase: SupabaseClient
): Promise<CoreResult<Retro>> {
  // Verify team access for non-owners
  if (!canAccessTeam(ctx, input.team_id)) {
    return err("You don't have access to create retros for this team");
  }

  const { data, error: insertError } = await supabase
    .from("sprint_retros")
    .insert({
      org_id: ctx.orgId,
      sprint_id: input.sprint_id,
      team_id: input.team_id,
      facilitator_id: input.facilitator_id || ctx.personId,
      what_went_well: [],
      what_didnt_go_well: [],
      action_items: [],
      participants: ctx.personId ? [ctx.personId] : [],
      notes: input.notes || null,
    })
    .select(`
      *,
      sprint:sprints!sprint_id(id, name, number),
      team:teams!team_id(id, name),
      facilitator:people!facilitator_id(id, name)
    `)
    .single();

  if (insertError) {
    console.error("Error creating retro:", insertError);
    return err(insertError.message);
  }

  await logCreate("sprint_retros", data, toAuditContext(ctx), supabase);

  return ok(data);
}

/**
 * Update an existing retro.
 */
export async function updateRetroCore(
  retroId: string,
  input: UpdateRetroInput,
  ctx: CoreContext,
  supabase: SupabaseClient
): Promise<CoreResult<Retro>> {
  // Fetch existing record for audit diff and team check
  const { data: existing } = await supabase
    .from("sprint_retros")
    .select("*")
    .eq("id", retroId)
    .eq("org_id", ctx.orgId)
    .single();

  if (!existing) {
    return err("Retro not found");
  }

  // Verify team access for non-owners
  if (!canAccessTeam(ctx, existing.team_id)) {
    return err("You don't have access to update this retro");
  }

  const { data, error: updateError } = await supabase
    .from("sprint_retros")
    .update(input)
    .eq("id", retroId)
    .eq("org_id", ctx.orgId)
    .select(`
      *,
      sprint:sprints!sprint_id(id, name, number),
      team:teams!team_id(id, name),
      facilitator:people!facilitator_id(id, name)
    `)
    .single();

  if (updateError) {
    console.error("Error updating retro:", updateError);
    return err(updateError.message);
  }

  if (existing) {
    await logUpdate("sprint_retros", retroId, existing, data, toAuditContext(ctx), supabase);
  }

  return ok(data);
}

/**
 * Delete a retro.
 */
export async function deleteRetroCore(
  retroId: string,
  ctx: CoreContext,
  supabase: SupabaseClient
): Promise<CoreResult<void>> {
  // Fetch existing record for audit log and team check
  const { data: existing } = await supabase
    .from("sprint_retros")
    .select("*")
    .eq("id", retroId)
    .eq("org_id", ctx.orgId)
    .single();

  if (!existing) {
    return err("Retro not found");
  }

  // Verify team access for non-owners
  if (!canAccessTeam(ctx, existing.team_id)) {
    return err("You don't have access to delete this retro");
  }

  // Archive the retro (soft delete)
  const { error: archiveError } = await supabase
    .from("sprint_retros")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", retroId)
    .eq("org_id", ctx.orgId);

  if (archiveError) {
    console.error("Error archiving retro:", archiveError);
    return err(archiveError.message);
  }

  if (existing) {
    await logDelete("sprint_retros", existing, toAuditContext(ctx), supabase);
  }

  return ok(undefined);
}

/**
 * Add item to a retro column.
 */
export async function addRetroItemCore(
  retroId: string,
  column: RetroColumn,
  item: string,
  ctx: CoreContext,
  supabase: SupabaseClient
): Promise<CoreResult<void>> {
  // Get current items and team_id for access check
  const { data: retro, error: fetchError } = await supabase
    .from("sprint_retros")
    .select(`${column}, team_id`)
    .eq("id", retroId)
    .eq("org_id", ctx.orgId)
    .single();

  if (fetchError) {
    console.error("Error fetching retro:", fetchError);
    return err("Retro not found");
  }

  // Verify team access for non-owners
  if (!canAccessTeam(ctx, retro.team_id)) {
    return err("You don't have access to modify this retro");
  }

  const currentItems = (retro as Record<string, string[]>)[column] || [];
  const newItems = [...currentItems, item];

  const { error: updateError } = await supabase
    .from("sprint_retros")
    .update({ [column]: newItems })
    .eq("id", retroId);

  if (updateError) {
    console.error("Error adding retro item:", updateError);
    return err(updateError.message);
  }

  await logUpdate("sprint_retros", retroId, { [column]: currentItems }, { [column]: newItems }, toAuditContext(ctx), supabase);

  return ok(undefined);
}

/**
 * Remove item from a retro column.
 */
export async function removeRetroItemCore(
  retroId: string,
  column: RetroColumn,
  index: number,
  ctx: CoreContext,
  supabase: SupabaseClient
): Promise<CoreResult<void>> {
  // Get current items and team_id for access check
  const { data: retro, error: fetchError } = await supabase
    .from("sprint_retros")
    .select(`${column}, team_id`)
    .eq("id", retroId)
    .eq("org_id", ctx.orgId)
    .single();

  if (fetchError) {
    console.error("Error fetching retro:", fetchError);
    return err("Retro not found");
  }

  // Verify team access for non-owners
  if (!canAccessTeam(ctx, retro.team_id)) {
    return err("You don't have access to modify this retro");
  }

  const currentItems = (retro as Record<string, string[]>)[column] || [];
  if (index < 0 || index >= currentItems.length) {
    return err("Invalid item index");
  }

  const newItems = currentItems.filter((_, i) => i !== index);

  const { error: updateError } = await supabase
    .from("sprint_retros")
    .update({ [column]: newItems })
    .eq("id", retroId);

  if (updateError) {
    console.error("Error removing retro item:", updateError);
    return err(updateError.message);
  }

  await logUpdate("sprint_retros", retroId, { [column]: currentItems }, { [column]: newItems }, toAuditContext(ctx), supabase);

  return ok(undefined);
}

/**
 * Update item in a retro column.
 */
export async function updateRetroItemCore(
  retroId: string,
  column: RetroColumn,
  index: number,
  newText: string,
  ctx: CoreContext,
  supabase: SupabaseClient
): Promise<CoreResult<void>> {
  // Get current items and team_id for access check
  const { data: retro, error: fetchError } = await supabase
    .from("sprint_retros")
    .select(`${column}, team_id`)
    .eq("id", retroId)
    .eq("org_id", ctx.orgId)
    .single();

  if (fetchError) {
    console.error("Error fetching retro:", fetchError);
    return err("Retro not found");
  }

  // Verify team access for non-owners
  if (!canAccessTeam(ctx, retro.team_id)) {
    return err("You don't have access to modify this retro");
  }

  const currentItems = (retro as Record<string, string[]>)[column] || [];
  if (index < 0 || index >= currentItems.length) {
    return err("Invalid item index");
  }

  const newItems = [...currentItems];
  newItems[index] = newText;

  const { error: updateError } = await supabase
    .from("sprint_retros")
    .update({ [column]: newItems })
    .eq("id", retroId);

  if (updateError) {
    console.error("Error updating retro item:", updateError);
    return err(updateError.message);
  }

  await logUpdate("sprint_retros", retroId, { [column]: currentItems }, { [column]: newItems }, toAuditContext(ctx), supabase);

  return ok(undefined);
}

/**
 * Move item between retro columns.
 */
export async function moveRetroItemCore(
  retroId: string,
  fromColumn: RetroColumn,
  toColumn: RetroColumn,
  fromIndex: number,
  ctx: CoreContext,
  supabase: SupabaseClient
): Promise<CoreResult<void>> {
  if (fromColumn === toColumn) {
    return ok(undefined);
  }

  // Get current items from both columns and team_id for access check
  const { data: retro, error: fetchError } = await supabase
    .from("sprint_retros")
    .select(`${fromColumn}, ${toColumn}, team_id`)
    .eq("id", retroId)
    .eq("org_id", ctx.orgId)
    .single();

  if (fetchError) {
    console.error("Error fetching retro:", fetchError);
    return err("Retro not found");
  }

  // Verify team access for non-owners
  if (!canAccessTeam(ctx, retro.team_id)) {
    return err("You don't have access to modify this retro");
  }

  const fromItems = [...((retro as Record<string, string[]>)[fromColumn] || [])];
  const toItems = [...((retro as Record<string, string[]>)[toColumn] || [])];

  if (fromIndex < 0 || fromIndex >= fromItems.length) {
    return err("Invalid item index");
  }

  // Move the item
  const [movedItem] = fromItems.splice(fromIndex, 1);
  toItems.push(movedItem);

  // Store original items for audit
  const originalFromItems = (retro as Record<string, string[]>)[fromColumn] || [];
  const originalToItems = (retro as Record<string, string[]>)[toColumn] || [];

  const { error: updateError } = await supabase
    .from("sprint_retros")
    .update({
      [fromColumn]: fromItems,
      [toColumn]: toItems,
    })
    .eq("id", retroId);

  if (updateError) {
    console.error("Error moving retro item:", updateError);
    return err(updateError.message);
  }

  await logUpdate(
    "sprint_retros",
    retroId,
    { [fromColumn]: originalFromItems, [toColumn]: originalToItems },
    { [fromColumn]: fromItems, [toColumn]: toItems },
    toAuditContext(ctx),
    supabase
  );

  return ok(undefined);
}

/**
 * Update retro scores.
 */
export async function updateRetroScoresCore(
  retroId: string,
  scores: { lead_accuracy_score?: number | null; team_health_score?: number | null },
  ctx: CoreContext,
  supabase: SupabaseClient
): Promise<CoreResult<void>> {
  // Fetch existing record for audit diff and team check
  const { data: existing } = await supabase
    .from("sprint_retros")
    .select("lead_accuracy_score, team_health_score, team_id")
    .eq("id", retroId)
    .eq("org_id", ctx.orgId)
    .single();

  if (!existing) {
    return err("Retro not found");
  }

  // Verify team access for non-owners
  if (!canAccessTeam(ctx, existing.team_id)) {
    return err("You don't have access to update this retro");
  }

  const { error: updateError } = await supabase
    .from("sprint_retros")
    .update(scores)
    .eq("id", retroId)
    .eq("org_id", ctx.orgId);

  if (updateError) {
    console.error("Error updating retro scores:", updateError);
    return err(updateError.message);
  }

  if (existing) {
    await logUpdate("sprint_retros", retroId, existing, scores, toAuditContext(ctx), supabase);
  }

  return ok(undefined);
}
