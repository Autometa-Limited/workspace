/**
 * Core Business Logic Layer
 *
 * This module contains the shared business logic that is used by both:
 * - Server Actions (src/lib/actions/)
 * - MCP Tools (src/app/api/mcp/tools/)
 *
 * Pattern:
 * - Core functions take (args, ctx, supabase) and return CoreResult<T>
 * - Server actions wrap core functions with: Zod validation, audit logging, cache revalidation
 * - MCP tools wrap core functions with: manual validation, context conversion
 */

// Types
export * from "./types";

// Context adapters (includes isOwner, canAccessTeam)
export * from "./context";

// Helpers (team-filtering functions are also in context.ts, import selectively)
export {
  filterByTeamAccess,
  getTeamFilter,
  applyTeamFilter,
  canManageOrg,
  getAccessibleTeamIds,
} from "./helpers/team-filtering";
export * from "./helpers/task-counting";

// Entity modules
export * from "./sprints";
export * from "./tasks";
export * from "./kpis";
export * from "./blockers";
export * from "./periods";
export * from "./standups";
export * from "./retros";
export * from "./teams";
export * from "./people";
export * from "./okrs";
