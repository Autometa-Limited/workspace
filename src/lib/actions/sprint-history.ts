"use server";

import { createAdminClient } from "@/lib/supabase/server";
import { getEffectiveOrgId } from "./organizations";
import { TaskStatus } from "@/lib/types/tasks";
import {
  TaskSprintHistoryEntry,
  LeaveReason,
  TaskWithSprintCount,
  HistoricalSprintTask,
} from "@/lib/types/sprint-history";

/**
 * Record a task entering a sprint
 */
export async function recordSprintEntry(
  taskId: string,
  sprintId: string,
  status: TaskStatus,
): Promise<void> {
  const supabase = await createAdminClient();
  const orgId = await getEffectiveOrgId();

  if (!orgId) return;

  await supabase.from("task_sprint_history").insert({
    org_id: orgId,
    task_id: taskId,
    sprint_id: sprintId,
    status_on_enter: status,
    entered_at: new Date().toISOString(),
  });
}

/**
 * Record a task leaving a sprint
 */
export async function recordSprintLeave(
  taskId: string,
  sprintId: string,
  status: TaskStatus,
  reason: LeaveReason,
  movedToSprintId?: string | null,
): Promise<void> {
  const supabase = await createAdminClient();

  // Find the active (not left) history entry for this task-sprint combination
  const { data: entry } = await supabase
    .from("task_sprint_history")
    .select("id")
    .eq("task_id", taskId)
    .eq("sprint_id", sprintId)
    .is("left_at", null)
    .maybeSingle();

  if (entry) {
    // Update existing entry
    await supabase
      .from("task_sprint_history")
      .update({
        left_at: new Date().toISOString(),
        status_on_leave: status,
        leave_reason: reason,
        moved_to_sprint_id: movedToSprintId || null,
      })
      .eq("id", entry.id);
  }
}

/**
 * Get full sprint history for a task
 */
export async function getTaskSprintHistory(
  taskId: string,
): Promise<TaskSprintHistoryEntry[]> {
  const supabase = await createAdminClient();

  // Fetch history without sprint join to avoid FK ambiguity
  const { data, error } = await supabase
    .from("task_sprint_history")
    .select(
      `
      id,
      task_id,
      sprint_id,
      entered_at,
      left_at,
      status_on_enter,
      status_on_leave,
      leave_reason,
      moved_to_sprint_id
    `,
    )
    .eq("task_id", taskId)
    .order("entered_at", { ascending: true });

  if (error || !data) return [];

  // Fetch sprint details separately to avoid FK ambiguity
  const results: TaskSprintHistoryEntry[] = [];
  for (const entry of data) {
    let sprint: TaskSprintHistoryEntry["sprint"] = null;
    if (entry.sprint_id) {
      const { data: sprintData } = await supabase
        .from("sprints")
        .select("id, name, number, status, start_date, end_date")
        .eq("id", entry.sprint_id)
        .single();
      sprint = sprintData;
    }
    results.push({
      ...entry,
      sprint,
    });
  }

  return results;
}

/**
 * Count how many sprints a task has been in
 */
export async function getTaskSprintCount(taskId: string): Promise<number> {
  const supabase = await createAdminClient();

  const { count, error } = await supabase
    .from("task_sprint_history")
    .select("id", { count: "exact", head: true })
    .eq("task_id", taskId);

  if (error) return 0;
  return count || 0;
}

/**
 * Get incomplete tasks in a sprint with their bounce count
 */
export async function getIncompleteTasksWithHistory(
  sprintId: string,
): Promise<TaskWithSprintCount[]> {
  const supabase = await createAdminClient();

  // Get incomplete tasks in this sprint
  const { data: tasks, error } = await supabase
    .from("tasks")
    .select("id, title, status")
    .eq("sprint_id", sprintId)
    .not("status", "in", '("done","cancelled")');

  if (error || !tasks) return [];

  // Get sprint count for each task
  const tasksWithCount: TaskWithSprintCount[] = [];

  for (const task of tasks) {
    const count = await getTaskSprintCount(task.id);
    tasksWithCount.push({
      id: task.id,
      title: task.title,
      status: task.status as TaskStatus,
      sprint_count: count,
    });
  }

  return tasksWithCount;
}

/**
 * Get available target sprints for moving tasks (active or planning)
 */
export async function getAvailableTargetSprints(
  teamId: string,
  excludeSprintId: string,
): Promise<{ id: string; name: string; status: string }[]> {
  const supabase = await createAdminClient();
  const orgId = await getEffectiveOrgId();

  if (!orgId) return [];

  const { data, error } = await supabase
    .from("sprints")
    .select("id, name, status")
    .eq("org_id", orgId)
    .eq("team_id", teamId)
    .is("archived_at", null)
    .in("status", ["active", "planning"])
    .neq("id", excludeSprintId)
    .order("status", { ascending: false }) // active first
    .order("start_date", { ascending: true });

  if (error || !data) return [];
  return data;
}

