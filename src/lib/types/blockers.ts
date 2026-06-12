// Blocker-related type definitions

export type BlockerStatus = "open" | "in_progress" | "resolved" | "cancelled";
export type BlockerPriority = "critical" | "high" | "medium" | "low";

export interface Blocker {
  id: string;
  org_id: string;
  title: string;
  description: string | null;
  status: BlockerStatus;
  priority: BlockerPriority;
  reporter_id: string | null;
  owner_id: string | null;
  blocked_team_id: string | null;
  blocking_team_id: string | null;
  blocking_person_id: string | null;
  impacted_company_okr_id: string | null;
  impacted_team_okr_id: string | null;
  impacted_company_kr_id: string | null;
  impacted_team_kr_id: string | null;
  target_resolution_date: string | null;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
  resolution_notes: string | null;
  // Task link
  task_id: string | null;
  previous_task_status: string | null;
}

export interface BlockerWithRelations extends Blocker {
  reporter?: { id: string; name: string } | null;
  owner?: { id: string; name: string } | null;
  blocked_team?: { id: string; name: string } | null;
  blocking_team?: { id: string; name: string } | null;
  blocking_person?: { id: string; name: string } | null;
  task?: { id: string; title: string } | null;
  // Populated by getBlockerByIdCore — task referenced via task_id, resolved
  // into a 1-element array (or empty if no task linked).
  linked_tasks?: Array<{ id: string; title: string; status?: string }>;
}

export const BLOCKER_STATUS_CONFIG: Record<
  BlockerStatus,
  { label: string; color: string }
> = {
  open: {
    label: "Open",
    color: "bg-destructive/15 text-destructive",
  },
  in_progress: {
    label: "In Progress",
    color: "bg-warning/15 text-warning",
  },
  resolved: {
    label: "Resolved",
    color: "bg-success/15 text-success",
  },
  cancelled: {
    label: "Cancelled",
    color: "bg-muted text-muted-foreground/60",
  },
};

export const BLOCKER_PRIORITY_CONFIG: Record<
  BlockerPriority,
  { label: string; color: string; dotColor: string }
> = {
  critical: {
    label: "Critical",
    color:
      "bg-red-100 text-red-700 border-red-200 dark:bg-red-900 dark:text-red-300",
    dotColor: "bg-red-500",
  },
  high: {
    label: "High",
    color:
      "bg-orange-100 text-orange-700 border-orange-200 dark:bg-orange-900 dark:text-orange-300",
    dotColor: "bg-orange-500",
  },
  medium: {
    label: "Medium",
    color:
      "bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-900 dark:text-amber-300",
    dotColor: "bg-amber-500",
  },
  low: {
    label: "Low",
    color:
      "bg-gray-100 text-gray-600 border-gray-200 dark:bg-gray-800 dark:text-gray-400",
    dotColor: "bg-gray-400",
  },
};

export function getBlockerAge(createdAt: string): {
  days: number;
  label: string;
} {
  const created = new Date(createdAt);
  const now = new Date();
  const days = Math.floor(
    (now.getTime() - created.getTime()) / (1000 * 60 * 60 * 24),
  );

  if (days === 0) return { days, label: "Today" };
  if (days === 1) return { days, label: "1 day" };
  return { days, label: `${days} days` };
}

export function getResolutionDeadline(targetDate: string | null): {
  daysRemaining: number;
  isOverdue: boolean;
  label: string;
} | null {
  if (!targetDate) return null;

  const target = new Date(targetDate);
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const daysRemaining = Math.ceil(
    (target.getTime() - now.getTime()) / (1000 * 60 * 60 * 24),
  );

  if (daysRemaining < 0) {
    return {
      daysRemaining,
      isOverdue: true,
      label: `${Math.abs(daysRemaining)}d overdue`,
    };
  }
  if (daysRemaining === 0) {
    return { daysRemaining, isOverdue: false, label: "Due today" };
  }
  if (daysRemaining === 1) {
    return { daysRemaining, isOverdue: false, label: "Due tomorrow" };
  }
  return {
    daysRemaining,
    isOverdue: false,
    label: `${daysRemaining}d remaining`,
  };
}
