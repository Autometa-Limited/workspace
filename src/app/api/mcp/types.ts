import { SupabaseClient } from "@supabase/supabase-js";
import type { CoreContext } from "@/lib/workspace/server-context";

export interface UserContext {
  personId: string;
  orgId: string;
  role: string;
  teamIds: string[];
  // Set only for identity-based Personal Access Tokens, before per-call org
  // resolution. When isPersonal is true, the org fields above are empty until
  // executeTool resolves them from the request's `orgSlug`. authUserId is the
  // auth.users id the token is bound to.
  isPersonal?: boolean;
  authUserId?: string;
  // Personal-token scoping (see audit/MCP-PAT-SCOPING-PLAN.md). Both default to
  // full access when unset: scopeLevel "read_write", scopedOrgIds = all orgs the
  // identity belongs to.
  scopeLevel?: "read_write" | "read_only";
  scopedOrgIds?: string[] | null;
}

/**
 * Convert MCP UserContext to CoreContext for core function calls
 */
export function mcpToCore(ctx: UserContext): CoreContext {
  return {
    orgId: ctx.orgId,
    personId: ctx.personId,
    role: ctx.role,
    teamIds: ctx.teamIds,
  };
}

// Each of the 78 MCP tools returns a different shape (list_tasks → Task[],
// get_kpi → Kpi, etc.). Statically modeling all of them would require a
// generic per tool name, which the executeTool dispatcher cannot resolve.
// Production serialises this to JSON for the wire response, so a permissive
// data type matches reality. Tests assert the concrete shape at the call site.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export interface ToolResult {
  data?: any;
  error?: string;
  // Optional pagination metadata for list tools (e.g. list_database_rows).
  // `data` stays the result array for backward compatibility; these describe
  // the page returned and whether more rows exist beyond it.
  has_more?: boolean;
  limit?: number;
  offset?: number;
}

export interface ToolDefinition {
  name: string;
  category: string;
  description: string;
}

export type ToolHandler = (
  args: Record<string, unknown>,
  ctx: UserContext,
  supabase: SupabaseClient,
) => Promise<ToolResult>;

// Permission helpers
export function isOrgOwner(ctx: UserContext): boolean {
  return ctx.role === "org_owner";
}

export function canManageTeam(ctx: UserContext, teamId: string): boolean {
  return isOrgOwner(ctx) || ctx.teamIds.includes(teamId);
}
