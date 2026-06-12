/**
 * Sprint Task Counting Helpers
 *
 * Consolidated logic for counting tasks in sprints.
 * Handles both active sprints (current data) and completed sprints (historical data).
 * Used by both server actions and MCP tools.
 */

import { SupabaseClient } from "@supabase/supabase-js";

export interface SprintTaskCounts {
  total: number;
  completed: number;
}

export interface SprintWithStatus {
  id: string;
  status: string;
}

/**
 * Calculate task counts for a single sprint.
 * Uses historical data for completed/cancelled sprints, current data otherwise.
 */
export async function calculateSprintTaskCounts(
  sprint: SprintWithStatus,
  supabase: SupabaseClient
): Promise<SprintTaskCounts> {
  if (sprint.status === "completed" || sprint.status === "cancelled") {
    return calculateHistoricalTaskCounts(sprint.id, supabase);
  }
  return calculateCurrentTaskCounts(sprint.id, supabase);
}

/**
 * Calculate task counts for multiple sprints in batch.
 * More efficient than calling calculateSprintTaskCounts for each sprint.
 */
export async function batchCalculateSprintTaskCounts(
  sprints: SprintWithStatus[],
  supabase: SupabaseClient
): Promise<Record<string, SprintTaskCounts>> {
  const result: Record<string, SprintTaskCounts> = {};

  // Separate by status
  const activeSprints = sprints.filter(
    (s) => s.status === "active" || s.status === "planning"
  );
  const completedSprints = sprints.filter(
    (s) => s.status === "completed" || s.status === "cancelled"
  );

  // Get counts for active sprints from current tasks
  if (activeSprints.length > 0) {
    const activeIds = activeSprints.map((s) => s.id);
    const { data: taskCounts, error } = await supabase
      .from("tasks")
      .select("sprint_id, status")
      .in("sprint_id", activeIds)
      .is("archived_at", null);

    if (error) {
      console.error("Error fetching task counts:", error);
    }

    // Initialize counts
    activeIds.forEach((id) => {
      result[id] = { total: 0, completed: 0 };
    });

    // Accumulate counts
    taskCounts?.forEach((task) => {
      if (!task.sprint_id) return;
      result[task.sprint_id].total++;
      if (task.status === "done") {
        result[task.sprint_id].completed++;
      }
    });
  }

  // Get counts for completed sprints from historical data
  if (completedSprints.length > 0) {
    const completedIds = completedSprints.map((s) => s.id);
    const { data: historyData, error } = await supabase
      .from("task_sprint_history")
      .select("sprint_id, leave_reason, status_on_leave, task:tasks(status)")
      .in("sprint_id", completedIds);

    if (error) {
      console.error("Error fetching historical task counts:", error);
    }

    // Initialize counts
    completedIds.forEach((id) => {
      result[id] = { total: 0, completed: 0 };
    });

    // Accumulate counts using historical data
    historyData?.forEach((entry) => {
      if (!entry.sprint_id) return;
      result[entry.sprint_id].total++;

      if (wasCompletedInSprint(entry)) {
        result[entry.sprint_id].completed++;
      }
    });
  }

  return result;
}

/**
 * Calculate current task counts for an active/planning sprint.
 */
async function calculateCurrentTaskCounts(
  sprintId: string,
  supabase: SupabaseClient
): Promise<SprintTaskCounts> {
  const { data: tasks, error } = await supabase
    .from("tasks")
    .select("status")
    .eq("sprint_id", sprintId)
    .is("archived_at", null);

  if (error) {
    console.error("Error fetching task counts:", error);
    return { total: 0, completed: 0 };
  }

  const total = tasks?.length || 0;
  const completed = tasks?.filter((t) => t.status === "done").length || 0;

  return { total, completed };
}

/**
 * Calculate historical task counts for a completed/cancelled sprint.
 */
async function calculateHistoricalTaskCounts(
  sprintId: string,
  supabase: SupabaseClient
): Promise<SprintTaskCounts> {
  const { data: historyData, error } = await supabase
    .from("task_sprint_history")
    .select("leave_reason, status_on_leave, task:tasks(status)")
    .eq("sprint_id", sprintId);

  if (error) {
    console.error("Error fetching historical task counts:", error);
    return { total: 0, completed: 0 };
  }

  const total = historyData?.length || 0;
  const completed = historyData?.filter(wasCompletedInSprint).length || 0;

  return { total, completed };
}

/**
 * Determine if a historical entry represents a task completed in the sprint.
 * A task is considered completed if:
 * - leave_reason is "completed", OR
 * - status_on_leave is "done", OR
 * - current task status is "done" (task was completed during this sprint)
 */
function wasCompletedInSprint(entry: {
  leave_reason: string | null;
  status_on_leave: string | null;
  task: unknown;
}): boolean {
  // Check explicit completion markers
  if (entry.leave_reason === "completed") return true;
  if (entry.status_on_leave === "done") return true;

  // Check current task status (for tasks completed but moved)
  // Supabase returns array for joins
  const taskData = entry.task;
  const task = Array.isArray(taskData) ? taskData[0] : taskData;
  const currentStatus = (task as { status: string } | null)?.status;

  return currentStatus === "done";
}

/**
 * Calculate completion percentage.
 */
export function calculateCompletionRate(counts: SprintTaskCounts): number {
  if (counts.total === 0) return 0;
  return Math.round((counts.completed / counts.total) * 100);
}
