/**
 * Core Blocker Business Logic
 *
 * Contains the core business logic for blocker operations.
 * Used by both server actions and MCP tools.
 */

import { SupabaseClient } from "@supabase/supabase-js";
import type { CoreContext, CoreResult } from "./types";
import { ok, err } from "./types";
import { isOwner, canAccessTeam } from "./helpers/team-filtering";
import { logCreate, logUpdate, logDelete, toAuditContext } from "./audit";

const blockerResolveDenied = [
  "Why did the reporter try to resolve the blocker? Because they forgot who actually does the work.",
  "Knock knock. Who's there? Not the resolver. Only the assignee can close this one.",
  "You reported it, they fix it. That's the deal. Like ordering food -- you don't cook it yourself.",
  "Nice try, but resolving someone else's blocker is like signing someone else's paycheck.",
  "The assignee is the hero of this story. You're the narrator. Narrators don't fight the dragon.",
  "You filed the complaint. Now let the assigned person file the solution.",
  "Resolving blockers you don't own is like grading your own homework. Doesn't count.",
  "Only the assignee can mark this resolved. You did your part by reporting it.",
  "This blocker has a designated fixer, and it's not you. Patience, young grasshopper.",
  "You raised the flag, now let the right person lower it. That's teamwork.",
];
import type { Blocker, BlockerWithRelations } from "@/lib/types/blockers";

/**
 * Input for creating a blocker
 */
export interface CreateBlockerInput {
  title: string;
  description?: string | null;
  priority?: string | null;
  owner_id?: string | null;
  blocked_team_id?: string | null;
  blocking_team_id?: string | null;
  blocking_person_id?: string | null;
  target_resolution_date?: string | null;
}

/**
 * Input for updating a blocker
 */
export interface UpdateBlockerInput {
  title?: string | null;
  description?: string | null;
  status?: string | null;
  priority?: string | null;
  owner_id?: string | null;
  blocked_team_id?: string | null;
  blocking_team_id?: string | null;
  blocking_person_id?: string | null;
  target_resolution_date?: string | null;
  resolution_notes?: string | null;
}

/**
 * Check if a user can access a specific blocker.
 * A blocker is accessible if:
 * - User is org owner
 * - Blocker involves user's team (either blocked or blocking)
 * - User reported or owns the blocker
 */
function canAccessBlocker(
  blocker: {
    blocked_team_id?: string | null;
    blocking_team_id?: string | null;
    reporter_id?: string | null;
    owner_id?: string | null;
  },
  ctx: CoreContext,
): boolean {
  if (isOwner(ctx)) return true;

  // Blocker involves user's team (either blocked or blocking)
  if (blocker.blocked_team_id && ctx.teamIds.includes(blocker.blocked_team_id))
    return true;
  if (
    blocker.blocking_team_id &&
    ctx.teamIds.includes(blocker.blocking_team_id)
  )
    return true;
  // User reported or owns the blocker
  if (blocker.reporter_id === ctx.personId || blocker.owner_id === ctx.personId)
    return true;

  return false;
}

/**
 * Filter blockers by team access for non-owners.
 * A blocker is visible if:
 * - It involves user's team (either blocked or blocking)
 * - User reported or owns the blocker
 */
function filterBlockersByTeamAccess<
  T extends {
    blocked_team_id?: string | null;
    blocking_team_id?: string | null;
    reporter_id?: string | null;
    owner_id?: string | null;
  },
>(blockers: T[], ctx: CoreContext): T[] {
  if (isOwner(ctx)) return blockers;
  return blockers.filter((blocker) => canAccessBlocker(blocker, ctx));
}

/**
 * Get all blockers for the organization.
 * All org members can view all blockers for transparency.
 */
