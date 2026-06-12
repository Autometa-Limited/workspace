/**
 * Core Task Business Logic
 *
 * Contains the core business logic for task operations.
 * Used by both server actions and MCP tools.
 */

import { SupabaseClient } from "@supabase/supabase-js";
import type { CoreContext, CoreResult } from "./types";
import { ok, err } from "./types";
import { isOwner } from "./helpers/team-filtering";
import { logCreate, logUpdate, logDelete, toAuditContext } from "./audit";
import { instrument } from "@/lib/observability";
import { runWorkflowRulesForStageEntry } from "./workflows";

function randomPick(quotes: string[]): string {
  return quotes[Math.floor(Math.random() * quotes.length)];
}

const dueDateDenied = [
  "Why did the employee try to change the due date? Because they thought deadlines were just suggestions.",
  "Knock knock. Who's there? Not your due date to change. Ask your director.",
  "Due dates are like promises. Only the boss gets to break them.",
  "I asked the due date if it wanted to move. It said: ask my manager.",
  "Fun fact: changing due dates without permission is how surprise meetings are born.",
  "That due date is locked tighter than the office snack cabinet. Ask a director.",
  "Roses are red, deadlines are set, only directors change them, don't you forget.",
  "My calendar just called. It said due dates are above your clearance level.",
  "The due date filed a restraining order. Only directors may approach it now.",
  "You know what they say: if you can't change the deadline, change your pace.",
];

const doneTaskDenied = [
  "Why did the done task refuse to go back? Because it already graduated.",
  "Knock knock. Who's there? A done task. Done task who? Done task that's never going back to backlog.",
  "This task retired. It's on a beach somewhere. Let it rest.",
  "Trying to un-done a task? That's like trying to un-eat a pizza. Impossible.",
  "This task crossed the finish line. It's not running the race again.",
  "The task said: I'm done, I'm dusted, I'm out. No backsies.",
  "Moving a done task back is like putting toothpaste back in the tube. Just don't.",
  "This task already got its diploma. You can't send it back to school.",
  "Completed tasks are like history. You can learn from them, but you can't change them.",
  "That task already left the building. Elvis style. It's not coming back.",
];
import type { Task, TaskWithRelations } from "@/lib/types/tasks";

/**
 * Input for creating a task
 */
export interface CreateTaskInput {
  title: string;
  description?: string | null;
  status?: string | null;
  priority?: string | null;
  assignee_id?: string | null;
  sprint_id?: string | null;
  team_id?: string | null;
  team_kr_id?: string | null;
  company_kr_id?: string | null;
  due_date?: string | null;
  estimated_hours?: number | null;
  story_points?: number | null;
  parent_task_id?: string | null;
}

/**
 * Input for updating a task
 */
export interface UpdateTaskInput {
  title?: string | null;
  description?: string | null;
  status?: string | null;
  priority?: string | null;
  assignee_id?: string | null;
  sprint_id?: string | null;
  team_id?: string | null;
  team_kr_id?: string | null;
  company_kr_id?: string | null;
  due_date?: string | null;
  estimated_hours?: number | null;
  actual_hours?: number | null;
  story_points?: number | null;
}

/**
 * Filter tasks by team access for non-owners.
 * A task is visible if:
 * - Task belongs to one of the user's teams (via team_id)
 * - Task is assigned to the user
 */
function filterTasksByTeamAccess<
  T extends {
    team_id?: string | null;
    assignee_id?: string | null;
  },
>(tasks: T[], ctx: CoreContext): T[] {
  if (isOwner(ctx)) return tasks;

  return tasks.filter((task) => {
    // Task belongs to user's team
    if (task.team_id && ctx.teamIds.includes(task.team_id)) return true;

    // Task is assigned to the user
    if (task.assignee_id === ctx.personId) return true;

    return false;
  });
}

/**
 * Build the access OR clause for non-owner task queries.
 * Returns null for owners (no filter needed), empty string for no-access, or the OR filter.
 */
