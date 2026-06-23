import { createAdminClient } from "@/lib/supabase/server";
import {
  scanWorkspaceStrays,
  getUnresolvedStrayCount,
} from "@/lib/workspace/strays";

// Server-side wrapper for the workspace shell: sweep the org for orphan strays
// (which also auto-resolves any since fixed) and return the unresolved count
// that drives the "check your strays" toast. Uses the service-role client and
// scopes by org_id in code, consistent with the other workspace data helpers.
// Best-effort — never throws into the layout render.
export async function scanAndCountStrays(orgId: string): Promise<number> {
  try {
    const supabase = await createAdminClient();
    await scanWorkspaceStrays(supabase, orgId);
    return await getUnresolvedStrayCount(supabase, orgId);
  } catch (e) {
    console.error("[strays] scanAndCountStrays failed:", (e as Error)?.message);
    return 0;
  }
}
