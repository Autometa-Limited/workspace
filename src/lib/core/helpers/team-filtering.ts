/**
 * Team-Based Filtering Helpers
 *
 * Consolidated logic for filtering data based on team membership.
 * Used by both server actions and MCP tools.
 */

import type { CoreContext } from "../types";

/**
 * Check if context has org_owner role
 */
export function isOwner(ctx: CoreContext): boolean {
  return ctx.role === "org_owner";
}

/**
 * Check if context can access a specific team
 */
export function canAccessTeam(ctx: CoreContext, teamId: string): boolean {
  return isOwner(ctx) || ctx.teamIds.includes(teamId);
}

/**
 * Check if context can manage org-level resources
 */
export function canManageOrg(ctx: CoreContext): boolean {
  return isOwner(ctx);
}

/**
 * Get team IDs that the context can access.
 * Returns null for org_owner (meaning all teams).
 */
export function getAccessibleTeamIds(ctx: CoreContext): string[] | null {
  if (isOwner(ctx)) return null; // null = all teams
  return ctx.teamIds;
}

/**
 * Filter items by team access.
 * Owners see all items; members see only items from their teams.
 *
 * @param items - Array of items to filter
 * @param ctx - Core context with team access info
 * @param getTeamId - Function to extract team_id from an item
 * @returns Filtered array
 */
export function filterByTeamAccess<T>(
  items: T[],
  ctx: CoreContext,
  getTeamId: (item: T) => string | null | undefined
): T[] {
  if (isOwner(ctx)) return items;

  return items.filter((item) => {
    const teamId = getTeamId(item);
    // Items without a team are visible to everyone
    if (!teamId) return true;
    return ctx.teamIds.includes(teamId);
  });
}

/**
 * Build a team filter condition for Supabase queries.
 * Returns null for org_owner (no filter needed).
 * Returns teamIds array for members.
 *
 * Usage:
 * const teamFilter = getTeamFilter(ctx);
 * if (teamFilter) {
 *   query = query.in("team_id", teamFilter);
 * }
 */
export function getTeamFilter(ctx: CoreContext): string[] | null {
  if (isOwner(ctx)) return null;
  return ctx.teamIds;
}

/**
 * Apply team filter to a Supabase query builder.
 * This is a helper that handles the common pattern of filtering by team.
 *
 * @param query - Supabase query builder
 * @param ctx - Core context
 * @param teamColumn - Column name for team_id (default: "team_id")
 * @returns Modified query (or original if no filter needed)
 */
export function applyTeamFilter<Q extends { in: (column: string, values: string[]) => Q }>(
  query: Q,
  ctx: CoreContext,
  teamColumn = "team_id"
): Q {
  const teamFilter = getTeamFilter(ctx);
  if (teamFilter && teamFilter.length > 0) {
    return query.in(teamColumn, teamFilter);
  }
  return query;
}
