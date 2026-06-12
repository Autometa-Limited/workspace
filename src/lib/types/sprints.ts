// Sprint-related type definitions

export type SprintStatus = 'planning' | 'active' | 'completed' | 'cancelled';

export interface Sprint {
  id: string;
  org_id: string;
  team_id: string;
  number: number | null;
  name: string | null;
  start_date: string;
  end_date: string;
  goals: string | null;
  status: SprintStatus;
  created_at: string;
  updated_at: string;
}

export interface SprintWithRelations extends Sprint {
  team?: {
    id: string;
    name: string;
    slug: string;
  } | null;
  task_count?: number;
  completed_task_count?: number;
}

// Extended type for Backlog page with tasks and status counts
export interface StatusCounts {
  backlog: number;
  todo: number;
  in_progress: number;
  blocked: number;
  in_review: number;
  done: number;
}

export interface SprintWithTasks extends SprintWithRelations {
  tasks: unknown[]; // TaskWithRelations[] - using unknown to avoid circular import
  status_counts: StatusCounts;
}

export const SPRINT_STATUS_CONFIG: Record<SprintStatus, { label: string; color: string; borderColor: string }> = {
  planning: {
    label: 'Planning',
    color: 'bg-amber-500 text-white dark:bg-amber-600 dark:text-white',
    borderColor: 'border-amber-400 dark:border-amber-500'
  },
  active: {
    label: 'Active',
    color: 'bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-300',
    borderColor: 'border-blue-400 dark:border-blue-500'
  },
  completed: {
    label: 'Completed',
    color: 'bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-300',
    borderColor: 'border-green-400 dark:border-green-500'
  },
  cancelled: {
    label: 'Cancelled',
    color: 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-500',
    borderColor: 'border-gray-300 dark:border-gray-600'
  },
};

export function getSprintProgress(sprint: SprintWithRelations): number {
  if (!sprint.task_count || sprint.task_count === 0) return 0;
  return Math.round(((sprint.completed_task_count || 0) / sprint.task_count) * 100);
}

export function getSprintTimeProgress(sprint: Sprint): {
  percent: number;
  daysRemaining: number;
  totalDays: number;
  isOverdue: boolean;
} {
  const start = new Date(sprint.start_date);
  const end = new Date(sprint.end_date);
  const now = new Date();

  const totalDays = Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
  const elapsed = Math.ceil((now.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
  const daysRemaining = Math.ceil((end.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));

  const percent = Math.min(100, Math.max(0, Math.round((elapsed / totalDays) * 100)));

  return {
    percent,
    daysRemaining,
    totalDays,
    isOverdue: daysRemaining < 0,
  };
}
