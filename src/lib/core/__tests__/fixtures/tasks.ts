/**
 * Task Test Fixtures
 *
 * Factory functions for creating task test data.
 */

import type { Task, TaskWithRelations } from "@/lib/types/tasks";

let taskCounter = 0;

/**
 * Reset counter between test suites
 */
export function resetTaskCounter(): void {
  taskCounter = 0;
}

/**
 * Create a basic task with sensible defaults
 */
export function createTask(overrides: Partial<Task> = {}): Task {
  taskCounter++;
  const now = new Date().toISOString();

  return {
    id: `task-${taskCounter}`,
    org_id: "org-test-123",
    team_id: "team-test-123",
    title: `Test Task ${taskCounter}`,
    description: null,
    status: "backlog",
    priority: "p2",
    assignee_id: null,
    sprint_id: null,
    team_kr_id: null,
    company_kr_id: null,
    due_date: null,
    start_date: null,
    estimated_hours: null,
    actual_hours: null,
    story_points: null,
    completed_at: null,
    created_by: "person-creator",
    parent_task_id: null,
    pipeline_stage_id: null,
    pipeline_id: null,
    tags: null,
    created_at: now,
    updated_at: now,
    ...overrides,
  };
}

/**
 * Create a task with relations populated
 */
export function createTaskWithRelations(
  overrides: Partial<TaskWithRelations> = {},
): TaskWithRelations {
  const base = createTask(overrides);

  return {
    ...base,
    assignee: overrides.assignee ?? null,
    sprint: overrides.sprint ?? null,
    team_kr: overrides.team_kr ?? null,
    ...overrides,
  };
}

/**
 * Create multiple tasks
 */
export function createTasks(
  count: number,
  overrides: Partial<Task> = {},
): Task[] {
  return Array.from({ length: count }, () => createTask(overrides));
}

/**
 * Create task in specific status
 */
export function createTaskInStatus(
  status: "backlog" | "todo" | "in_progress" | "in_review" | "blocked" | "done",
  overrides: Partial<Task> = {},
): Task {
  return createTask({
    status,
    completed_at: status === "done" ? new Date().toISOString() : null,
    ...overrides,
  });
}

/**
 * Create task assigned to specific person
 */
export function createAssignedTask(
  assigneeId: string,
  overrides: Partial<Task> = {},
): Task {
  return createTask({
    assignee_id: assigneeId,
    ...overrides,
  });
}

/**
 * Create task in specific sprint
 */
export function createSprintTask(
  sprintId: string,
  overrides: Partial<Task> = {},
): Task {
  return createTask({
    sprint_id: sprintId,
    ...overrides,
  });
}

/**
 * Create task with relations for team filtering tests
 */
export function createTaskInTeam(teamId: string): TaskWithRelations {
  return createTaskWithRelations({
    team_id: teamId,
    sprint: {
      id: `sprint-${teamId}`,
      name: "Sprint 1",
    },
  });
}
