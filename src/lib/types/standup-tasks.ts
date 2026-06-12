// Standup-Task linking type definitions

import type { TaskStatus, TaskPriority } from "./tasks";

export interface StandupTask {
  id: string;
  standup_id: string;
  task_id: string;
  worked_yesterday: boolean;
  working_today: boolean;
  comment: string | null;
  status_before: TaskStatus | null;
  status_after: TaskStatus | null;
  blocker_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface StandupTaskWithRelations extends StandupTask {
  task: {
    id: string;
    title: string;
    status: TaskStatus;
    priority: TaskPriority;
    team_id?: string | null;
    sprint?: { id: string; name: string } | null;
  };
  blocker?: {
    id: string;
    title: string;
    status: string;
  } | null;
}

export interface StandupTaskInput {
  task_id: string;
  worked_yesterday: boolean;
  working_today: boolean;
  comment?: string | null;
  new_status?: TaskStatus | null;
  // If new_status is 'blocked', these fields create a blocker
  blocker_title?: string;
  blocker_description?: string;
  blocker_priority?: "critical" | "high" | "medium" | "low";
}

// For the task picker dropdown
export interface AssignedTaskOption {
  id: string;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  sprint_name: string | null;
  sprint_status: string | null;
  team_id: string | null;
}

// New blocker input (standalone, not tied to a task)
export interface StandaloneBlockerInput {
  title: string;
  description?: string | null;
  priority?: "critical" | "high" | "medium" | "low";
}

// ============================================
// KPI-related types for standups
// ============================================

// For the KPI picker dropdown
export interface KpiOption {
  id: string;
  name: string;
  unit: string | null;
  target_value: number;
  frequency: string;
  direction: string;
  team_name: string | null;
}

// Input for recording KPI measurement in standup
export interface StandupKpiInput {
  kpi_id: string;
  value: number;
  notes?: string | null;
}

// Junction table record (standup_kpi_measurements)
export interface StandupKpiMeasurement {
  id: string;
  standup_id: string;
  kpi_measurement_id: string;
  created_at: string;
}

// KPI measurement with KPI details for standup display
export interface StandupKpiWithRelations {
  id: string;
  kpi_measurement_id: string;
  measurement: {
    id: string;
    value: number;
    notes: string | null;
    date: string;
  };
  kpi: {
    id: string;
    name: string;
    unit: string | null;
    target_value: number;
  };
}
