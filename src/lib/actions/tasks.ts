"use server";

import { createAdminClient } from "@/lib/supabase/server";
import { revalidatePath, updateTag } from "next/cache";
import { getEffectiveOrgId } from "./organizations";
import { getCurrentUser } from "@/lib/data/common";
import { isOrgOwner } from "@/lib/permissions";
import {
  UpdateTaskStatusSchema,
  CreateTaskSchema,
  UpdateTaskSchema,
  CreateTaskLinkSchema,
  CreateTaskReferenceSchema,
  type UpdateTaskStatusInput,
  type CreateTaskInput,
  type UpdateTaskInput,
} from "@/lib/validations/tasks";
import {
  type ActionResult,
  success,
  error,
  getPostgresErrorMessage,
} from "@/lib/types/actions";
import {
  Task,
  TaskWithRelations,
  TaskLink,
  TaskReference,
  type TaskAttachment,
  type TaskGrooming,
} from "@/lib/types/tasks";
import { uploadWorkspaceFile } from "./workspace";
import { recordSprintEntry, recordSprintLeave } from "./sprint-history";
import { userToCore } from "@/lib/core/context";
import { createNotification } from "./notifications";
import {
  getTasksCore,
  getTaskByIdCore,
  createTaskCore,
  updateTaskCore,
  updateTaskStatusCore,
  deleteTaskCore,
  searchTasksCore,
  bulkMoveTasksCore,
  moveTaskToStageCore,
  getTasksPaginatedCore,
} from "@/lib/core/tasks";

/**
 * Get all tasks for the current organization
 * For non-owners: only shows tasks in their teams (via sprint) or assigned to them
 */
export async function getTasks(): Promise<TaskWithRelations[]> {
  const user = await getCurrentUser();
  if (!user) return [];

  const supabase = await createAdminClient();
  const orgId = await getEffectiveOrgId();

  if (!orgId) return [];

  // Use core function
  const ctx = { ...userToCore(user), orgId };
  const result = await getTasksCore(ctx, supabase);

  return result.ok ? result.data : [];
}

/**
 * Paginated task fetch — returns first `limit` tasks plus total count.
 */
export async function getTasksPaginated(
  limit: number,
  orgIdOverride?: string,
): Promise<{ tasks: TaskWithRelations[]; total: number }> {
  const user = await getCurrentUser();
  if (!user) return { tasks: [], total: 0 };

  const supabase = await createAdminClient();
  // Prefer explicit orgId from URL slug over cookie — prevents cross-org leaks
  const orgId = orgIdOverride || (await getEffectiveOrgId());
  if (!orgId) return { tasks: [], total: 0 };

  const ctx = { ...userToCore(user), orgId };
  const result = await getTasksPaginatedCore(ctx, supabase, limit);

  return result.ok ? result.data : { tasks: [], total: 0 };
}

/**
 * Get a single task by ID
 */
export async function getTask(id: string): Promise<TaskWithRelations | null> {
  const supabase = await createAdminClient();
  const orgId = await getEffectiveOrgId();

  if (!orgId) return null;

  return getTaskById(id);
}

/**
 * Get a single task by ID with full relations
 */
