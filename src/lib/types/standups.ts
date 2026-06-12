// Standup types - can be used in client components

import type { StandupTaskWithRelations, StandupKpiWithRelations } from "./standup-tasks";

export interface Standup {
  id: string;
  org_id: string;
  person_id: string;
  person?: {
    id: string;
    name: string;
    avatar_url: string | null;
    is_on_leave?: boolean | null;
    leave_until?: string | null;
  };
  date: string;
  yesterday: string | null;
  today: string | null;
  notes: string | null;
  mood: number | null;
  submitted_at: string;
}

export interface StandupWithTasks extends Standup {
  standup_tasks: StandupTaskWithRelations[];
}

export interface StandupWithTasksAndKpis extends StandupWithTasks {
  kpi_measurements?: StandupKpiWithRelations[];
}

export interface CreateStandupInput {
  yesterday?: string;
  today?: string;
  notes?: string;
  mood?: number;
  date?: string;
}

export interface UpdateStandupInput {
  yesterday?: string | null;
  today?: string | null;
  notes?: string | null;
  mood?: number | null;
}

// Mood configuration
export const MOOD_CONFIG = {
  1: { emoji: "😫", label: "Struggling", color: "text-red-500" },
  2: { emoji: "😕", label: "Difficult", color: "text-orange-500" },
  3: { emoji: "😐", label: "Okay", color: "text-yellow-500" },
  4: { emoji: "🙂", label: "Good", color: "text-lime-500" },
  5: { emoji: "😊", label: "Great", color: "text-green-500" },
} as const;

export function getMoodConfig(mood: number | null) {
  if (!mood || mood < 1 || mood > 5) return null;
  return MOOD_CONFIG[mood as keyof typeof MOOD_CONFIG];
}