export async function getBlockersCore(
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<BlockerWithRelations[]>> {
  const { data, error: queryError } = await supabase
    .from("blockers")
    .select(
      `
      *,
      reporter:people!blockers_reporter_id_fkey(id, name),
      owner:people!blockers_owner_id_fkey(id, name),
      blocked_team:teams!blockers_blocked_team_id_fkey(id, name),
      blocking_team:teams!blockers_blocking_team_id_fkey(id, name),
      blocking_person:people!blockers_blocking_person_id_fkey(id, name),
      task:tasks(id, title, archived_at)
    `,
    )
    .eq("org_id", ctx.orgId)
    .is("archived_at", null)
    .order("created_at", { ascending: false });

  if (queryError) {
    console.error("Error fetching blockers:", queryError);
    return err("Failed to fetch blockers");
  }

  const result: BlockerWithRelations[] = (data || [])
    // Hide blockers whose linked task has been archived
    .filter((blocker) => {
      const task = blocker.task as { archived_at?: string | null } | null;
      return !task || !task.archived_at;
    })
    .map((blocker) => ({
      ...blocker,
      reporter: blocker.reporter || null,
      owner: blocker.owner || null,
      blocked_team: blocker.blocked_team || null,
      blocking_team: blocker.blocking_team || null,
      blocking_person: blocker.blocking_person || null,
      task: blocker.task || null,
    }));

  return ok(result);
}

/**
 * Get a single blocker by ID.
 * Any org member can view blockers for transparency.
 */
export async function getBlockerByIdCore(
  blockerId: string,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<BlockerWithRelations>> {
  const { data, error: queryError } = await supabase
    .from("blockers")
    .select(
      `
      *,
      reporter:people!blockers_reporter_id_fkey(id, name),
      owner:people!blockers_owner_id_fkey(id, name),
      blocked_team:teams!blockers_blocked_team_id_fkey(id, name),
      blocking_team:teams!blockers_blocking_team_id_fkey(id, name),
      blocking_person:people!blockers_blocking_person_id_fkey(id, name)
    `,
    )
    .eq("id", blockerId)
    .eq("org_id", ctx.orgId)
    .is("archived_at", null)
    .single();

  if (queryError) {
    console.error("Error fetching blocker:", queryError);
    return err("Blocker not found");
  }

  // Get linked task if any (direct relationship through task_id)
  let linkedTask = null;
  if (data.task_id) {
    const { data: taskData } = await supabase
      .from("tasks")
      .select("id, title, status")
      .eq("id", data.task_id)
      .single();
    linkedTask = taskData;
  }

  return ok({
    ...data,
    reporter: data.reporter || null,
    owner: data.owner || null,
    blocked_team: data.blocked_team || null,
    blocking_team: data.blocking_team || null,
    blocking_person: data.blocking_person || null,
    linked_tasks: linkedTask ? [linkedTask] : [],
  });
}

/**
 * Create a new blocker.
 */
export async function createBlockerCore(
  input: CreateBlockerInput,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<Blocker>> {
  const { data, error: insertError } = await supabase
    .from("blockers")
    .insert({
      org_id: ctx.orgId,
      reporter_id: ctx.personId,
      title: input.title,
      description: input.description || null,
      priority: input.priority || "medium",
      status: "open",
      owner_id: input.owner_id || null,
      blocked_team_id: input.blocked_team_id || null,
      blocking_team_id: input.blocking_team_id || null,
      blocking_person_id: input.blocking_person_id || null,
      target_resolution_date: input.target_resolution_date || null,
    })
    .select()
    .single();

  if (insertError) {
    console.error("Error creating blocker:", insertError);
    return err(insertError.message);
  }

  await logCreate("blockers", data, toAuditContext(ctx), supabase);

  return ok(data);
}

/**
 * Update an existing blocker.
 * Any org member can update blockers to encourage collaboration on resolving issues.
 */
export async function updateBlockerCore(
  blockerId: string,
  input: UpdateBlockerInput,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<Blocker>> {
  // Fetch existing record for audit diff
  const { data: existing } = await supabase
    .from("blockers")
    .select("*")
    .eq("id", blockerId)
    .eq("org_id", ctx.orgId)
    .is("archived_at", null)
    .single();

  if (!existing) {
    return err("Blocker not found");
  }

  // Build update object, handling resolved_at
  const updateData: Record<string, unknown> = { ...input };

  if (input.status === "resolved") {
    updateData.resolved_at = new Date().toISOString();
  } else if (input.status && input.status !== "resolved") {
    updateData.resolved_at = null;
  }

  const { data, error: updateError } = await supabase
    .from("blockers")
    .update(updateData)
    .eq("id", blockerId)
    .eq("org_id", ctx.orgId)
    .select()
    .single();

  if (updateError) {
    console.error("Error updating blocker:", updateError);
    return err(updateError.message);
  }

  if (existing) {
    await logUpdate(
      "blockers",
      blockerId,
      existing,
      data,
      toAuditContext(ctx),
      supabase,
    );
  }

  return ok(data);
}

/**
 * Resolve a blocker.
 * Only the assignee (owner_id) or directors can resolve.
 */
export async function resolveBlockerCore(
  blockerId: string,
  resolutionNotes: string | null,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<Blocker>> {
  // Fetch existing record for audit diff
  const { data: existing } = await supabase
    .from("blockers")
    .select("*")
    .eq("id", blockerId)
    .eq("org_id", ctx.orgId)
    .is("archived_at", null)
    .single();

  if (!existing) {
    return err("Blocker not found");
  }

  // Only the assignee (owner_id) or directors can resolve
  if (!isOwner(ctx) && existing.owner_id !== ctx.personId) {
    return err(
      blockerResolveDenied[
        Math.floor(Math.random() * blockerResolveDenied.length)
      ],
    );
  }

  const { data, error: updateError } = await supabase
    .from("blockers")
    .update({
      status: "resolved",
      resolved_at: new Date().toISOString(),
      resolution_notes: resolutionNotes,
    })
    .eq("id", blockerId)
    .eq("org_id", ctx.orgId)
    .select()
    .single();

  if (updateError) {
    console.error("Error resolving blocker:", updateError);
    return err(updateError.message);
  }

  if (existing) {
    await logUpdate(
      "blockers",
      blockerId,
      existing,
      data,
      toAuditContext(ctx),
      supabase,
    );
  }

  return ok(data);
}

/**
 * Delete a blocker.
 * Non-owners can only delete blockers involving their teams or that they reported/own.
 */
export async function deleteBlockerCore(
  blockerId: string,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<void>> {
  // Fetch existing record for audit log and access check
  const { data: existing } = await supabase
    .from("blockers")
    .select("*")
    .eq("id", blockerId)
    .eq("org_id", ctx.orgId)
    .is("archived_at", null)
    .single();

  if (!existing) {
    return err("Blocker not found");
  }

  // Verify access for non-owners
  if (!canAccessBlocker(existing, ctx)) {
    return err("You don't have access to delete this blocker");
  }

  const { error: archiveError } = await supabase
    .from("blockers")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", blockerId)
    .eq("org_id", ctx.orgId);

  if (archiveError) {
    console.error("Error archiving blocker:", archiveError);
    return err(archiveError.message);
  }

  if (existing) {
    await logDelete("blockers", existing, toAuditContext(ctx), supabase);
  }

  return ok(undefined);
}

/**
 * Link a task to a blocker.
 * Any org member can link tasks to blockers.
 */
export async function linkTaskToBlockerCore(
  blockerId: string,
  taskId: string,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<Blocker>> {
  // Verify blocker exists and belongs to org
  const { data: blocker } = await supabase
    .from("blockers")
    .select("*")
    .eq("id", blockerId)
    .eq("org_id", ctx.orgId)
    .is("archived_at", null)
    .single();

  if (!blocker) {
    return err("Blocker not found");
  }

  // Check if blocker already has a task linked
  const blockerData = blocker;

  if (blockerData?.task_id === taskId) {
    return err("Task is already linked to this blocker");
  }

  // Update the blocker to link to this task
  const { data, error: updateError } = await supabase
    .from("blockers")
    .update({ task_id: taskId })
    .eq("id", blockerId)
    .select()
    .single();

  if (updateError) {
    console.error("Error linking task to blocker:", updateError);
    return err(updateError.message);
  }

  await logUpdate(
    "blockers",
    blockerId,
    { task_id: blockerData?.task_id || null },
    { task_id: taskId },
    toAuditContext(ctx),
    supabase,
  );

  return ok(data);
}

/**
 * Unlink a task from a blocker.
 * Any org member can unlink tasks from blockers.
 */
export async function unlinkTaskFromBlockerCore(
  blockerId: string,
  taskId: string,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<void>> {
  // Verify blocker exists, belongs to org, and has this task linked
  const { data: blocker } = await supabase
    .from("blockers")
    .select("id, task_id")
    .eq("id", blockerId)
    .eq("org_id", ctx.orgId)
    .is("archived_at", null)
    .single();

  if (!blocker) {
    return err("Blocker not found");
  }

  if (blocker.task_id !== taskId) {
    return err("Task is not linked to this blocker");
  }

  // Set task_id to null to unlink
  const { error: updateError } = await supabase
    .from("blockers")
    .update({ task_id: null })
    .eq("id", blockerId);

  if (updateError) {
    console.error("Error unlinking task from blocker:", updateError);
    return err(updateError.message);
  }

  await logUpdate(
    "blockers",
    blockerId,
    { task_id: taskId },
    { task_id: null },
    toAuditContext(ctx),
    supabase,
  );

  return ok(undefined);
}

/**
 * Create a blocker from a task being moved to blocked status.
 * Links the blocker to the task and updates the task status.
 */
export async function createBlockerForTaskCore(
  taskId: string,
  previousStatus: string,
  blockerData: {
    title: string;
    description?: string;
    priority: string;
    blocking_team_id?: string | null;
  },
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<Blocker>> {
  // Get task to find the team
  const { data: task, error: taskError } = await supabase
    .from("tasks")
    .select("id, title, org_id, team_id")
    .eq("id", taskId)
    .single();

  if (taskError || !task) {
    return err("Task not found");
  }

  // Get the team_id directly from task
  const blockedTeamId = task.team_id || null;

  // Check if task already has an unresolved blocker
  const { count: existingCount } = await supabase
    .from("blockers")
    .select("id", { count: "exact", head: true })
    .eq("task_id", taskId)
    .in("status", ["open", "in_progress"])
    .is("archived_at", null);

  if ((existingCount ?? 0) > 0) {
    return err(
      "This task already has an unresolved blocker. Resolve it first before creating a new one.",
    );
  }

  // Create the blocker
  const { data: blocker, error: blockerError } = await supabase
    .from("blockers")
    .insert({
      org_id: ctx.orgId,
      reporter_id: ctx.personId,
      title: blockerData.title,
      description: blockerData.description || null,
      priority: blockerData.priority,
      status: "open",
      task_id: taskId,
      previous_task_status: previousStatus,
      blocked_team_id: blockedTeamId,
      blocking_team_id: blockerData.blocking_team_id || null,
    })
    .select()
    .single();

  if (blockerError) {
    console.error("Error creating blocker for task:", blockerError);
    return err(blockerError.message);
  }

  // Update the task status to blocked
  const { error: updateError } = await supabase
    .from("tasks")
    .update({ status: "blocked" })
    .eq("id", taskId);

  if (updateError) {
    console.error("Error updating task to blocked:", updateError);
    // Rollback blocker creation
    await supabase.from("blockers").delete().eq("id", blocker.id);
    return err("Failed to update task status");
  }

  await logCreate("blockers", blocker, toAuditContext(ctx), supabase);

  return ok(blocker);
}

/**
 * Resolve a blocker and optionally restore the task to its previous status.
 * Any org member can resolve blockers to encourage collaboration.
 */
export async function resolveBlockerAndRestoreTaskCore(
  blockerId: string,
  resolutionNotes: string | null,
  restoreTaskStatus: boolean,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<Blocker>> {
  // Get the blocker with task info (also serves as existing for audit)
  const { data: blocker, error: blockerError } = await supabase
    .from("blockers")
    .select("*")
    .eq("id", blockerId)
    .eq("org_id", ctx.orgId)
    .is("archived_at", null)
    .single();

  if (blockerError || !blocker) {
    return err("Blocker not found");
  }

  // Update blocker to resolved
  const { data: updatedBlocker, error: updateError } = await supabase
    .from("blockers")
    .update({
      status: "resolved",
      resolved_at: new Date().toISOString(),
      resolution_notes: resolutionNotes,
    })
    .eq("id", blockerId)
    .select()
    .single();

  if (updateError) {
    console.error("Error resolving blocker:", updateError);
    return err("Failed to resolve blocker");
  }

  await logUpdate(
    "blockers",
    blockerId,
    blocker,
    updatedBlocker,
    toAuditContext(ctx),
    supabase,
  );

  // Restore task status if requested and task exists
  if (restoreTaskStatus && blocker.task_id && blocker.previous_task_status) {
    const { error: taskError } = await supabase
      .from("tasks")
      .update({ status: blocker.previous_task_status })
      .eq("id", blocker.task_id);

    if (taskError) {
      console.error("Error restoring task status:", taskError);
      // Don't fail the whole operation, blocker is already resolved
    }
  }

  return ok(updatedBlocker);
}