export async function getTaskById(
  id: string,
): Promise<TaskWithRelations | null> {
  const supabase = await createAdminClient();

  const { data, error: queryError } = await supabase
    .from("tasks")
    .select(
      `
      *,
      assignee:people!tasks_assignee_id_fkey(id, name),
      team:teams!tasks_team_id_fkey(id, name),
      sprint:sprints!tasks_sprint_id_fkey(id, name),
      created_by_person:people!tasks_created_by_fkey(id, name)
    `,
    )
    .eq("id", id)
    .single();

  if (queryError) {
    console.error("Error fetching task:", queryError);
    return null;
  }

  // Fetch team KR if exists
  let teamKr = null;
  if (data.team_kr_id) {
    const { data: krData } = await supabase
      .from("team_key_results")
      .select(
        `
        id,
        title,
        okr_id,
        period:periods(id, name),
        okr:team_okrs(id, objective, team:teams(id, name))
      `,
      )
      .eq("id", data.team_kr_id)
      .single();

    if (krData) {
      const okr = Array.isArray(krData.okr) ? krData.okr[0] : krData.okr;
      const team = okr?.team
        ? Array.isArray(okr.team)
          ? okr.team[0]
          : okr.team
        : null;
      const period = Array.isArray(krData.period)
        ? krData.period[0]
        : krData.period;
      teamKr = {
        id: krData.id,
        title: krData.title,
        okr_id: krData.okr_id,
        okr: okr ? { id: okr.id, objective: okr.objective } : null,
        team: team,
        period: period || null,
      };
    }
  }

  // Fetch company KR if exists
  let companyKr = null;
  if (data.company_kr_id) {
    const { data: krData } = await supabase
      .from("company_key_results")
      .select(
        `
        id,
        title,
        okr_id,
        period:periods(id, name),
        okr:company_okrs(id, objective)
      `,
      )
      .eq("id", data.company_kr_id)
      .single();

    if (krData) {
      const okr = Array.isArray(krData.okr) ? krData.okr[0] : krData.okr;
      const period = Array.isArray(krData.period)
        ? krData.period[0]
        : krData.period;
      companyKr = {
        id: krData.id,
        title: krData.title,
        okr_id: krData.okr_id,
        okr: okr ? { id: okr.id, objective: okr.objective } : null,
        period: period || null,
      };
    }
  }

  // Fetch subtasks
  const { data: subtasksData } = await supabase
    .from("tasks")
    .select(
      `
      *,
      assignee:people!tasks_assignee_id_fkey(id, name)
    `,
    )
    .eq("parent_task_id", id)
    .order("created_at", { ascending: true });

  // Fetch task links (both as source and target)
  const { data: linksAsSource } = await supabase
    .from("task_links")
    .select(
      `
      id,
      source_task_id,
      target_task_id,
      link_type,
      created_by,
      created_at,
      target_task:tasks!task_links_target_task_id_fkey(id, title, status)
    `,
    )
    .eq("source_task_id", id);

  const { data: linksAsTarget } = await supabase
    .from("task_links")
    .select(
      `
      id,
      source_task_id,
      target_task_id,
      link_type,
      created_by,
      created_at,
      source_task:tasks!task_links_source_task_id_fkey(id, title, status)
    `,
    )
    .eq("target_task_id", id);

  // Combine and format task links
  const taskLinks = [
    ...(linksAsSource || []).map((link) => ({
      id: link.id,
      source_task_id: link.source_task_id,
      target_task_id: link.target_task_id,
      link_type: link.link_type,
      created_by: link.created_by,
      created_at: link.created_at,
      linked_task: link.target_task,
    })),
    ...(linksAsTarget || []).map((link) => ({
      id: link.id,
      source_task_id: link.source_task_id,
      target_task_id: link.target_task_id,
      link_type: link.link_type,
      created_by: link.created_by,
      created_at: link.created_at,
      linked_task: link.source_task,
    })),
  ];

  // Fetch task references
  const { data: taskReferences } = await supabase
    .from("task_references")
    .select("*")
    .eq("task_id", id)
    .order("created_at", { ascending: false });

  // Fetch activity log
  const { data: activityLog } = await supabase
    .from("activity_log")
    .select(
      `
      *,
      actor:people!activity_log_actor_id_fkey(id, name)
    `,
    )
    .eq("entity_type", "task")
    .eq("entity_id", id)
    .order("created_at", { ascending: false })
    .limit(50);

  return {
    ...data,
    assignee: data.assignee || null,
    team: data.team || null,
    sprint: data.sprint || null,
    team_kr: teamKr,
    company_kr: companyKr,
    created_by_person: data.created_by_person || null,
    subtasks: (subtasksData || []).map((subtask) => ({
      ...subtask,
      assignee: subtask.assignee || null,
    })),
    task_links: taskLinks,
    task_references: taskReferences || [],
    activity_log: (activityLog || []).map((entry) => ({
      ...entry,
      actor: entry.actor || null,
    })),
  };
}

/**
 * Create a new task
 */