/**
 * Find the next sprint for auto-move (active first, then earliest planning)
 */
export async function findNextSprint(
  teamId: string,
  excludeSprintId: string,
): Promise<{ id: string; name: string; status: string } | null> {
  const sprints = await getAvailableTargetSprints(teamId, excludeSprintId);
  return sprints.length > 0 ? sprints[0] : null;
}

/**
 * Get all tasks that were ever in a sprint (historical view)
 * Used for viewing completed/cancelled sprints
 */
export async function getHistoricalTasksForSprint(
  sprintId: string,
): Promise<HistoricalSprintTask[]> {
  const supabase = await createAdminClient();

  // Get all history entries for this sprint
  const { data: historyEntries, error: historyError } = await supabase
    .from("task_sprint_history")
    .select("*")
    .eq("sprint_id", sprintId)
    .order("entered_at", { ascending: true });

  if (historyError || !historyEntries || historyEntries.length === 0) {
    return [];
  }

  // Get unique task IDs
  const taskIds = [...new Set(historyEntries.map((h) => h.task_id))];

  // Fetch current task data
  const { data: tasks, error: tasksError } = await supabase
    .from("tasks")
    .select(
      `
      id,
      title,
      status,
      sprint_id,
      priority,
      assignee:people!tasks_assignee_id_fkey(id, name)
    `,
    )
    .in("id", taskIds);

  if (tasksError || !tasks) {
    return [];
  }

  // Create a map of task data
  const taskMap = new Map(tasks.map((t) => [t.id, t]));

  // Get sprint names for moved_to_sprint_id
  const movedToSprintIds = historyEntries
    .filter((h) => h.moved_to_sprint_id)
    .map((h) => h.moved_to_sprint_id as string);

  let sprintMap = new Map<
    string,
    { id: string; name: string | null; number: number | null }
  >();
  if (movedToSprintIds.length > 0) {
    const { data: sprints } = await supabase
      .from("sprints")
      .select("id, name, number")
      .in("id", movedToSprintIds);

    if (sprints) {
      sprintMap = new Map(sprints.map((s) => [s.id, s]));
    }
  }

  // Build the result
  const results: HistoricalSprintTask[] = [];
  for (const entry of historyEntries) {
    const task = taskMap.get(entry.task_id);
    if (!task) continue;

    results.push({
      id: task.id,
      title: task.title,
      status_on_enter: entry.status_on_enter as TaskStatus,
      status_on_leave: entry.status_on_leave as TaskStatus | null,
      leave_reason: entry.leave_reason,
      entered_at: entry.entered_at,
      left_at: entry.left_at,
      moved_to_sprint_id: entry.moved_to_sprint_id,
      moved_to_sprint: entry.moved_to_sprint_id
        ? sprintMap.get(entry.moved_to_sprint_id) || null
        : null,
      current_status: task.status as TaskStatus,
      current_sprint_id: task.sprint_id,
      assignee: task.assignee as unknown as { id: string; name: string } | null,
      priority: task.priority,
    });
  }

  return results;
}

/**
 * Backfill sprint history for tasks that are already in sprints
 * This creates initial history entries for existing task-sprint assignments
 */
export async function backfillSprintHistory(): Promise<{
  created: number;
  skipped: number;
}> {
  const supabase = await createAdminClient();
  const orgId = await getEffectiveOrgId();

  if (!orgId) return { created: 0, skipped: 0 };

  // Get all tasks that have a sprint_id
  const { data: tasks, error } = await supabase
    .from("tasks")
    .select("id, sprint_id, status, created_at")
    .eq("org_id", orgId)
    .not("sprint_id", "is", null);

  if (error || !tasks) return { created: 0, skipped: 0 };

  let created = 0;
  let skipped = 0;

  for (const task of tasks) {
    // Check if this task already has history for this sprint
    const { data: existing } = await supabase
      .from("task_sprint_history")
      .select("id")
      .eq("task_id", task.id)
      .eq("sprint_id", task.sprint_id)
      .maybeSingle();

    if (existing) {
      skipped++;
      continue;
    }

    // Create initial history entry
    await supabase.from("task_sprint_history").insert({
      org_id: orgId,
      task_id: task.id,
      sprint_id: task.sprint_id,
      status_on_enter: task.status,
      entered_at: task.created_at, // Use task creation date as entered_at
    });
    created++;
  }

  return { created, skipped };
}
