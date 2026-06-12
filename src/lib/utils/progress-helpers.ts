/**
 * Shared progress calculation and status utilities
 */

export type ProgressStatus = "on_track" | "at_risk" | "behind" | "no_data";
export type ProgressDirection = "higher_is_better" | "lower_is_better" | "target_is_best";

/**
 * Calculate progress percentage based on current and target values
 */
export function calculateProgress(
  current: number | null,
  target: number,
  direction: ProgressDirection = "higher_is_better"
): number {
  if (current === null || target === 0) return 0;

  if (direction === "higher_is_better") {
    return Math.min(100, Math.max(0, Math.round((current / target) * 100)));
  }

  if (direction === "lower_is_better") {
    if (current <= target) return 100;
    // Inverse progress - being 2x over target = 0%
    return Math.max(0, Math.round((1 - (current - target) / target) * 100));
  }

  // target_is_best - how close to target
  const diff = Math.abs(current - target);
  const maxDiff = target * 0.5; // 50% deviation = 0%
  return Math.max(0, Math.round((1 - diff / maxDiff) * 100));
}

/**
 * Get status based on progress percentage
 * Default thresholds: on_track >= 90%, at_risk >= 60%, behind < 60%
 */
export function getProgressStatus(
  progress: number | null,
  thresholds?: { onTrack?: number; atRisk?: number }
): ProgressStatus {
  if (progress === null) return "no_data";

  const onTrackThreshold = thresholds?.onTrack ?? 90;
  const atRiskThreshold = thresholds?.atRisk ?? 60;

  if (progress >= onTrackThreshold) return "on_track";
  if (progress >= atRiskThreshold) return "at_risk";
  return "behind";
}

/**
 * Get Tailwind color class for a status
 */
export function getStatusColor(status: ProgressStatus): string {
  switch (status) {
    case "on_track":
      return "text-green-600";
    case "at_risk":
      return "text-amber-600";
    case "behind":
      return "text-red-600";
    case "no_data":
    default:
      return "text-muted-foreground";
  }
}

/**
 * Get Tailwind background color class for a status (for progress bars)
 */
export function getStatusBgColor(status: ProgressStatus): string {
  switch (status) {
    case "on_track":
      return "bg-green-500";
    case "at_risk":
      return "bg-amber-500";
    case "behind":
      return "bg-red-500";
    case "no_data":
    default:
      return "bg-gray-300";
  }
}

/**
 * Get human-readable label for a status
 */
export function getStatusLabel(status: ProgressStatus): string {
  switch (status) {
    case "on_track":
      return "On Track";
    case "at_risk":
      return "At Risk";
    case "behind":
      return "Behind";
    case "no_data":
    default:
      return "No Data";
  }
}

/**
 * Calculate progress for a Key Result
 */
export function calculateKRProgress(
  current: number,
  target: number,
  start: number = 0
): number {
  if (target === start) return current >= target ? 100 : 0;
  const progress = ((current - start) / (target - start)) * 100;
  return Math.min(100, Math.max(0, Math.round(progress)));
}

/**
 * Get KR status info with color and label
 */
export function getKRStatusInfo(progress: number): {
  status: ProgressStatus;
  color: string;
  bgColor: string;
  label: string;
} {
  const status = getProgressStatus(progress);
  return {
    status,
    color: getStatusColor(status),
    bgColor: getStatusBgColor(status),
    label: getStatusLabel(status),
  };
}

/**
 * Format a number for display
 */
export function formatNumber(value: number, decimals: number = 0): string {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

/**
 * Format a value with unit
 */
export function formatValueWithUnit(value: number | null, unit: string | null): string {
  if (value === null) return "—";

  const formatted = formatNumber(value, 2);

  if (!unit) return formatted;

  // Handle currency units
  if (unit === "$" || unit === "USD") return `$${formatted}`;
  if (unit === "£" || unit === "GBP") return `£${formatted}`;
  if (unit === "€" || unit === "EUR") return `€${formatted}`;
  if (unit === "%") return `${formatted}%`;

  return `${formatted} ${unit}`;
}

/**
 * Calculate KR progress from linked tasks
 * Progress = (done tasks / total tasks) * 100
 */
export function calculateKRProgressFromTasks(
  tasks: Array<{ status: string }> | null | undefined
): { progress: number; done: number; total: number } {
  if (!tasks || tasks.length === 0) {
    return { progress: 0, done: 0, total: 0 };
  }

  const total = tasks.length;
  const done = tasks.filter((t) => t.status === "done").length;
  const progress = Math.round((done / total) * 100);

  return { progress, done, total };
}

/**
 * Calculate OKR progress from its Key Results
 * Uses task-based progress when tasks exist, falls back to current_value/target_value
 * OKR progress = average of all KRs' progress
 */
export function calculateOKRProgressFromKRs(
  keyResults: Array<{
    tasks?: Array<{ status: string }> | null;
    current_value?: number;
    target_value?: number;
    start_value?: number;
  }> | null | undefined
): number {
  if (!keyResults || keyResults.length === 0) {
    return 0;
  }

  const krProgresses = keyResults.map((kr) => {
    const hasTasks = kr.tasks && kr.tasks.length > 0;
    if (hasTasks) {
      return calculateKRProgressFromTasks(kr.tasks).progress;
    }
    // Fall back to value-based progress
    return calculateKRProgress(
      kr.current_value ?? 0,
      kr.target_value ?? 0,
      kr.start_value ?? 0
    );
  });

  const totalProgress = krProgresses.reduce((sum, p) => sum + p, 0);
  return Math.round(totalProgress / keyResults.length);
}