export async function createTask(input: unknown): Promise<ActionResult<Task>> {
  const parsed = CreateTaskSchema.safeParse(input);
  if (!parsed.success) {
    return error(parsed.error.issues[0].message);
  }

  const user = await getCurrentUser();
  if (!user) {
    return error("Not authenticated");
  }

  const orgId = await getEffectiveOrgId();
  if (!orgId) {
    return error("No organization context");
  }

  const supabase = await createAdminClient();
  const ctx = { ...userToCore(user), orgId };

  // Use core function
  const result = await createTaskCore(parsed.data, ctx, supabase);

  if (!result.ok) {
    return error(result.error);
  }

  // Server action specific: sprint history
  if (result.data.sprint_id) {
    await recordSprintEntry(
      result.data.id,
      result.data.sprint_id,
      result.data.status,
    );
  }

  // Notify assignee if assigned to someone other than the creator
  if (result.data.assignee_id && result.data.assignee_id !== ctx.personId) {
    // Build notification body with due date and sprint
    const bodyParts: string[] = [];
    if (result.data.due_date) bodyParts.push(`Due: ${result.data.due_date}`);
    if (result.data.sprint_id) {
      const { data: sprint } = await supabase
        .from("sprints")
        .select("name")
        .eq("id", result.data.sprint_id)
        .single();
      if (sprint?.name) bodyParts.push(`Sprint: ${sprint.name}`);
    }

    createNotification(
      result.data.assignee_id,
      orgId,
      "task_assigned",
      `You've been assigned: ${result.data.title}`,
      bodyParts.length > 0 ? bodyParts.join(" | ") : undefined,
      `/tasks/${result.data.id}`,
    );
  }

  revalidatePath("/tasks");
  updateTag("sprints");
  return success(result.data);
}

/**
 * Update an existing task
 */
export async function updateTask(
  id: string,
  input: unknown,
): Promise<ActionResult<Task>> {
  const parsed = UpdateTaskSchema.safeParse(input);
  if (!parsed.success) {
    return error(parsed.error.issues[0].message);
  }

  const user = await getCurrentUser();
  if (!user) {
    return error("Not authenticated");
  }

  const orgId = await getEffectiveOrgId();
  if (!orgId) {
    return error("No organization context");
  }

  const supabase = await createAdminClient();
  const ctx = { ...userToCore(user), orgId };

  // Fetch old value for audit and sprint history
  const { data: oldData } = await supabase
    .from("tasks")
    .select("*")
    .eq("id", id)
    .single();

  // Use core function
  const result = await updateTaskCore(id, parsed.data, ctx, supabase);

  if (!result.ok) {
    return error(result.error);
  }

  // Server action specific: sprint history if sprint changed
  if (oldData && oldData.sprint_id !== result.data.sprint_id) {
    if (oldData.sprint_id) {
      await recordSprintLeave(
        result.data.id,
        oldData.sprint_id,
        result.data.status,
        "moved",
        result.data.sprint_id || undefined,
      );
    }
    if (result.data.sprint_id) {
      await recordSprintEntry(
        result.data.id,
        result.data.sprint_id,
        result.data.status,
      );
    }
  }

  // Notify new assignee if assignee changed
  if (
    oldData &&
    result.data.assignee_id &&
    result.data.assignee_id !== oldData.assignee_id &&
    result.data.assignee_id !== ctx.personId
  ) {
    const bodyParts: string[] = [];
    if (result.data.due_date) bodyParts.push(`Due: ${result.data.due_date}`);
    if (result.data.sprint_id) {
      const { data: sprint } = await supabase
        .from("sprints")
        .select("name")
        .eq("id", result.data.sprint_id)
        .single();
      if (sprint?.name) bodyParts.push(`Sprint: ${sprint.name}`);
    }

    createNotification(
      result.data.assignee_id,
      orgId,
      "task_assigned",
      `You've been assigned: ${result.data.title}`,
      bodyParts.length > 0 ? bodyParts.join(" | ") : undefined,
      `/tasks/${result.data.id}`,
    );
  }

  revalidatePath("/tasks");
  updateTag("sprints");
  return success(result.data);
}

/**
 * Update task status only (for quick status changes from kanban/list)
 */
export async function updateTaskStatus(
  id: string,
  input: unknown,
): Promise<ActionResult<Task>> {
  const parsed = UpdateTaskStatusSchema.safeParse(input);
  if (!parsed.success) {
    return error(parsed.error.issues[0].message);
  }

  const user = await getCurrentUser();
  if (!user) {
    return error("Not authenticated");
  }

  const orgId = await getEffectiveOrgId();
  if (!orgId) {
    return error("No organization context");
  }

  const supabase = await createAdminClient();
  const ctx = { ...userToCore(user), orgId };

  // Use core function
  const result = await updateTaskStatusCore(
    id,
    parsed.data.status,
    ctx,
    supabase,
  );

  if (!result.ok) {
    return error(result.error);
  }

  revalidatePath("/tasks");
  updateTag("sprints");
  return success(result.data);
}

/**
 * Set (or clear) a task's rich document body (markdown). Isolated from
 * updateTask so the core/Zod task path stays untouched — document_md is
 * display content only (rendered with react-markdown on the detail page).
 * Pass null/empty to remove the document.
 */
