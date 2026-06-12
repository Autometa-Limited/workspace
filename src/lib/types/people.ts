/**
 * People Types
 *
 * Type definitions for people/users in the system.
 */

/**
 * Person type
 */
export interface Person {
  id: string;
  org_id: string;
  name: string;
  email: string;
  role: string;
  job_title?: string | null;
  is_active: boolean;
  is_on_leave: boolean;
  created_at: string;
}

/**
 * Person with team memberships
 */
export interface PersonWithTeams extends Person {
  teams: {
    id: string;
    name: string;
    allocation_percent: number;
    is_lead?: boolean;
  }[];
}

/**
 * Person with stats for management views
 */
export interface PersonWithStats extends PersonWithTeams {
  open_tasks: number;
  owned_krs: number;
}

/**
 * Simple person for dropdowns
 */
export interface SimplePerson {
  id: string;
  name: string;
  email?: string;
  role?: string;
}

/**
 * Input for creating a person
 */
export interface CreatePersonInput {
  name: string;
  email: string;
  role: "org_owner" | "member";
  job_title?: string | null;
}

/**
 * Input for updating a person
 */
export interface UpdatePersonInput {
  name?: string;
  email?: string;
  role?: "org_owner" | "member";
  job_title?: string | null;
  is_active?: boolean;
  is_on_leave?: boolean;
}
