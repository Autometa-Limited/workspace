// OKR Type Definitions

export interface LinkedTask {
  id: string;
  title: string;
  status: string;
  priority: string;
  due_date?: string | null;
  assignee?: { id?: string; name: string } | null;
}

export interface KeyResult {
  id: string;
  title: string;
  notes: string | null;
  owner_id: string | null;
  owner?: { name: string } | null;
  period_id: string | null;
  target_value: number;
  current_value: number;
  start_value: number;
  unit: string | null;
  status: string;
  due_date: string | null;
  tasks?: LinkedTask[];
}

export interface CompanyOKR {
  id: string;
  org_id: string;
  objective: string;
  description: string | null;
  owner_id: string | null;
  owner?: { name: string } | null;
  period_id: string | null;
  status: string;
  progress_percent: number;
  display_order?: number | null;
  closing_remarks: string | null;
  closed_at: string | null;
  created_at: string;
  key_results: KeyResult[];
}

export interface TeamOKR {
  id: string;
  org_id: string;
  team_id: string;
  team?: { id?: string; name: string } | null;
  parent_okr_id: string | null;
  parent_okr?: { id: string; objective: string } | null;
  objective: string;
  description: string | null;
  owner_id: string | null;
  owner?: { name: string } | null;
  period_id: string | null;
  status: string;
  progress_percent: number;
  display_order?: number | null;
  closing_remarks: string | null;
  closed_at: string | null;
  created_at: string;
  key_results: KeyResult[];
}

// Input types for creating/updating OKRs
export interface CreateCompanyOKRInput {
  objective: string;
  description?: string | null;
  owner_id?: string | null;
  period_id?: string | null;
  status?: string;
}

export interface CreateTeamOKRInput {
  team_id: string;
  objective: string;
  description?: string | null;
  owner_id?: string | null;
  period_id?: string | null;
  parent_okr_id?: string | null;
  status?: string;
}

export interface UpdateCompanyOKRInput {
  objective?: string;
  description?: string | null;
  owner_id?: string | null;
  period_id?: string | null;
  status?: string;
  progress_percent?: number;
  display_order?: number | null;
  closing_remarks?: string | null;
  closed_at?: string | null;
}

export interface UpdateTeamOKRInput {
  objective?: string;
  description?: string | null;
  owner_id?: string | null;
  team_id?: string;
  parent_okr_id?: string | null;
  period_id?: string | null;
  status?: string;
  progress_percent?: number;
  display_order?: number | null;
  closing_remarks?: string | null;
  closed_at?: string | null;
}

export interface CloseOKRInput {
  closing_remarks?: string | null;
}

// Key Result input types
export interface AddKeyResultInput {
  title: string;
  notes?: string | null;
  target_value?: number;
  current_value?: number;
  start_value?: number;
  unit?: string | null;
  owner_id?: string | null;
  due_date?: string | null;
  period_id?: string | null;
}

export interface UpdateKeyResultInput {
  title?: string;
  notes?: string | null;
  target_value?: number;
  current_value?: number;
  start_value?: number;
  unit?: string | null;
  owner_id?: string | null;
  due_date?: string | null;
  period_id?: string | null;
  status?: string;
}

// Summary types for listings (without full relations)
export interface CompanyOKRSummary {
  id: string;
  objective: string;
  description: string | null;
  status: string;
  progress_percent: number;
  progress?: number; // Calculated progress
  key_results: Array<{
    id: string;
    title: string;
    target_value: number;
    current_value: number;
    unit: string | null;
    period_id: string | null;
  }>;
}

export interface TeamOKRSummary {
  id: string;
  objective: string;
  description: string | null;
  team_id: string;
  status: string;
  progress_percent: number;
  progress?: number; // Calculated progress
  team?: { id: string; name: string } | null;
  key_results: Array<{
    id: string;
    title: string;
    target_value: number;
    current_value: number;
    unit: string | null;
    // Populated by listTeamOKRsCore / listCompanyOKRsCore when KRs have linked tasks.
    total_tasks?: number;
    done_tasks?: number;
    progress?: number;
  }>;
}

/**
 * OKR status helpers for the OKRs view.
 *
 * The Active tab shows running/in-progress OKRs (sorted so running ones sit at
 * the top); the Documentation & Records tab archives terminal ones. "Closed"
 * for display means both `closed` and `frozen` — a frozen OKR is paused/locked,
 * not actively worked, so it belongs in Records, not mixed into the running list.
 */

// Terminal/inactive statuses — hidden from the active list, shown in Records.
export function isClosedOkrStatus(status: string | null | undefined): boolean {
  return status === "closed" || status === "frozen";
}

// Sort rank for the active OKR list. Lower sorts higher (closer to the top):
// running statuses first, then planning/draft. Used with a stable sort so the
// existing display_order is preserved within each rank.
const ACTIVE_SORT_RANK: Record<string, number> = {
  active: 0,
  on_track: 0,
  at_risk: 1,
  behind: 1,
  draft: 2,
};

export function activeOkrSortRank(status: string | null | undefined): number {
  return ACTIVE_SORT_RANK[status ?? ""] ?? 3;
}

// Comparator: running OKRs to the top, preserving prior order within a rank.
export function byRunningFirst<T extends { status?: string | null }>(
  a: T,
  b: T,
): number {
  return activeOkrSortRank(a.status) - activeOkrSortRank(b.status);
}