export async function setTaskDocument(
  taskId: string,
  markdown: string | null,
): Promise<ActionResult<null>> {
  const user = await getCurrentUser();
  if (!user) return error("Not authenticated");

  const orgId = await getEffectiveOrgId();
  if (!orgId) return error("No organization context");

  const supabase = await createAdminClient();
  const value = markdown && markdown.trim() ? markdown : null;
  const { error: dbError } = await supabase
    .from("tasks")
    .update({ document_md: value })
    .eq("id", taskId)
    .eq("org_id", orgId);

  if (dbError) {
    console.error("Error setting task document:", dbError);
    return error("Failed to save document");
  }

  revalidatePath("/tasks");
  return success(null);
}

/**
 * Set (or clear) a task's AI grooming verdict snapshot. Isolated from updateTask
 * like setTaskDocument — grooming is display metadata written by the agent after
 * running the readiness checklist. Pass null to clear. checked_at/checked_by are
 * stamped here so the caller only supplies verdict/decision/summary.
 */
export async function setTaskGrooming(
  taskId: string,
  grooming: Omit<TaskGrooming, "checked_at" | "checked_by"> | null,
): Promise<ActionResult<TaskGrooming | null>> {
  const user = await getCurrentUser();
  if (!user) return error("Not authenticated");

  const orgId = await getEffectiveOrgId();
  if (!orgId) return error("No organization context");

  const value: TaskGrooming | null = grooming
    ? {
        ...grooming,
        checked_at: new Date().toISOString(),
        checked_by: user.id ?? null,
      }
    : null;

  const supabase = await createAdminClient();
  const { error: dbError } = await supabase
    .from("tasks")
    .update({ grooming: value })
    .eq("id", taskId)
    .eq("org_id", orgId);

  if (dbError) {
    console.error("Error setting task grooming:", dbError);
    return error("Failed to save grooming");
  }

  revalidatePath("/tasks");
  return success(value);
}

/**
 * Upload a file (PDF / evidence) to the workspace-files bucket and attach it to
 * a task. Reuses uploadWorkspaceFile for the storage write, then appends a
 * { url, name, mime, size } entry to tasks.attachments (JSONB array). The
 * client passes a FormData with `file` (and optionally `pageId`=taskId).
 */
export async function attachFileToTask(
  taskId: string,
  formData: FormData,
): Promise<ActionResult<TaskAttachment>> {
  const orgId = await getEffectiveOrgId();
  if (!orgId) return error("No organization context");

  const file = formData.get("file") as File | null;
  if (!file) return error("No file provided");

  const uploaded = await uploadWorkspaceFile(formData);
  if (!uploaded) return error("Upload failed");

  const attachment: TaskAttachment = {
    url: uploaded.url,
    name: file.name,
    mime: uploaded.mimeType,
    size: uploaded.size,
  };

  const supabase = await createAdminClient();
  const { data: row } = await supabase
    .from("tasks")
    .select("attachments")
    .eq("id", taskId)
    .eq("org_id", orgId)
    .single();

  const current = Array.isArray(row?.attachments)
    ? (row.attachments as unknown as TaskAttachment[])
    : [];

  const { error: dbError } = await supabase
    .from("tasks")
    .update({ attachments: [...current, attachment] })
    .eq("id", taskId)
    .eq("org_id", orgId);

  if (dbError) {
    console.error("Error attaching file to task:", dbError);
    return error("Failed to attach file");
  }

  revalidatePath("/tasks");
  return success(attachment);
}

/** Remove an attachment from a task by its URL. */
export async function removeTaskAttachment(
  taskId: string,
  url: string,
): Promise<ActionResult<null>> {
  const orgId = await getEffectiveOrgId();
  if (!orgId) return error("No organization context");

  const supabase = await createAdminClient();
  const { data: row } = await supabase
    .from("tasks")
    .select("attachments")
    .eq("id", taskId)
    .eq("org_id", orgId)
    .single();

  const current = Array.isArray(row?.attachments)
    ? (row.attachments as unknown as TaskAttachment[])
    : [];

  const { error: dbError } = await supabase
    .from("tasks")
    .update({ attachments: current.filter((a) => a.url !== url) })
    .eq("id", taskId)
    .eq("org_id", orgId);

  if (dbError) {
    console.error("Error removing task attachment:", dbError);
    return error("Failed to remove attachment");
  }

  revalidatePath("/tasks");
  return success(null);
}

/**
 * Move task to a pipeline stage — atomic update of pipeline_stage_id + status
 */
