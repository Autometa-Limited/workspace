"use server";

import { createClient, createAdminClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import {
  UpdateBlockerStatusSchema,
  CreateBlockerSchema,
  UpdateBlockerSchema,
} from "@/lib/validations/blockers";
import {
  type ActionResult,
  success,
  error,
  getPostgresErrorMessage,
} from "@/lib/types/actions";
import { Blocker, BlockerWithRelations } from "@/lib/types/blockers";
import { getServerContext } from "@/lib/core/context";
import {
  notifyChannel,
  getMentionTags,
  getTeamMentionTags,
} from "@/lib/notifications";
import { createNotification } from "./notifications";
import {
  getBlockersCore,
  getBlockerByIdCore,
  createBlockerCore,
  updateBlockerCore,
  resolveBlockerCore,
  deleteBlockerCore,
  createBlockerForTaskCore,
  resolveBlockerAndRestoreTaskCore,
} from "@/lib/core/blockers";

/**
 * Build verbose context details for a blocker notification.
 * Only includes fields that have values — nothing hardcoded.
 */
async function getBlockerContext(
  blocker: Blocker,
  supabase: Awaited<ReturnType<typeof createAdminClient>>,
): Promise<string> {
  const fields: { table: string; id: string | null; label: string }[] = [
    { table: "people", id: blocker.reporter_id, label: "Reporter" },
    { table: "people", id: blocker.owner_id, label: "Owner" },
    { table: "teams", id: blocker.blocked_team_id, label: "Blocked Team" },
    { table: "teams", id: blocker.blocking_team_id, label: "Blocking Team" },
    {
      table: "people",
      id: blocker.blocking_person_id,
      label: "Blocking Person",
    },
  ];

  const parts: string[] = [];
  for (const { table, id, label } of fields) {
    if (!id) continue;
    const { data } = await supabase
      .from(table)
      .select("name")
      .eq("id", id)
      .single();
    if (data?.name) parts.push(`${label}: ${data.name}`);
  }

  return parts.join(" | ");
}

/**
 * Get all blockers for the current organization
 * Non-owners only see blockers involving their teams
 */
export async function getBlockers(): Promise<BlockerWithRelations[]> {
  const ctx = await getServerContext();
  if (!ctx) return [];

  const supabase = await createAdminClient();
  const result = await getBlockersCore(ctx, supabase);

  return result.ok ? result.data : [];
}

/**
 * Get a single blocker by ID
 */
export async function getBlocker(
  id: string,
): Promise<BlockerWithRelations | null> {
  const ctx = await getServerContext();
  if (!ctx) return null;

  const supabase = await createAdminClient();
  const result = await getBlockerByIdCore(id, ctx, supabase);

  return result.ok ? result.data : null;
}

/**
 * Create a new blocker
 */
export async function createBlocker(
  input: unknown,
): Promise<ActionResult<Blocker>> {
  const parsed = CreateBlockerSchema.safeParse(input);
  if (!parsed.success) {
    return error(parsed.error.issues[0].message);
  }

  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();
  const result = await createBlockerCore(parsed.data, ctx, supabase);

  if (!result.ok) {
    return error(result.error);
  }

  // Fire-and-forget channel notification - tag owner if assigned
  const { data: creator } = await supabase
    .from("people")
    .select("name")
    .eq("id", ctx.personId)
    .single();
  const creatorName = creator?.name || "Someone";
  const ownerTag = result.data.owner_id
    ? await getMentionTags(supabase, [result.data.owner_id])
    : "";
  const context = await getBlockerContext(result.data, supabase);
  const channelMsg =
    `${ownerTag} New Blocker by ${creatorName} - Priority: ${result.data.priority}${context ? `\n${context}` : ""}`.trim();
  notifyChannel(supabase, ctx.orgId, channelMsg);

  // In-app notification to owner if assigned
  if (result.data.owner_id && result.data.owner_id !== ctx.personId) {
    createNotification(
      result.data.owner_id,
      ctx.orgId,
      "blocker_created",
      `New blocker: ${result.data.title}`,
      `Priority: ${result.data.priority}${context ? ` | ${context}` : ""}`,
      `/blockers/${result.data.id}`,
    );
  }

  revalidatePath("/blockers");
  return success(result.data);
}

/**
 * Update an existing blocker
 */
export async function updateBlocker(
  id: string,
  input: unknown,
): Promise<ActionResult<Blocker>> {
  const parsed = UpdateBlockerSchema.safeParse(input);
  if (!parsed.success) {
    return error(parsed.error.issues[0].message);
  }

  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();

  // Get old data to detect changes
  const { data: oldBlocker } = await supabase
    .from("blockers")
    .select("owner_id, reporter_id, title, status")
    .eq("id", id)
    .single();

  const result = await updateBlockerCore(id, parsed.data, ctx, supabase);

  if (!result.ok) {
    return error(result.error);
  }

  // Notify new owner when assigned
  if (
    result.data.owner_id &&
    result.data.owner_id !== oldBlocker?.owner_id &&
    result.data.owner_id !== ctx.personId
  ) {
    const ownerTag = await getMentionTags(supabase, [result.data.owner_id]);
    const assignContext = await getBlockerContext(result.data, supabase);
    notifyChannel(
      supabase,
      ctx.orgId,
      `${ownerTag} Blocker assigned to you - Priority: ${result.data.priority}${assignContext ? `\n${assignContext}` : ""}`.trim(),
    );

    createNotification(
      result.data.owner_id,
      ctx.orgId,
      "blocker_assigned",
      `Blocker assigned to you`,
      `Priority: ${result.data.priority}${assignContext ? ` | ${assignContext}` : ""}`,
      `/blockers/${result.data.id}`,
    );
  }

  // Notify on status change (e.g. resolved via dropdown)
  if (
    oldBlocker?.status !== result.data.status &&
    result.data.status === "resolved"
  ) {
    const tagIds = [result.data.reporter_id, result.data.owner_id].filter(
      (id): id is string => !!id && id !== ctx.personId,
    );
    const tags = await getMentionTags(supabase, tagIds);

    const { data: changer } = await supabase
      .from("people")
      .select("name")
      .eq("id", ctx.personId)
      .single();

    const resolveContext = await getBlockerContext(result.data, supabase);
    notifyChannel(
      supabase,
      ctx.orgId,
      `${tags} Blocker Resolved by ${changer?.name || "Someone"}${resolveContext ? `\n${resolveContext}` : ""}`.trim(),
    );

    // In-app to reporter
    if (result.data.reporter_id && result.data.reporter_id !== ctx.personId) {
      createNotification(
        result.data.reporter_id,
        ctx.orgId,
        "blocker_resolved",
        `Blocker resolved: ${result.data.title}`,
        `Resolved by ${changer?.name || "Someone"}${resolveContext ? ` | ${resolveContext}` : ""}`,
        `/blockers/${result.data.id}`,
      );
    }

    // In-app to owner (if different from reporter and resolver)
    if (
      result.data.owner_id &&
      result.data.owner_id !== ctx.personId &&
      result.data.owner_id !== result.data.reporter_id
    ) {
      createNotification(
        result.data.owner_id,
        ctx.orgId,
        "blocker_resolved",
        `Blocker resolved: ${result.data.title}`,
        `Resolved by ${changer?.name || "Someone"}`,
        `/blockers/${result.data.id}`,
      );
    }
  }

  revalidatePath("/blockers");
  return success(result.data);
}

/**
 * Update blocker status only (for quick status changes from list)
 */
export async function updateBlockerStatus(
  id: string,
  input: unknown,
): Promise<ActionResult<Blocker>> {
  const parsed = UpdateBlockerStatusSchema.safeParse(input);
  if (!parsed.success) {
    return error(parsed.error.issues[0].message);
  }

  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();

  // Build update data
  const updateData: Record<string, unknown> = {
    status: parsed.data.status,
  };

  if (parsed.data.resolution_notes) {
    updateData.resolution_notes = parsed.data.resolution_notes;
  }

  if (parsed.data.status === "resolved") {
    updateData.resolved_at = new Date().toISOString();
  } else if (
    parsed.data.status === "open" ||
    parsed.data.status === "in_progress"
  ) {
    updateData.resolved_at = null;
  }

  const result = await updateBlockerCore(id, updateData, ctx, supabase);

  if (!result.ok) {
    return error(result.error);
  }

  revalidatePath("/blockers");
  return success(result.data);
}

/**
 * Delete a blocker
 */
export async function deleteBlocker(id: string): Promise<ActionResult<void>> {
  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();
  const result = await deleteBlockerCore(id, ctx, supabase);

  if (!result.ok) {
    return error(result.error);
  }

  revalidatePath("/blockers");
  return success(undefined);
}

/**
 * Archive a blocker (soft delete — hidden from UI and cron but preserved in DB)
 */
export async function archiveBlocker(id: string): Promise<ActionResult<void>> {
  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();

  const { error: archiveError } = await supabase
    .from("blockers")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", id)
    .eq("org_id", ctx.orgId);

  if (archiveError) {
    return error(archiveError.message);
  }

  revalidatePath("/blockers");
  return success(undefined);
}

/**
 * Create a blocker from a task being moved to blocked status
 * This links the blocker to the task and updates the task status
 */
export async function createBlockerForTask(
  taskId: string,
  previousStatus: string,
  blockerData: {
    title: string;
    description?: string;
    priority: string;
    blocking_team_id?: string | null;
  },
): Promise<ActionResult<Blocker>> {
  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();
  const result = await createBlockerForTaskCore(
    taskId,
    previousStatus,
    blockerData,
    ctx,
    supabase,
  );

  if (!result.ok) {
    return error(result.error);
  }

  // Fire-and-forget channel notification - tag owner if assigned
  const { data: taskCreator } = await supabase
    .from("people")
    .select("name")
    .eq("id", ctx.personId)
    .single();
  const taskOwnerTag = result.data.owner_id
    ? await getMentionTags(supabase, [result.data.owner_id])
    : "";
  const taskBlockerContext = await getBlockerContext(result.data, supabase);
  notifyChannel(
    supabase,
    ctx.orgId,
    `${taskOwnerTag} New Blocker by ${taskCreator?.name || "Someone"} - Priority: ${result.data.priority}${taskBlockerContext ? `\n${taskBlockerContext}` : ""}`.trim(),
  );

  // In-app notification to owner if assigned
  if (result.data.owner_id && result.data.owner_id !== ctx.personId) {
    createNotification(
      result.data.owner_id,
      ctx.orgId,
      "blocker_created",
      `New blocker: ${result.data.title}`,
      `Priority: ${result.data.priority}${taskBlockerContext ? ` | ${taskBlockerContext}` : ""}`,
      `/blockers/${result.data.id}`,
    );
  }

  revalidatePath("/blockers");
  revalidatePath("/tasks");
  return success(result.data);
}

/**
 * Resolve a blocker and optionally restore the task to its previous status
 */
export async function resolveBlockerAndRestoreTask(
  blockerId: string,
  resolutionNotes?: string,
  restoreTaskStatus: boolean = true,
): Promise<ActionResult<Blocker>> {
  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();
  const result = await resolveBlockerAndRestoreTaskCore(
    blockerId,
    resolutionNotes || null,
    restoreTaskStatus,
    ctx,
    supabase,
  );

  if (!result.ok) {
    return error(result.error);
  }

  // Fire-and-forget channel notification - tag reporter
  const { data: resolver } = await supabase
    .from("people")
    .select("name")
    .eq("id", ctx.personId)
    .single();
  const reporterTag = result.data.reporter_id
    ? await getMentionTags(supabase, [result.data.reporter_id])
    : "";
  const restoreContext = await getBlockerContext(result.data, supabase);
  notifyChannel(
    supabase,
    ctx.orgId,
    `${reporterTag} Blocker Resolved by ${resolver?.name || "Someone"}${restoreContext ? `\n${restoreContext}` : ""}`.trim(),
  );

  // In-app notification to reporter that blocker is resolved
  if (result.data.reporter_id && result.data.reporter_id !== ctx.personId) {
    createNotification(
      result.data.reporter_id,
      ctx.orgId,
      "blocker_resolved",
      `Blocker resolved: ${result.data.title}`,
      `Resolved by ${resolver?.name || "Someone"}${restoreContext ? ` | ${restoreContext}` : ""}`,
      `/blockers/${result.data.id}`,
    );
  }

  revalidatePath("/blockers");
  revalidatePath("/tasks");
  return success(result.data);
}
