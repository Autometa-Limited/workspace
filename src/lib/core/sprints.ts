/**
 * Core Sprint Business Logic
 *
 * Contains the core business logic for sprint operations.
 * Used by both server actions and MCP tools.
 */

import { SupabaseClient } from "@supabase/supabase-js";
import type { CoreContext, CoreResult } from "./types";
import { ok, err } from "./types";
import { isOwner, getTeamFilter } from "./helpers/team-filtering";
import {
  batchCalculateSprintTaskCounts,
  calculateSprintTaskCounts,
} from "./helpers/task-counting";
import { logCreate, logUpdate, logDelete, toAuditContext } from "./audit";
import { instrument } from "@/lib/observability";
import type { Sprint, SprintWithRelations } from "@/lib/types/sprints";

/**
 * Input for creating a sprint
 */
export interface CreateSprintInput {
  team_id: string;
  name: string;
  number?: number | null;
  start_date?: string | null;
  end_date?: string | null;
  goals?: string | null;
}

/**
 * Input for updating a sprint
 */
export interface UpdateSprintInput {
  name?: string | null;
  number?: number | null;
  start_date?: string | null;
  end_date?: string | null;
  goals?: string | null;
  status?: string | null;
}

/**
 * Get all sprints, optionally filtered by team.
 * Respects team-based access control.
 */
export async function getSprintsCore(
  ctx: CoreContext,
  supabase: SupabaseClient,
  teamId?: string,
): Promise<CoreResult<SprintWithRelations[]>> {
  return instrument(
    {
      name: "getSprintsCore",
      category: "db_read",
      orgId: ctx.orgId,
      personId: ctx.personId,
      payload: { teamId: teamId ?? null },
    },
    async () => {
      // Build base query
      let query = supabase
        .from("sprints")
        .select(
          `
          *,
          team:teams(id, name, slug)
        `,
        )
        .eq("org_id", ctx.orgId)
        .is("archived_at", null);

      // Filter by specific team if provided
      if (teamId) {
        query = query.eq("team_id", teamId);
      } else if (!isOwner(ctx)) {
        // Non-owners only see sprints from their teams
        const teamFilter = getTeamFilter(ctx);
        if (teamFilter && teamFilter.length === 0) {
          return ok([]);
        }
        if (teamFilter) {
          query = query.in("team_id", teamFilter);
        }
      }

      const { data: sprints, error: sprintError } = await query.order(
        "start_date",
        {
          ascending: false,
        },
      );

      if (sprintError) {
        console.error("Error fetching sprints:", sprintError);
        return err("Failed to fetch sprints");
      }

      if (!sprints || sprints.length === 0) {
        return ok([]);
      }

      // Calculate task counts using the helper
      const taskCounts = await batchCalculateSprintTaskCounts(
        sprints,
        supabase,
      );

      // Transform to SprintWithRelations
      const result: SprintWithRelations[] = sprints.map((sprint) => {
        const team = Array.isArray(sprint.team) ? sprint.team[0] : sprint.team;
        const counts = taskCounts[sprint.id] || { total: 0, completed: 0 };
        return {
          ...sprint,
          team: team || null,
          task_count: counts.total,
          completed_task_count: counts.completed,
        };
      });

      return ok(result);
    },
  );
}

/**
 * Get a single sprint by ID with task counts.
 */
export async function getSprintByIdCore(
  sprintId: string,
  supabase: SupabaseClient,
): Promise<CoreResult<SprintWithRelations>> {
  return instrument(
    {
      name: "getSprintByIdCore",
      category: "db_read",
      payload: { sprintId },
    },
    async () => {
      const { data, error: queryError } = await supabase
        .from("sprints")
        .select(
          `
          *,
          team:teams(id, name, slug)
        `,
        )
        .eq("id", sprintId)
        .is("archived_at", null)
        .single();

      if (queryError) {
        console.error("Error fetching sprint:", queryError);
        return err("Sprint not found");
      }

      // Calculate task counts
      const counts = await calculateSprintTaskCounts(data, supabase);
      const team = data.team
        ? Array.isArray(data.team)
          ? data.team[0]
          : data.team
        : null;

      return ok({
        ...data,
        team,
        task_count: counts.total,
        completed_task_count: counts.completed,
      });
    },
  );
}

/**
 * Create a new sprint.
 */