function buildTaskAccessOr(ctx: CoreContext): string | null | "none" {
  if (isOwner(ctx)) return null;
  const orClauses: string[] = [];
  if (ctx.personId) orClauses.push(`assignee_id.eq.${ctx.personId}`);
  if (ctx.teamIds.length > 0) {
    orClauses.push(`team_id.in.(${ctx.teamIds.join(",")})`);
  }
  if (orClauses.length === 0) return "none";
  return orClauses.join(",");
}

type RawTask = {
  team_id?: string | null;
  assignee_id?: string | null;
  team?: unknown;
  sprint?: unknown;
  team_kr?: unknown;
  company_kr?: unknown;
  assignee?: unknown;
  [key: string]: unknown;
};

function transformTask(task: RawTask) {
  const team = Array.isArray(task.team) ? task.team[0] : task.team;
  const sprint = Array.isArray(task.sprint) ? task.sprint[0] : task.sprint;
  const teamKrData = task.team_kr as {
    id: string;
    title: string;
    okr:
      | { id: string; team_id: string; status: string }
      | { id: string; team_id: string; status: string }[]
      | null;
  } | null;
  let teamKr = null;
  let teamKrOkrStatus: string | null = null;
  if (teamKrData) {
    const okr = Array.isArray(teamKrData.okr)
      ? teamKrData.okr[0]
      : teamKrData.okr;
    teamKrOkrStatus = okr?.status || null;
    teamKr = {
      id: teamKrData.id,
      title: teamKrData.title,
      team_id: okr?.team_id || null,
      okr: okr ? { team_id: okr.team_id } : null,
    };
  }
  const companyKrData = task.company_kr as {
    id: string;
    title: string;
    okr:
      | { id: string; status: string }
      | { id: string; status: string }[]
      | null;
  } | null;
  let companyKrOkrStatus: string | null = null;
  if (companyKrData) {
    const okr = Array.isArray(companyKrData.okr)
      ? companyKrData.okr[0]
      : companyKrData.okr;
    companyKrOkrStatus = okr?.status || null;
  }
  const hiddenStatuses = new Set(["closed", "frozen"]);
  const okr_hidden =
    (teamKrOkrStatus && hiddenStatuses.has(teamKrOkrStatus)) ||
    (companyKrOkrStatus && hiddenStatuses.has(companyKrOkrStatus)) ||
    false;
  return {
    ...task,
    assignee: task.assignee || null,
    team: team || null,
    sprint: sprint || null,
    team_kr: teamKr,
    okr_hidden,
  };
}

/**
 * Paginated task fetch — returns first `limit` tasks plus total count.
 * Lets the UI load more on demand instead of pulling the full list up front.
 */
