// Retro types - can be used in client components

export type RetroColumn =
  | "what_went_well"
  | "what_didnt_go_well"
  | "action_items";

export interface Retro {
  id: string;
  org_id: string;
  sprint_id: string;
  team_id: string;
  sprint?: { id: string; name: string; number: number };
  team?: { id: string; name: string };
  what_went_well: string[];
  what_didnt_go_well: string[];
  action_items: string[];
  lead_accuracy_score: number | null;
  team_health_score: number | null;
  facilitator_id: string | null;
  facilitator?: { id: string; name: string } | null;
  participants: string[];
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreateRetroInput {
  sprint_id: string;
  team_id: string;
  facilitator_id?: string;
}

export interface UpdateRetroInput {
  what_went_well?: string[];
  what_didnt_go_well?: string[];
  action_items?: string[];
  lead_accuracy_score?: number | null;
  team_health_score?: number | null;
  facilitator_id?: string | null;
  participants?: string[];
}

export interface UpdateRetroScoresInput {
  lead_accuracy_score?: number | null;
  team_health_score?: number | null;
}

// Column configuration for retro board
export const RETRO_COLUMN_CONFIG: Record<
  RetroColumn,
  {
    label: string;
    emoji: string;
    color: string;
    bgColor: string;
  }
> = {
  what_went_well: {
    label: "What Went Well",
    emoji: "🎉",
    color: "text-green-600",
    bgColor: "bg-green-50",
  },
  what_didnt_go_well: {
    label: "What Didn't Go Well",
    emoji: "🤔",
    color: "text-red-600",
    bgColor: "bg-red-50",
  },
  action_items: {
    label: "Action Items",
    emoji: "🎯",
    color: "text-blue-600",
    bgColor: "bg-blue-50",
  },
};
