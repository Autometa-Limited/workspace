/**
 * Context Adapters
 *
 * Converts server action and MCP contexts to CoreContext
 * for use with core business logic functions.
 */

import { getCurrentUser } from "@/lib/data/common";
import type { CurrentUser } from "@/lib/actions/user";
import type { UserContext } from "@/app/api/mcp/types";
import type { CoreContext } from "./types";

/**
 * Get CoreContext from the current authenticated user (for server actions).
 * Returns null if not authenticated.
 */
export async function getServerContext(): Promise<CoreContext | null> {
  const user = await getCurrentUser();
  if (!user) return null;

  return {
    orgId: user.org_id,
    personId: user.id,
    role: user.role,
    teamIds: user.team_ids,
  };
}

/**
 * Convert CurrentUser to CoreContext.
 * Useful when you already have the user from a previous call.
 */
export function userToCore(user: CurrentUser): CoreContext {
  return {
    orgId: user.org_id,
    personId: user.id,
    role: user.role,
    teamIds: user.team_ids,
  };
}

/**
 * Convert MCP UserContext to CoreContext.
 * MCP already has almost the same structure.
 */
export function mcpToCore(ctx: UserContext): CoreContext {
  return {
    orgId: ctx.orgId,
    personId: ctx.personId,
    role: ctx.role,
    teamIds: ctx.teamIds,
  };
}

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
