// Period types and utility functions - can be used in client components

export type PeriodType = "annual" | "quarter" | "month" | "custom" | "ongoing";
export type PeriodStatus = "active" | "completed" | "archived";

export interface Period {
  id: string;
  org_id: string;
  name: string;
  type: PeriodType;
  start_date: string | null;
  end_date: string | null;
  status: string;
  goals: string | null;
  parent_period_id: string | null;
  parent_period?: { id: string; name: string } | null;
  created_at: string;
  updated_at: string;
  company_kr_count?: number;
  team_kr_count?: number;
}

export interface CreatePeriodInput {
  name: string;
  type: PeriodType;
  start_date?: string;
  end_date?: string;
  status?: string;
  goals?: string;
  parent_period_id?: string;
}

export interface UpdatePeriodInput {
  name?: string;
  type?: PeriodType;
  start_date?: string | null;
  end_date?: string | null;
  status?: string;
  goals?: string | null;
  parent_period_id?: string | null;
}

export function calculatePeriodProgress(
  startDate: string | null,
  endDate: string | null
): number {
  if (!startDate || !endDate) return 0;

  const start = new Date(startDate).getTime();
  const end = new Date(endDate).getTime();
  const now = Date.now();

  if (now < start) return 0;
  if (now > end) return 100;

  const total = end - start;
  const elapsed = now - start;
  return Math.round((elapsed / total) * 100);
}

export function getPeriodStatusLabel(
  status: string,
  startDate: string | null,
  endDate: string | null
): string {
  if (!startDate || !endDate) {
    return status === "active" ? "Ongoing" : status;
  }

  const now = new Date();
  const start = new Date(startDate);
  const end = new Date(endDate);

  if (now < start) return "Upcoming";
  if (now > end) return "Completed";
  return "Active";
}