export async function moveTaskToStage(
  taskId: string,
  stageId: string,
): Promise<ActionResult<Task>> {
  const user = await getCurrentUser();
  if (!user) {
    return error("Not authenticated");
  }

  const orgId = await getEffectiveOrgId();
  if (!orgId) {
    return error("No organization context");
  }

  const supabase = await createAdminClient();
  const ctx = { ...userToCore(user), orgId };

  const result = await moveTaskToStageCore(taskId, stageId, ctx, supabase);

  if (!result.ok) {
    return error(result.error);
  }

  revalidatePath("/", "layout");
  return success(result.data);
}

/**
 * Delete a task
 */
export async function deleteTask(id: string): Promise<ActionResult<void>> {
  const user = await getCurrentUser();
  if (!user) {
    return error("Not authenticated");
  }

  const orgId = await getEffectiveOrgId();
  if (!orgId) {
    return error("No organization context");
  }

  const supabase = await createAdminClient();
  const ctx = { ...userToCore(user), orgId };

  // Use core function
  const result = await deleteTaskCore(id, ctx, supabase);

  if (!result.ok) {
    return error(result.error);
  }

  revalidatePath("/tasks");
  updateTag("sprints");
  return success(undefined);
}

// ============================================================
// Task Link Actions
// ============================================================

/**
 * Create a task link between two tasks
 */
export async function createTaskLink(
  input: unknown,
): Promise<ActionResult<TaskLink>> {
  const parsed = CreateTaskLinkSchema.safeParse(input);
  if (!parsed.success) {
    return error(parsed.error.issues[0].message);
  }

  const supabase = await createAdminClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return error("Not authenticated");
  }

  const { data: person } = await supabase
    .from("people")
    .select("id")
    .eq("auth_user_id", user.id)
    .single();

  const { data, error: insertError } = await supabase
    .from("task_links")
    .insert({
      ...parsed.data,
      created_by: person?.id || null,
    })
    .select()
    .single();

  if (insertError) {
    console.error("Error creating task link:", insertError);
    return error(
      getPostgresErrorMessage(insertError.code, insertError.message),
    );
  }

  revalidatePath("/tasks");
  updateTag("sprints");
  return success(data);
}

/**
 * Delete a task link
 */
export async function deleteTaskLink(id: string): Promise<ActionResult<void>> {
  const supabase = await createAdminClient();

  const { error: deleteError } = await supabase
    .from("task_links")
    .delete()
    .eq("id", id);

  if (deleteError) {
    console.error("Error deleting task link:", deleteError);
    return error(
      getPostgresErrorMessage(deleteError.code, deleteError.message),
    );
  }

  revalidatePath("/tasks");
  updateTag("sprints");
  return success(undefined);
}

// ============================================================
// Task Reference Actions
// ============================================================

/**
 * Create a task reference (external link)
 */
export async function createTaskReference(
  input: unknown,
): Promise<ActionResult<TaskReference>> {
  const parsed = CreateTaskReferenceSchema.safeParse(input);
  if (!parsed.success) {
    return error(parsed.error.issues[0].message);
  }

  const supabase = await createAdminClient();

  const { data, error: insertError } = await supabase
    .from("task_references")
    .insert(parsed.data)
    .select()
    .single();

  if (insertError) {
    console.error("Error creating task reference:", insertError);
    return error(
      getPostgresErrorMessage(insertError.code, insertError.message),
    );
  }

  revalidatePath("/tasks");
  updateTag("sprints");
  return success(data);
}

/**
 * Delete a task reference
 */
export async function deleteTaskReference(
  id: string,
): Promise<ActionResult<void>> {
  const supabase = await createAdminClient();

  const { error: deleteError } = await supabase
    .from("task_references")
    .delete()
    .eq("id", id);

  if (deleteError) {
    console.error("Error deleting task reference:", deleteError);
    return error(
      getPostgresErrorMessage(deleteError.code, deleteError.message),
    );
  }

  revalidatePath("/tasks");
  updateTag("sprints");
  return success(undefined);
}

/**
 * Search tasks for task linking (returns minimal task info)
 */
export async function searchTasks(
  query: string,
  excludeTaskId?: string,
): Promise<{ id: string; title: string; status: string }[]> {
  const supabase = await createAdminClient();
  const orgId = await getEffectiveOrgId();

  if (!orgId || !query.trim()) return [];

  let queryBuilder = supabase
    .from("tasks")
    .select("id, title, status")
    .eq("org_id", orgId)
    .ilike("title", `%${query}%`)
    .limit(10);

  if (excludeTaskId) {
    queryBuilder = queryBuilder.neq("id", excludeTaskId);
  }

  const { data, error: queryError } = await queryBuilder;

  if (queryError) {
    console.error("Error searching tasks:", queryError);
    return [];
  }

  return data || [];
}

