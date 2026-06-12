/**
 * Centralized status and priority color configurations
 * Use these constants to ensure consistent styling across the app
 */

/**
 * Progress status thresholds (percentage-based)
 */
export const PROGRESS_THRESHOLDS = {
  ON_TRACK: 90,
  AT_RISK: 60,
} as const;

/**
 * Generic status colors (used across different features)
 */
export const STATUS_COLORS = {
  success: {
    text: "text-green-600 dark:text-green-400",
    bg: "bg-green-100 dark:bg-green-900",
    border: "border-green-200 dark:border-green-800",
    dot: "bg-green-500",
  },
  warning: {
    text: "text-amber-600 dark:text-amber-400",
    bg: "bg-amber-100 dark:bg-amber-900",
    border: "border-amber-200 dark:border-amber-800",
    dot: "bg-amber-500",
  },
  danger: {
    text: "text-red-600 dark:text-red-400",
    bg: "bg-red-100 dark:bg-red-900",
    border: "border-red-200 dark:border-red-800",
    dot: "bg-red-500",
  },
  neutral: {
    text: "text-gray-600 dark:text-gray-400",
    bg: "bg-gray-100 dark:bg-gray-800",
    border: "border-gray-200 dark:border-gray-700",
    dot: "bg-gray-400",
  },
  info: {
    text: "text-blue-600 dark:text-blue-400",
    bg: "bg-blue-100 dark:bg-blue-900",
    border: "border-blue-200 dark:border-blue-800",
    dot: "bg-blue-500",
  },
  purple: {
    text: "text-purple-600 dark:text-purple-400",
    bg: "bg-purple-100 dark:bg-purple-900",
    border: "border-purple-200 dark:border-purple-800",
    dot: "bg-purple-500",
  },
} as const;

/**
 * Progress status to color mapping
 */
export const PROGRESS_STATUS_COLORS = {
  on_track: STATUS_COLORS.success,
  at_risk: STATUS_COLORS.warning,
  behind: STATUS_COLORS.danger,
  no_data: STATUS_COLORS.neutral,
} as const;

/**
 * Task priority levels and their colors
 */
export const TASK_PRIORITY_COLORS = {
  p0: STATUS_COLORS.danger,
  p1: {
    text: "text-orange-600 dark:text-orange-400",
    bg: "bg-orange-100 dark:bg-orange-900",
    border: "border-orange-200 dark:border-orange-800",
    dot: "bg-orange-500",
  },
  p2: STATUS_COLORS.warning,
  p3: STATUS_COLORS.neutral,
} as const;

/**
 * Blocker priority levels and their colors
 */
export const BLOCKER_PRIORITY_COLORS = {
  critical: STATUS_COLORS.danger,
  high: {
    text: "text-orange-600 dark:text-orange-400",
    bg: "bg-orange-100 dark:bg-orange-900",
    border: "border-orange-200 dark:border-orange-800",
    dot: "bg-orange-500",
  },
  medium: STATUS_COLORS.warning,
  low: STATUS_COLORS.neutral,
} as const;

/**
 * OKR status badge background colors
 */
export const OKR_STATUS_COLORS = {
  draft: "!bg-gray-500 dark:!bg-gray-600 !text-white",
  active: "!bg-blue-500 dark:!bg-blue-600 !text-white",
  on_track: "!bg-blue-500 dark:!bg-blue-600 !text-white",
  at_risk: "!bg-amber-500 dark:!bg-amber-600 !text-white",
  behind: "!bg-red-500 dark:!bg-red-600 !text-white",
  completed: "!bg-green-500 dark:!bg-green-600 !text-white",
  achieved: "!bg-green-500 dark:!bg-green-600 !text-white",
  cancelled: "!bg-gray-400 dark:!bg-gray-500 !text-white",
  closed: "!bg-slate-700 dark:!bg-slate-400 !text-white dark:!text-slate-900",
  frozen: "!bg-sky-600 dark:!bg-sky-400 !text-white dark:!text-sky-950",
} as const;

/**
 * Get color classes for a progress status
 */
export function getProgressColorClasses(
  status: keyof typeof PROGRESS_STATUS_COLORS,
) {
  return PROGRESS_STATUS_COLORS[status];
}

/**
 * Get color classes for a task priority
 */
export function getTaskPriorityColorClasses(
  priority: keyof typeof TASK_PRIORITY_COLORS,
) {
  return TASK_PRIORITY_COLORS[priority];
}

/**
 * Get color classes for a blocker priority
 */
export function getBlockerPriorityColorClasses(
  priority: keyof typeof BLOCKER_PRIORITY_COLORS,
) {
  return BLOCKER_PRIORITY_COLORS[priority];
}

/**
 * Pagination and limit constants
 */
export const PAGINATION = {
  DASHBOARD_COMPANY_OKRS: 3,
  DASHBOARD_TEAM_OKRS: 5,
  DASHBOARD_BLOCKERS: 5,
  KPI_MEASUREMENTS_HISTORY: 30,
  STANDUPS_DATES: 30,
  DEFAULT_PAGE_SIZE: 20,
} as const;
