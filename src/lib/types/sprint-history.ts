import { TaskStatus } from "./tasks";
import { SprintStatus } from "./sprints";

/**
 * Why a task left a sprint
 */
export type LeaveReason = "completed" | "moved" | "removed" | "sprint_closed";

/**
 * A single entry in a task's sprint history
 */
export interface TaskSprintHistoryEntry {
  id: string;
  task_id: string;
  sprint_id: string | null;
  sprint?: {
    id: string;
    name: string;
    number: number | null;
    status: SprintStatus;
    start_date: string;
    end_date: string;
  } | null;
  entered_at: string;
  left_at: string | null;
  status_on_enter: TaskStatus;
  status_on_leave: TaskStatus | null;
  leave_reason: LeaveReason | null;
  moved_to_sprint_id: string | null;
}

/**
 * Task with sprint count for bouncing detection
 */
export interface TaskWithSprintCount {
  id: string;
  title: string;
  status: TaskStatus;
  sprint_count: number;
}

/**
 * Historical task view for completed/cancelled sprints
 * Shows tasks that were in a sprint with their outcome
 */
export interface HistoricalSprintTask {
  id: string;
  title: string;
  status_on_enter: TaskStatus;
  status_on_leave: TaskStatus | null;
  leave_reason: LeaveReason | null;
  entered_at: string;
  left_at: string | null;
  moved_to_sprint_id: string | null;
  moved_to_sprint?: {
    id: string;
    name: string | null;
    number: number | null;
  } | null;
  // Current task data (may be different from historical)
  current_status: TaskStatus;
  current_sprint_id: string | null;
  assignee?: {
    id: string;
    name: string;
  } | null;
  priority: string;
}

/**
 * Threshold for considering a task as "bouncing" across sprints
 */
export const BOUNCING_TASK_THRESHOLD = 3;

/**
 * Check if a task is bouncing (been in too many sprints)
 */
export function isBouncingTask(sprintCount: number): boolean {
  return sprintCount >= BOUNCING_TASK_THRESHOLD;
}

/**
 * Calculate duration a task was in a sprint (in days)
 */
export function getSprintDuration(entry: TaskSprintHistoryEntry): number | null {
  if (!entry.left_at) return null;
  const entered = new Date(entry.entered_at);
  const left = new Date(entry.left_at);
  const diffMs = left.getTime() - entered.getTime();
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
}

/**
 * Format leave reason for display
 */
export function formatLeaveReason(reason: LeaveReason | null): string {
  if (!reason) return "Unknown";
  const labels: Record<LeaveReason, string> = {
    completed: "Completed",
    moved: "Moved",
    removed: "Removed",
    sprint_closed: "Sprint Closed",
  };
  return labels[reason];
}
