/**
 * Shared date formatting utilities
 */

/**
 * Format a date string in various formats
 */
export function formatDate(
  date: string | Date,
  format: "short" | "long" | "relative" | "iso" = "short"
): string {
  const d = typeof date === "string" ? new Date(date) : date;

  if (isNaN(d.getTime())) {
    return "Invalid date";
  }

  switch (format) {
    case "short":
      return d.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
      });
    case "long":
      return d.toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric",
      });
    case "relative":
      return getRelativeDate(d);
    case "iso":
      return d.toISOString().split("T")[0];
    default:
      return d.toLocaleDateString();
  }
}

/**
 * Format a date range (e.g., "Jan 1 - Jan 15" or "Jan 1 - Feb 15, 2024")
 */
export function formatDateRange(start: string | Date, end: string | Date): string {
  const startDate = typeof start === "string" ? new Date(start) : start;
  const endDate = typeof end === "string" ? new Date(end) : end;

  const sameYear = startDate.getFullYear() === endDate.getFullYear();
  const sameMonth = sameYear && startDate.getMonth() === endDate.getMonth();

  if (sameMonth) {
    return `${startDate.toLocaleDateString("en-US", { month: "short", day: "numeric" })} - ${endDate.getDate()}`;
  }

  if (sameYear) {
    return `${startDate.toLocaleDateString("en-US", { month: "short", day: "numeric" })} - ${endDate.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`;
  }

  return `${formatDate(startDate, "long")} - ${formatDate(endDate, "long")}`;
}

/**
 * Get a relative date string (Today, Yesterday, 3 days ago, etc.)
 */
export function getRelativeDate(date: string | Date): string {
  const d = typeof date === "string" ? new Date(date) : date;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const target = new Date(d.getFullYear(), d.getMonth(), d.getDate());

  const diffTime = today.getTime() - target.getTime();
  const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));

  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  if (diffDays === -1) return "Tomorrow";
  if (diffDays > 1 && diffDays <= 7) return `${diffDays}d ago`;
  if (diffDays < -1 && diffDays >= -7) return `In ${Math.abs(diffDays)}d`;

  return formatDate(d, "short");
}

/**
 * Calculate days until a date and return info for display
 */
export function getDaysUntil(date: string | Date): {
  days: number;
  label: string;
  isOverdue: boolean;
  color: string;
} {
  const target = typeof date === "string" ? new Date(date) : date;
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  target.setHours(0, 0, 0, 0);

  const diffTime = target.getTime() - now.getTime();
  const days = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

  if (days < 0) {
    return {
      days,
      label: `${Math.abs(days)}d overdue`,
      isOverdue: true,
      color: "text-red-500",
    };
  }

  if (days === 0) {
    return {
      days,
      label: "Due today",
      isOverdue: false,
      color: "text-amber-500",
    };
  }

  if (days === 1) {
    return {
      days,
      label: "Due tomorrow",
      isOverdue: false,
      color: "text-amber-500",
    };
  }

  if (days <= 3) {
    return {
      days,
      label: `${days}d remaining`,
      isOverdue: false,
      color: "text-amber-500",
    };
  }

  return {
    days,
    label: `${days}d remaining`,
    isOverdue: false,
    color: "text-muted-foreground",
  };
}

/**
 * Check if a date is overdue
 */
export function isOverdue(date: string | Date): boolean {
  const target = typeof date === "string" ? new Date(date) : date;
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  target.setHours(0, 0, 0, 0);
  return target.getTime() < now.getTime();
}

/**
 * Get the number of days since a date (for age calculations)
 */
export function getDaysSince(date: string | Date): {
  days: number;
  label: string;
} {
  const target = typeof date === "string" ? new Date(date) : date;
  const now = new Date();
  const days = Math.floor((now.getTime() - target.getTime()) / (1000 * 60 * 60 * 24));

  if (days === 0) return { days, label: "Today" };
  if (days === 1) return { days, label: "1 day" };
  return { days, label: `${days} days` };
}

/**
 * Get today's date as ISO string (YYYY-MM-DD)
 */
export function getTodayISO(): string {
  return new Date().toISOString().split("T")[0];
}