export async function createSprintCore(
  input: CreateSprintInput,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<Sprint>> {
  return instrument(
    {
      name: "createSprintCore",
      category: "db_write",
      orgId: ctx.orgId,
      personId: ctx.personId,
      payload: { teamId: input.team_id },
    },
    async () => {
      // Verify team access
      if (!isOwner(ctx) && !ctx.teamIds.includes(input.team_id)) {
        return err("You don't have access to create sprints for this team");
      }

      const { data, error: insertError } = await supabase
        .from("sprints")
        .insert({
          org_id: ctx.orgId,
          team_id: input.team_id,
          name: input.name,
          number: input.number,
          start_date: input.start_date,
          end_date: input.end_date,
          goals: input.goals,
          status: "planning",
        })
        .select()
        .single();

      if (insertError) {
        console.error("Error creating sprint:", insertError);
        return err(insertError.message);
      }

      // Audit logging
      await logCreate("sprints", data, toAuditContext(ctx), supabase);

      return ok(data);
    },
  );
}

/**
 * Update an existing sprint.
 */
export async function updateSprintCore(
  sprintId: string,
  input: UpdateSprintInput,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<Sprint>> {
  return instrument(
    {
      name: "updateSprintCore",
      category: "db_write",
      orgId: ctx.orgId,
      personId: ctx.personId,
      payload: { sprintId },
    },
    async () => {
      // Get sprint to verify access (fetch all fields for audit)
      const { data: existing, error: fetchError } = await supabase
        .from("sprints")
        .select("*")
        .eq("id", sprintId)
        .single();

      if (fetchError || !existing) {
        return err("Sprint not found");
      }

      // Verify team access
      if (!isOwner(ctx) && !ctx.teamIds.includes(existing.team_id)) {
        return err("You don't have access to update this sprint");
      }

      const { data, error: updateError } = await supabase
        .from("sprints")
        .update(input)
        .eq("id", sprintId)
        .select()
        .single();

      if (updateError) {
        console.error("Error updating sprint:", updateError);
        return err(updateError.message);
      }

      // Audit logging
      await logUpdate(
        "sprints",
        sprintId,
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
 * Start a sprint (change status from planning to active).
 * Only one sprint can be active per team.
 */
export async function startSprintCore(
  sprintId: string,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<Sprint>> {
  return instrument(
    {
      name: "startSprintCore",
      category: "db_write",
      orgId: ctx.orgId,
      personId: ctx.personId,
      payload: { sprintId },
    },
    async () => {
      // Get sprint info
      const { data: sprint, error: sprintError } = await supabase
        .from("sprints")
        .select("*")
        .eq("id", sprintId)
        .single();

      if (sprintError || !sprint) {
        return err("Sprint not found");
      }

      // Verify team access
      if (!isOwner(ctx) && !ctx.teamIds.includes(sprint.team_id)) {
        return err("You don't have access to start this sprint");
      }

      if (sprint.status !== "planning") {
        return err("Only planning sprints can be started");
      }

      // Check for existing active sprint
      const { data: activeSprint } = await supabase
        .from("sprints")
        .select("id, name")
        .eq("team_id", sprint.team_id)
        .eq("status", "active")
        .is("archived_at", null)
        .maybeSingle();

      if (activeSprint) {
        return err(
          `Sprint "${activeSprint.name}" is already active for this team. Complete or cancel it first.`,
        );
      }

      // Start the sprint
      const { data, error: updateError } = await supabase
        .from("sprints")
        .update({ status: "active" })
        .eq("id", sprintId)
        .select()
        .single();

      if (updateError) {
        console.error("Error starting sprint:", updateError);
        return err(updateError.message);
      }

      // Audit logging
      await logUpdate(
        "sprints",
        sprintId,
        sprint,
        data,
        toAuditContext(ctx),
        supabase,
      );

      return ok(data);
    },
  );
}

/**
 * Cancel a sprint.
 */
export async function cancelSprintCore(
  sprintId: string,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<Sprint>> {
  return instrument(
    {
      name: "cancelSprintCore",
      category: "db_write",
      orgId: ctx.orgId,
      personId: ctx.personId,
      payload: { sprintId },
    },
    async () => {
      // Get sprint to verify access (fetch all fields for audit)
      const { data: sprint, error: sprintError } = await supabase
        .from("sprints")
        .select("*")
        .eq("id", sprintId)
        .single();

      if (sprintError || !sprint) {
        return err("Sprint not found");
      }

      // Verify team access
      if (!isOwner(ctx) && !ctx.teamIds.includes(sprint.team_id)) {
        return err("You don't have access to cancel this sprint");
      }

      const { data, error: updateError } = await supabase
        .from("sprints")
        .update({ status: "cancelled" })
        .eq("id", sprintId)
        .select()
        .single();

      if (updateError) {
        console.error("Error cancelling sprint:", updateError);
        return err(updateError.message);
      }

      // Audit logging
      await logUpdate(
        "sprints",
        sprintId,
        sprint,
        data,
        toAuditContext(ctx),
        supabase,
      );

      return ok(data);
    },
  );
}

/**
 * Result from completing a sprint
 */
export interface CompleteSprintResult {
  sprint: Sprint;
  movedTaskCount: number;
  targetSprintName: string | null;
  bouncingTasks: { id: string; title: string; sprintCount: number }[];
}

/**
 * Options for completing a sprint
 */
export interface CompleteSprintOptions {
  moveIncompleteTasks?: boolean; // Default: true
  targetSprintId?: string | null; // null = auto-detect
}

/**
 * Complete a sprint.
 * - Moves incomplete tasks to target sprint (or backlog)
 * - Records sprint history for all tasks
 * - Detects "bouncing" tasks (3+ sprints)
 */
export async function completeSprintCore(
  sprintId: string,
  options: CompleteSprintOptions,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<CompleteSprintResult>> {
  return instrument(
    {
      name: "completeSprintCore",
      category: "db_write",
      orgId: ctx.orgId,
      personId: ctx.personId,
      slowMs: 3000,
      payload: { sprintId, targetSprintId: options.targetSprintId ?? null },
    },
    async () => {
      // Get the sprint with team info
      const { data: sprint, error: sprintError } = await supabase
        .from("sprints")
        .select("*, team:teams(id, name)")
        .eq("id", sprintId)
        .eq("org_id", ctx.orgId)
        .single();

      if (sprintError || !sprint) {
        return err("Sprint not found");
      }

      if (sprint.status !== "active") {
        return err(
          `Sprint is ${sprint.status}, only active sprints can be completed`,
        );
      }

      // Verify team access
      if (!isOwner(ctx) && !ctx.teamIds.includes(sprint.team_id)) {
        return err("You don't have access to complete this sprint");
      }

      // Get all tasks in this sprint
      const { data: allTasks } = await supabase
        .from("tasks")
        .select("id, title, status")
        .eq("sprint_id", sprintId);

      const tasks = allTasks || [];
      const incompleteTasks = tasks.filter(
        (t) => t.status !== "done" && t.status !== "cancelled",
      );

      // Determine target sprint for incomplete tasks
      const shouldMoveTasks =
        options.moveIncompleteTasks !== false && incompleteTasks.length > 0;
      let targetSprint: { id: string; name: string; status?: string } | null =
        null;

      if (shouldMoveTasks) {
        if (options.targetSprintId) {
          // Use specified sprint
          const { data: specifiedSprint } = await supabase
            .from("sprints")
            .select("id, name, status")
            .eq("id", options.targetSprintId)
            .is("archived_at", null)
            .single();
          targetSprint = specifiedSprint;
        } else {
          // Auto-detect: active first, then earliest planning sprint
          const { data: nextSprints } = await supabase
            .from("sprints")
            .select("id, name, status")
            .eq("team_id", sprint.team_id)
            .in("status", ["active", "planning"])
            .is("archived_at", null)
            .neq("id", sprintId)
            .order("status", { ascending: false }) // active before planning
            .order("start_date", { ascending: true })
            .limit(1);

          targetSprint = nextSprints?.[0] || null;
        }
      }

      // Bouncing task detection — run all count queries in parallel
      const bouncingTasks: {
        id: string;
        title: string;
        sprintCount: number;
      }[] = [];
      if (incompleteTasks.length > 0) {
        const counts = await Promise.all(
          incompleteTasks.map((task) =>
            supabase
              .from("task_sprint_history")
              .select("id", { count: "exact", head: true })
              .eq("task_id", task.id),
          ),
        );
        incompleteTasks.forEach((task, i) => {
          const sprintCount = (counts[i].count || 0) + 1; // +1 for current sprint
          if (sprintCount >= 3) {
            bouncingTasks.push({
              id: task.id,
              title: task.title,
              sprintCount,
            });
          }
        });
      }

      // Record history for all tasks leaving this sprint.
      // Fetch all active history entries for this sprint in ONE query, then
      // batch-update grouped by (status, reason, movedTo) so all identical rows
      // share a single UPDATE round-trip.
      const { data: historyEntries } = await supabase
        .from("task_sprint_history")
        .select("id, task_id")
        .eq("sprint_id", sprintId)
        .is("left_at", null);

      const historyIdByTaskId = new Map(
        (historyEntries || []).map((h) => [
          h.task_id as string,
          h.id as string,
        ]),
      );

      const leftAt = new Date().toISOString();
      type UpdateGroup = {
        status: string;
        reason: string;
        movedTo: string | null;
        historyIds: string[];
      };
      const updateGroups = new Map<string, UpdateGroup>();

      for (const task of tasks) {
        const historyId = historyIdByTaskId.get(task.id);
        if (!historyId) continue;
        const isComplete =
          task.status === "done" || task.status === "cancelled";
        const reason = isComplete ? "completed" : "sprint_closed";
        const movedTo = !isComplete && targetSprint ? targetSprint.id : null;
        const key = `${task.status}|${reason}|${movedTo ?? ""}`;
        const existing = updateGroups.get(key);
        if (existing) {
          existing.historyIds.push(historyId);
        } else {
          updateGroups.set(key, {
            status: task.status,
            reason,
            movedTo,
            historyIds: [historyId],
          });
        }
      }

      await Promise.all(
        Array.from(updateGroups.values()).map((g) =>
          supabase
            .from("task_sprint_history")
            .update({
              left_at: leftAt,
              status_on_leave: g.status,
              leave_reason: g.reason,
              moved_to_sprint_id: g.movedTo,
            })
            .in("id", g.historyIds),
        ),
      );

      // Move incomplete tasks to target sprint (or backlog if no target)
      let movedTaskCount = 0;
      if (incompleteTasks.length > 0) {
        const newSprintId = targetSprint?.id || null;

        await supabase
          .from("tasks")
          .update({ sprint_id: newSprintId })
          .in(
            "id",
            incompleteTasks.map((t) => t.id),
          );

        movedTaskCount = incompleteTasks.length;

        // Single bulk insert for entry history into new sprint (if not backlog)
        if (targetSprint) {
          const enteredAt = new Date().toISOString();
          await supabase.from("task_sprint_history").insert(
            incompleteTasks.map((task) => ({
              org_id: ctx.orgId,
              task_id: task.id,
              sprint_id: targetSprint.id,
              status_on_enter: task.status,
              entered_at: enteredAt,
            })),
          );
        }
      }

      // Update the sprint status to completed
      const { data: updatedSprint, error: updateError } = await supabase
        .from("sprints")
        .update({ status: "completed" })
        .eq("id", sprintId)
        .select()
        .single();

      if (updateError) {
        console.error("Error completing sprint:", updateError);
        return err(updateError.message);
      }

      // Audit logging (strip the team relation for clean audit)
      const { team: _team, ...sprintForAudit } = sprint;
      await logUpdate(
        "sprints",
        sprintId,
        sprintForAudit,
        updatedSprint,
        toAuditContext(ctx),
        supabase,
      );

      return ok({
        sprint: updatedSprint,
        movedTaskCount,
        targetSprintName: targetSprint?.name || null,
        bouncingTasks,
      });
    },
  );
}

/**
 * Delete a sprint.
 */
export async function deleteSprintCore(
  sprintId: string,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<void>> {
  return instrument(
    {
      name: "deleteSprintCore",
      category: "db_write",
      orgId: ctx.orgId,
      personId: ctx.personId,
      payload: { sprintId },
    },
    async () => {
      // Get sprint to verify access (fetch all fields for audit)
      const { data: sprint, error: sprintError } = await supabase
        .from("sprints")
        .select("*")
        .eq("id", sprintId)
        .single();

      if (sprintError || !sprint) {
        return err("Sprint not found");
      }

      // Verify team access
      if (!isOwner(ctx) && !ctx.teamIds.includes(sprint.team_id)) {
        return err("You don't have access to delete this sprint");
      }

      // Unlink tasks from sprint
      const { error: unlinkError } = await supabase
        .from("tasks")
        .update({ sprint_id: null })
        .eq("sprint_id", sprintId);

      if (unlinkError) {
        console.error("Error unlinking tasks:", unlinkError);
        return err("Failed to unlink tasks from sprint");
      }

      // Archive the sprint (soft delete)
      const { error: archiveError } = await supabase
        .from("sprints")
        .update({ archived_at: new Date().toISOString() })
        .eq("id", sprintId);

      if (archiveError) {
        console.error("Error archiving sprint:", archiveError);
        return err(archiveError.message);
      }

      // Audit logging
      await logDelete("sprints", sprint, toAuditContext(ctx), supabase);

      return ok(undefined);
    },
  );
}