export async function getTasksPaginatedCore(
  ctx: CoreContext,
  supabase: SupabaseClient,
  limit: number,
): Promise<CoreResult<{ tasks: TaskWithRelations[]; total: number }>> {
  return instrument(
    {
      name: "getTasksPaginatedCore",
      category: "db_read",
      orgId: ctx.orgId,
      personId: ctx.personId,
      payload: { limit },
    },
    async () => {
      const accessOr = buildTaskAccessOr(ctx);
      if (accessOr === "none") return ok({ tasks: [], total: 0 });

      // Count query (total visible tasks after access filter)
      let countQuery = supabase
        .from("tasks")
        .select("id", { count: "exact", head: true })
        .eq("org_id", ctx.orgId)
        .is("archived_at", null);
      if (accessOr) countQuery = countQuery.or(accessOr);
      const { count, error: countError } = await countQuery;
      if (countError) {
        console.error("Error counting tasks:", countError);
        return err("Failed to count tasks");
      }

      // Data query — chunked to bypass PostgREST row cap when limit > 1000
      const CHUNK = 1000;
      const target = Math.min(limit, count || 0);
      const all: RawTask[] = [];
      for (let offset = 0; offset < target; offset += CHUNK) {
        const end = Math.min(offset + CHUNK, target) - 1;
        let query = supabase
          .from("tasks")
          .select(
            `
          *,
          assignee:people!tasks_assignee_id_fkey(id, name),
          team:teams!tasks_team_id_fkey(id, name),
          sprint:sprints!tasks_sprint_id_fkey(id, name, team_id),
          pipeline_stage:pipeline_stages!tasks_pipeline_stage_id_fkey(id, name, color, maps_to_status),
          team_kr:team_key_results!tasks_team_kr_id_fkey(id, title, okr:team_okrs(id, team_id, status)),
          company_kr:company_key_results!tasks_company_kr_id_fkey(id, title, okr:company_okrs(id, status))
        `,
          )
          .eq("org_id", ctx.orgId)
          .is("archived_at", null)
          .order("created_at", { ascending: false })
          .range(offset, end);
        if (accessOr) query = query.or(accessOr);
        const { data: chunk, error } = await query;
        if (error) {
          console.error("Error fetching tasks:", error);
          return err("Failed to fetch tasks");
        }
        all.push(...((chunk || []) as RawTask[]));
        if ((chunk || []).length < end - offset + 1) break;
      }

      const transformed = all.map(transformTask);
      return ok({
        tasks: transformed as TaskWithRelations[],
        total: count || 0,
      });
    },
  );
}

/**
 * Get all tasks for the organization.
 * Non-owners only see tasks from their teams or assigned to them.
 */
