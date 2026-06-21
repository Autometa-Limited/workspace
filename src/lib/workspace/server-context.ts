/**
 * Workspace server context — the small, OKR-free slice of the old
 * `lib/core/context` + `lib/core/types` that the workspace product actually
 * uses (notifications gating + the MCP context type). Extracted here so the
 * OKR `lib/core/**` domain can be removed without breaking the workspace.
 */

import { getCurrentUser } from "@/lib/data/common";

/** Unified auth/identity context for workspace server + MCP paths. */
export interface CoreContext {
  orgId: string;
  personId: string | null;
  role: string;
  teamIds: string[];
}

/**
 * Resolve a CoreContext from the current authenticated user (server actions).
 * Returns null when not authenticated.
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

/** True when the context's role is org_owner. */
export function isOwner(ctx: CoreContext): boolean {
  return ctx.role === "org_owner";
}