/**
 * Bulk update tasks — applies the same patch to every id in a single DB call.
 * One auth check, one update. Replaces N individual updateTask calls.
 */
export async function bulkUpdateTasks(
  taskIds: string[],
  patch: {
    status?: string;
    priority?: string;
    assignee_id?: string | null;
    sprint_id?: string | null;
    team_kr_id?: string | null;
    company_kr_id?: string | null;
  },
): Promise<ActionResult<{ updated: number }>> {
  if (taskIds.length === 0) return error("No tasks selected");

  const user = await getCurrentUser();
  if (!user) return error("Not authenticated");

  const orgId = await getEffectiveOrgId();
  if (!orgId) return error("No organization context");

  const supabase = await createAdminClient();
  const updateData: Record<string, unknown> = { ...patch };
  // If moving to done, stamp completed_at; if moving away, clear it
  if (patch.status === "done") {
    updateData.completed_at = new Date().toISOString();
  } else if (patch.status && patch.status !== "done") {
    updateData.completed_at = null;
  }
  // Auto-set start_date when entering in_progress/done
  if (patch.status === "in_progress" || patch.status === "done") {
    updateData.start_date = updateData.start_date || new Date().toISOString();
  }

  const { error: updateError } = await supabase
    .from("tasks")
    .update(updateData)
    .eq("org_id", orgId)
    .in("id", taskIds);

  if (updateError) {
    console.error("Bulk update failed:", updateError);
    return error(updateError.message);
  }

  revalidatePath("/tasks");
  updateTag("sprints");
  return success({ updated: taskIds.length });
}

/**
 * Bulk archive (soft delete) tasks — one auth check, one DB update.
 */
export async function bulkDeleteTasks(
  taskIds: string[],
): Promise<ActionResult<{ deleted: number }>> {
  if (taskIds.length === 0) return error("No tasks selected");

  const user = await getCurrentUser();
  if (!user) return error("Not authenticated");

  const orgId = await getEffectiveOrgId();
  if (!orgId) return error("No organization context");

  const supabase = await createAdminClient();
  const { error: updateError } = await supabase
    .from("tasks")
    .update({ archived_at: new Date().toISOString() })
    .eq("org_id", orgId)
    .in("id", taskIds)
    .is("archived_at", null);

  if (updateError) {
    console.error("Bulk delete failed:", updateError);
    return error(updateError.message);
  }

  revalidatePath("/tasks");
  updateTag("sprints");
  return success({ deleted: taskIds.length });
}

/**
 * Bulk move tasks to a different sprint or backlog
 * @param taskIds - Array of task IDs to move
 * @param targetSprintId - Target sprint ID, or null to move to backlog
 * @param sourceSprintId - Source sprint ID (for history tracking)
 */
export async function bulkMoveTasks(
  taskIds: string[],
  targetSprintId: string | null,
  sourceSprintId: string,
): Promise<ActionResult<{ moved: number }>> {
  if (taskIds.length === 0) {
    return error("No tasks to move");
  }

  const supabase = await createAdminClient();

  // Get current task data for history
  const { data: tasks, error: fetchError } = await supabase
    .from("tasks")
    .select("id, status, sprint_id")
    .in("id", taskIds);

  if (fetchError) {
    console.error("Error fetching tasks:", fetchError);
    return error("Failed to fetch tasks");
  }

  // Update all tasks
  const { error: updateError } = await supabase
    .from("tasks")
    .update({ sprint_id: targetSprintId })
    .in("id", taskIds);

  if (updateError) {
    console.error("Error moving tasks:", updateError);
    return error("Failed to move tasks");
  }

  // Record sprint history for each task
  for (const task of tasks || []) {
    // Record leaving source sprint
    if (task.sprint_id) {
      await recordSprintLeave(
        task.id,
        task.sprint_id,
        task.status,
        "moved",
        targetSprintId || undefined,
      );
    }

    // Record entering target sprint (if not moving to backlog)
    if (targetSprintId) {
      await recordSprintEntry(task.id, targetSprintId, task.status);
    }
  }

  revalidatePath("/tasks");
  updateTag("sprints");
  revalidatePath("/sprints");

  return success({ moved: taskIds.length });
}