export async function getTasksCore(
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<TaskWithRelations[]>> {
  return instrument(
    {
      name: "getTasksCore",
      category: "db_read",
      orgId: ctx.orgId,
      personId: ctx.personId,
      slowMs: 1500, // chunked fetch — natural slowness
    },
    async () => {
      // PostgREST caps responses at 1000 rows by default regardless of .limit().
      // Fetch in chunks via .range() until fewer than CHUNK rows come back.
      const CHUNK = 1000;
      const MAX_TASKS = 20000;

      // Non-owners: build an OR clause we can re-apply on each chunk
      let accessOr: string | null = null;
      if (!isOwner(ctx)) {
        const orClauses: string[] = [];
        if (ctx.personId) orClauses.push(`assignee_id.eq.${ctx.personId}`);
        if (ctx.teamIds.length > 0) {
          orClauses.push(`team_id.in.(${ctx.teamIds.join(",")})`);
        }
        if (orClauses.length === 0) {
          return ok([]);
        }
        accessOr = orClauses.join(",");
      }

      type RawTask = {
        team_id?: string | null;
        assignee_id?: string | null;
        team?: unknown;
        sprint?: unknown;
        team_kr?: unknown;
        company_kr?: unknown;
        assignee?: unknown;
        [key: string]: unknown;
      };
      const all: RawTask[] = [];
      for (let offset = 0; offset < MAX_TASKS; offset += CHUNK) {
        let query = supabase
          .from("tasks")
          .select(
            `
          *,
          assignee:people!tasks_assignee_id_fkey(id, name),
          team:teams!tasks_team_id_fkey(id, name),
          sprint:sprints!tasks_sprint_id_fkey(id, name, team_id),
          pipeline_stage:pipeline_stages!tasks_pipeline_stage_id_fkey(id, name, color, maps_to_status),
          team_kr:team_key_results!tasks_team_kr_id_fkey(id, title, okr:team_okrs(id, team_id, status)),
          company_kr:company_key_results!tasks_company_kr_id_fkey(id, title, okr:company_okrs(id, status))
        `,
          )
          .eq("org_id", ctx.orgId)
          .is("archived_at", null)
          .order("created_at", { ascending: false })
          .range(offset, offset + CHUNK - 1);

        if (accessOr) {
          query = query.or(accessOr);
        }

        const { data: chunk, error: queryError } = await query;
        if (queryError) {
          console.error("Error fetching tasks:", queryError);
          return err("Failed to fetch tasks");
        }
        const rows = (chunk || []) as RawTask[];
        all.push(...rows);
        if (rows.length < CHUNK) break;
      }
      const data = all;

      // Transform data and filter by team access
      const transformedData = (data || []).map((task) => {
        // Handle Supabase array returns for joins
        const team = Array.isArray(task.team) ? task.team[0] : task.team;
        const sprint = Array.isArray(task.sprint)
          ? task.sprint[0]
          : task.sprint;
        const teamKrData = task.team_kr as {
          id: string;
          title: string;
          okr:
            | { id: string; team_id: string; status: string }
            | { id: string; team_id: string; status: string }[]
            | null;
        } | null;

        let teamKr = null;
        let teamKrOkrStatus: string | null = null;
        if (teamKrData) {
          const okr = Array.isArray(teamKrData.okr)
            ? teamKrData.okr[0]
            : teamKrData.okr;
          teamKrOkrStatus = okr?.status || null;
          teamKr = {
            id: teamKrData.id,
            title: teamKrData.title,
            team_id: okr?.team_id || null,
            okr: okr ? { team_id: okr.team_id } : null,
          };
        }

        const companyKrData = task.company_kr as {
          id: string;
          title: string;
          okr:
            | { id: string; status: string }
            | { id: string; status: string }[]
            | null;
        } | null;
        let companyKrOkrStatus: string | null = null;
        if (companyKrData) {
          const okr = Array.isArray(companyKrData.okr)
            ? companyKrData.okr[0]
            : companyKrData.okr;
          companyKrOkrStatus = okr?.status || null;
        }

        const hiddenStatuses = new Set(["closed", "frozen"]);
        const okr_hidden =
          (teamKrOkrStatus && hiddenStatuses.has(teamKrOkrStatus)) ||
          (companyKrOkrStatus && hiddenStatuses.has(companyKrOkrStatus)) ||
          false;

        return {
          ...task,
          assignee: task.assignee || null,
          team: team || null,
          sprint: sprint || null,
          team_kr: teamKr,
          okr_hidden,
        };
      });

      const filteredData = filterTasksByTeamAccess(transformedData, ctx);

      return ok(filteredData as TaskWithRelations[]);
    },
  );
}

/**
 * Get a single task by ID.
 */
export async function getTaskByIdCore(
  taskId: string,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<Task>> {
  return instrument(
    {
      name: "getTaskByIdCore",
      category: "db_read",
      orgId: ctx.orgId,
      personId: ctx.personId,
      payload: { taskId },
    },
    async () => {
      const { data, error: queryError } = await supabase
        .from("tasks")
        .select(
          `
          *,
          assignee:people!tasks_assignee_id_fkey(id, name),
          sprint:sprints!tasks_sprint_id_fkey(id, name)
        `,
        )
        .eq("id", taskId)
        .eq("org_id", ctx.orgId)
        .is("archived_at", null)
        .single();

      if (queryError) {
        console.error("Error fetching task:", queryError);
        return err("Task not found");
      }

      return ok(data);
    },
  );
}

/**
 * Create a new task.
 */
export async function createTaskCore(
  input: CreateTaskInput,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<Task>> {
  return instrument(
    {
      name: "createTaskCore",
      category: "db_write",
      orgId: ctx.orgId,
      personId: ctx.personId,
      payload: {
        teamId: input.team_id ?? null,
        sprintId: input.sprint_id ?? null,
        hasKrLink: Boolean(input.team_kr_id || input.company_kr_id),
      },
    },
    async () => {
      // Auto-resolve team_id from KR if not provided
      if (!input.team_id && input.team_kr_id) {
        const { data: kr } = await supabase
          .from("team_key_results")
          .select("okr:team_okrs(team_id)")
          .eq("id", input.team_kr_id)
          .single();
        const okrData = kr?.okr as
          | { team_id: string }
          | { team_id: string }[]
          | null;
        const resolvedTeamId = Array.isArray(okrData)
          ? okrData[0]?.team_id
          : okrData?.team_id;
        if (resolvedTeamId) {
          input = { ...input, team_id: resolvedTeamId };
        }
      }

      // team_id is required
      if (!input.team_id) {
        return err("team_id is required when creating a task");
      }

      // Members can set due date on creation (first time is allowed)

      // If sprint_id provided, validate sprint belongs to same team
      if (input.sprint_id) {
        const { data: sprint } = await supabase
          .from("sprints")
          .select("team_id")
          .eq("id", input.sprint_id)
          .is("archived_at", null)
          .single();

        if (sprint && sprint.team_id !== input.team_id) {
          return err(
            "Sprint belongs to a different team. Task team_id must match sprint team_id.",
          );
        }
      }

      // If team_kr_id provided, validate KR belongs to same team
      if (input.team_kr_id) {
        const { data: kr } = await supabase
          .from("team_key_results")
          .select("okr:team_okrs(team_id)")
          .eq("id", input.team_kr_id)
          .single();

        const okr = kr?.okr as
          | { team_id: string }
          | { team_id: string }[]
          | null;
        const teamId = Array.isArray(okr) ? okr[0]?.team_id : okr?.team_id;

        if (teamId && teamId !== input.team_id) {
          return err(
            "Key Result belongs to a different team. Task team_id must match KR team_id.",
          );
        }
      }

      const initialStatus = input.status || "backlog";
      const today = new Date().toISOString().split("T")[0];
      const autoStartDate =
        initialStatus === "in_progress" || initialStatus === "done"
          ? today
          : null;
      const autoCompletedAt =
        initialStatus === "done" ? new Date().toISOString() : null;

      const { data, error: insertError } = await supabase
        .from("tasks")
        .insert({
          org_id: ctx.orgId,
          team_id: input.team_id,
          title: input.title,
          description: input.description || null,
          status: initialStatus,
          priority: input.priority || "p2",
          assignee_id: input.assignee_id || null,
          sprint_id: input.sprint_id || null,
          team_kr_id: input.team_kr_id || null,
          company_kr_id: input.company_kr_id || null,
          due_date: input.due_date || null,
          start_date: autoStartDate,
          completed_at: autoCompletedAt,
          estimated_hours: input.estimated_hours || null,
          story_points: input.story_points ?? null,
          parent_task_id: input.parent_task_id || null,
          created_by: ctx.personId,
        })
        .select()
        .single();

      if (insertError) {
        console.error("Error creating task:", insertError);
        return err(insertError.message);
      }

      // Audit logging
      await logCreate("tasks", data, toAuditContext(ctx), supabase);

      return ok(data);
    },
  );
}

/**
 * Update an existing task.
 */
export async function updateTaskCore(
  taskId: string,
  input: UpdateTaskInput,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<Task>> {
  return instrument(
    {
      name: "updateTaskCore",
      category: "db_write",
      orgId: ctx.orgId,
      personId: ctx.personId,
      payload: { taskId, statusChange: input.status ?? null },
    },
    async () => {
      // Fetch existing task for audit
      const { data: existing, error: fetchError } = await supabase
        .from("tasks")
        .select("*")
        .eq("id", taskId)
        .eq("org_id", ctx.orgId)
        .single();

      if (fetchError || !existing) {
        return err("Task not found");
      }

      // Prevent moving completed tasks backwards
      if (
        existing.status === "done" &&
        input.status &&
        input.status !== "done"
      ) {
        return err(randomPick(doneTaskDenied));
      }

      // Members can't change due date once it's set - only directors can
      if (input.due_date !== undefined && !isOwner(ctx) && existing.due_date) {
        return err(randomPick(dueDateDenied));
      }

      // Determine effective team_id (new or existing)
      const effectiveTeamId = input.team_id ?? existing.team_id;

      // If changing sprint, validate it belongs to the same team
      if (input.sprint_id && input.sprint_id !== existing.sprint_id) {
        const { data: sprint } = await supabase
          .from("sprints")
          .select("team_id")
          .eq("id", input.sprint_id)
          .is("archived_at", null)
          .single();

        if (sprint && effectiveTeamId && sprint.team_id !== effectiveTeamId) {
          return err(
            "Sprint belongs to a different team. Cannot assign task to this sprint.",
          );
        }
      }

      // If changing team_kr_id, validate it belongs to the same team
      if (input.team_kr_id && input.team_kr_id !== existing.team_kr_id) {
        const { data: kr } = await supabase
          .from("team_key_results")
          .select("okr:team_okrs(team_id)")
          .eq("id", input.team_kr_id)
          .single();

        const okr = kr?.okr as
          | { team_id: string }
          | { team_id: string }[]
          | null;
        const krTeamId = Array.isArray(okr) ? okr[0]?.team_id : okr?.team_id;

        if (krTeamId && effectiveTeamId && krTeamId !== effectiveTeamId) {
          return err(
            "Key Result belongs to a different team. Cannot link task to this KR.",
          );
        }
      }

      // Build update object, handling completed_at
      const updateData: Record<string, unknown> = { ...input };

      if (input.status === "done") {
        updateData.completed_at = new Date().toISOString();
      } else if (input.status && input.status !== "done") {
        updateData.completed_at = null;
      }

      // Auto-set start_date when task moves to in_progress or done (if not already set)
      if (
        (input.status === "in_progress" || input.status === "done") &&
        !existing.start_date &&
        !("start_date" in input)
      ) {
        updateData.start_date = new Date().toISOString().split("T")[0];
      }

      const { data, error: updateError } = await supabase
        .from("tasks")
        .update(updateData)
        .eq("id", taskId)
        .eq("org_id", ctx.orgId)
        .select()
        .single();

      if (updateError) {
        console.error("Error updating task:", updateError);
        return err(updateError.message);
      }

      // Sync standup_task status_after when status changes
      if (input.status && input.status !== existing.status) {
        const today = new Date().toISOString().split("T")[0];
        await supabase
          .from("standup_tasks")
          .update({ status_after: input.status })
          .eq("task_id", taskId)
          .eq("org_id", ctx.orgId)
          .gte("created_at", `${today}T00:00:00`)
          .lte("created_at", `${today}T23:59:59`);
      }

      // Audit logging
      await logUpdate(
        "tasks",
        taskId,
        existing,
        data,
        toAuditContext(ctx),
        supabase,
      );

      return ok(data);
    },
  );
}

/**
 * Update task status only (for quick status changes).
 */
export async function updateTaskStatusCore(
  taskId: string,
  status: string,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<Task>> {
  return instrument(
    {
      name: "updateTaskStatusCore",
      category: "db_write",
      orgId: ctx.orgId,
      personId: ctx.personId,
      payload: { taskId, status },
    },
    async () => {
      // Fetch existing task for audit
      const { data: existing, error: fetchError } = await supabase
        .from("tasks")
        .select("*")
        .eq("id", taskId)
        .eq("org_id", ctx.orgId)
        .single();

      if (fetchError || !existing) {
        return err("Task not found");
      }

      // Prevent moving completed tasks backwards
      if (existing.status === "done" && status !== "done") {
        return err(randomPick(doneTaskDenied));
      }

      const updateData: Record<string, unknown> = { status };

      if (status === "done") {
        updateData.completed_at = new Date().toISOString();
      } else {
        updateData.completed_at = null;
      }

      // Auto-set start_date when task moves to in_progress or done (if not already set)
      if (
        (status === "in_progress" || status === "done") &&
        !existing.start_date
      ) {
        updateData.start_date = new Date().toISOString().split("T")[0];
      }

      const { data, error: updateError } = await supabase
        .from("tasks")
        .update(updateData)
        .eq("id", taskId)
        .eq("org_id", ctx.orgId)
        .select()
        .single();

      if (updateError) {
        console.error("Error updating task status:", updateError);
        return err(updateError.message);
      }

      // Sync standup_task status_after for today's standup
      const today = new Date().toISOString().split("T")[0];
      await supabase
        .from("standup_tasks")
        .update({ status_after: status })
        .eq("task_id", taskId)
        .eq("org_id", ctx.orgId)
        .gte("created_at", `${today}T00:00:00`)
        .lte("created_at", `${today}T23:59:59`);

      // Audit logging
      await logUpdate(
        "tasks",
        taskId,
        existing,
        data,
        toAuditContext(ctx),
        supabase,
      );

      return ok(data);
    },
  );
}

/**
 * Move a task to a pipeline stage — atomic update of both pipeline_stage_id and status.
 * This is the single source of truth for pipeline stage changes.
 */
export async function moveTaskToStageCore(
  taskId: string,
  stageId: string,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<Task>> {
  return instrument(
    {
      name: "moveTaskToStageCore",
      category: "db_write",
      orgId: ctx.orgId,
      personId: ctx.personId,
      payload: { taskId, stageId },
    },
    async () => {
      // Fetch existing task for audit
      const { data: existing, error: fetchError } = await supabase
        .from("tasks")
        .select("*")
        .eq("id", taskId)
        .eq("org_id", ctx.orgId)
        .single();

      if (fetchError || !existing) {
        return err("Task not found");
      }

      // Fetch the target pipeline stage
      const { data: stage, error: stageError } = await supabase
        .from("pipeline_stages")
        .select("id, maps_to_status, is_done, is_cancelled")
        .eq("id", stageId)
        .single();

      if (stageError || !stage) {
        return err("Pipeline stage not found");
      }

      // Build atomic update
      const updateData: Record<string, unknown> = {
        pipeline_stage_id: stageId,
      };

      // Sync status from stage mapping
      if (stage.maps_to_status) {
        updateData.status = stage.maps_to_status;
      }

      // Handle completed_at based on stage flags
      if (stage.is_done) {
        updateData.completed_at = new Date().toISOString();
      } else if (stage.is_cancelled) {
        updateData.completed_at = new Date().toISOString();
        if (stage.maps_to_status !== "cancelled") {
          updateData.status = "cancelled";
        }
      } else {
        updateData.completed_at = null;
      }

      // Auto-set start_date when stage maps to in_progress or done (if not already set)
      if (
        (updateData.status === "in_progress" || updateData.status === "done") &&
        !existing.start_date
      ) {
        updateData.start_date = new Date().toISOString().split("T")[0];
      }

      const { data, error: updateError } = await supabase
        .from("tasks")
        .update(updateData)
        .eq("id", taskId)
        .eq("org_id", ctx.orgId)
        .select()
        .single();

      if (updateError) {
        console.error("Error moving task to stage:", updateError);
        return err(updateError.message);
      }

      // Audit logging
      await logUpdate(
        "tasks",
        taskId,
        existing,
        data,
        toAuditContext(ctx),
        supabase,
      );

      // Fire the workflow "handoff" layer only on a genuine stage entry (the
      // task actually moved into a new stage). Best-effort: never blocks the
      // move on a handoff failure.
      if (existing.pipeline_stage_id !== stageId) {
        await runWorkflowRulesForStageEntry(data, stageId, ctx, supabase);
      }

      return ok(data);
    },
  );
}

/**
 * Delete a task.
 */
export async function deleteTaskCore(
  taskId: string,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<void>> {
  return instrument(
    {
      name: "deleteTaskCore",
      category: "db_write",
      orgId: ctx.orgId,
      personId: ctx.personId,
      payload: { taskId },
    },
    async () => {
      // Fetch task before delete for audit
      const { data: task, error: fetchError } = await supabase
        .from("tasks")
        .select("*")
        .eq("id", taskId)
        .eq("org_id", ctx.orgId)
        .single();

      if (fetchError || !task) {
        return err("Task not found");
      }

      const { error: archiveError } = await supabase
        .from("tasks")
        .update({ archived_at: new Date().toISOString() })
        .eq("id", taskId)
        .eq("org_id", ctx.orgId);

      if (archiveError) {
        console.error("Error archiving task:", archiveError);
        return err(archiveError.message);
      }

      // Audit logging
      await logDelete("tasks", task, toAuditContext(ctx), supabase);

      return ok(undefined);
    },
  );
}

/**
 * Search tasks by query string.
 */
export async function searchTasksCore(
  query: string,
  ctx: CoreContext,
  supabase: SupabaseClient,
  options?: { limit?: number; excludeTaskId?: string },
): Promise<CoreResult<{ id: string; title: string; status: string }[]>> {
  return instrument(
    {
      name: "searchTasksCore",
      category: "db_read",
      orgId: ctx.orgId,
      personId: ctx.personId,
      payload: { queryLength: query.length, limit: options?.limit ?? 20 },
    },
    async () => {
      const limit = options?.limit || 20;

      // Sanitize query: escape PostgREST special characters to prevent filter injection
      const sanitized = query
        .replace(/[\\%_]/g, (ch) => `\\${ch}`) // escape SQL LIKE wildcards
        .replace(/[.,()]/g, "") // strip PostgREST operators
        .slice(0, 200); // cap length

      let queryBuilder = supabase
        .from("tasks")
        .select(
          `
          id, title, status, team_id, assignee_id,
          assignee:people!tasks_assignee_id_fkey(id, name)
        `,
        )
        .eq("org_id", ctx.orgId)
        .is("archived_at", null)
        .or(`title.ilike.%${sanitized}%,description.ilike.%${sanitized}%`)
        .order("created_at", { ascending: false })
        .limit(limit);

      if (options?.excludeTaskId) {
        queryBuilder = queryBuilder.neq("id", options.excludeTaskId);
      }

      const { data, error: queryError } = await queryBuilder;

      if (queryError) {
        console.error("Error searching tasks:", queryError);
        return err("Failed to search tasks");
      }

      // Filter by team access for non-owners
      let filteredData = (data || []).map((task) => {
        const assignee = Array.isArray(task.assignee)
          ? task.assignee[0]
          : task.assignee;
        return { ...task, assignee };
      });

      if (!isOwner(ctx)) {
        filteredData = filteredData.filter((task) => {
          // Task belongs to user's team
          if (task.team_id && ctx.teamIds.includes(task.team_id)) return true;
          // Task is assigned to the user
          if (task.assignee_id === ctx.personId) return true;
          return false;
        });
      }

      return ok(
        filteredData.map((t) => ({
          id: t.id,
          title: t.title,
          status: t.status,
        })),
      );
    },
  );
}

/**
 * Bulk move tasks to a different sprint.
 */
export async function bulkMoveTasksCore(
  taskIds: string[],
  targetSprintId: string | null,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<
  CoreResult<{
    moved: number;
    tasks: { id: string; status: string; sprint_id: string | null }[];
  }>
> {
  return instrument(
    {
      name: "bulkMoveTasksCore",
      category: "db_write",
      orgId: ctx.orgId,
      personId: ctx.personId,
      payload: { taskCount: taskIds.length, targetSprintId },
    },
    async () => {
      if (taskIds.length === 0) {
        return err("No tasks to move");
      }

      // Get current task data
      const { data: tasks, error: fetchError } = await supabase
        .from("tasks")
        .select("id, status, sprint_id")
        .in("id", taskIds);

      if (fetchError) {
        console.error("Error fetching tasks:", fetchError);
        return err("Failed to fetch tasks");
      }

      // Update all tasks
      const { error: updateError } = await supabase
        .from("tasks")
        .update({ sprint_id: targetSprintId })
        .in("id", taskIds);

      if (updateError) {
        console.error("Error moving tasks:", updateError);
        return err("Failed to move tasks");
      }

      return ok({
        moved: taskIds.length,
        tasks: tasks || [],
      });
    },
  );
}
