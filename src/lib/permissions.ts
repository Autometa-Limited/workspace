/**
 * Permission Helper Functions
 *
 * These functions check user permissions for various resources.
 * They work with the CurrentUser object returned from getCurrentUser().
 */

import type { UserRole } from "./types/roles";

export interface PermissionUser {
  id: string;
  role: UserRole | string;
  team_ids: string[];
}

/**
 * Check if user is an organization owner
 */
export function isOrgOwner(user: PermissionUser | null): boolean {
  return user?.role === "org_owner";
}

/**
 * Check if user can manage organization-level resources
 * (periods, company OKRs, KPIs, team membership)
 */
export function canManageOrgResources(user: PermissionUser | null): boolean {
  return isOrgOwner(user);
}

/**
 * Check if user can manage a specific team's resources
 * (team OKRs, sprints, tasks within the team)
 */
export function canManageTeam(user: PermissionUser | null, teamId: string): boolean {
  if (!user) return false;
  return user.role === "org_owner" || user.team_ids.includes(teamId);
}

/**
 * Check if user is a member of a specific team
 */
export function isTeamMember(user: PermissionUser | null, teamId: string): boolean {
  if (!user) return false;
  return user.team_ids.includes(teamId);
}

/**
 * Check if user can manage any team resources
 * (true if they're an owner or belong to at least one team)
 */
export function canManageAnyTeam(user: PermissionUser | null): boolean {
  if (!user) return false;
  return user.role === "org_owner" || user.team_ids.length > 0;
}

/**
 * Get the list of team IDs the user can manage
 * For org_owner, this returns null (meaning all teams)
 * For members, this returns their team_ids
 */
export function getManageableTeamIds(user: PermissionUser | null): string[] | null {
  if (!user) return [];
  if (user.role === "org_owner") return null; // null = all teams
  return user.team_ids;
}
