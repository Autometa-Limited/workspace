/**
 * Team Types
 *
 * Type definitions for teams in the system.
 */

/**
 * Team type
 */
export interface Team {
  id: string;
  org_id: string;
  name: string;
  slug: string;
  type: string;
  description?: string | null;
  is_active: boolean;
  created_at: string;
}

/**
 * Team with member details
 */
export interface TeamWithMembers extends Team {
  members: {
    id: string;
    name: string;
    email?: string;
    role: string;
    allocation_percent: number;
    is_lead?: boolean;
  }[];
}

/**
 * Team with stats for management views
 */
export interface TeamWithStats extends Team {
  members: {
    id: string;
    name: string;
    role: string;
    allocation_percent: number;
  }[];
  okr_count: number;
  okr_progress: number;
  open_tasks: number;
}

/**
 * Input for creating a team
 */
export interface CreateTeamInput {
  name: string;
  type?: "revenue_center" | "shared_service" | "experiment";
  slug?: string;
  description?: string | null;
}

/**
 * Input for updating a team
 */
export interface UpdateTeamInput {
  name?: string;
  type?: "revenue_center" | "shared_service" | "experiment";
  slug?: string;
  description?: string | null;
  is_active?: boolean;
}

export type TeamType = "revenue_center" | "shared_service" | "experiment";
