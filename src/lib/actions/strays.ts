"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/server";
import { resolveWorkspaceOrg } from "@/lib/workspace/active-org";

// Mark a stray as resolved (dismiss it from the list). Org-scoped so a
// caller can never resolve another org's strays. Returns true on success.
export async function resolveStrayAction(id: string): Promise<boolean> {
  if (!id) return false;
  try {
    const { id: orgId } = await resolveWorkspaceOrg();
    const supabase = await createAdminClient();
    const { error } = await supabase
      .from("workspace_strays")
      .update({ resolved: true, resolved_at: new Date().toISOString() })
      .eq("id", id)
      .eq("org_id", orgId);
    if (error) {
      console.error("[strays] resolve failed:", error.message);
      return false;
    }
    revalidatePath("/workspace/strays");
    revalidatePath("/workspace");
    return true;
  } catch (e) {
    console.error("[strays] resolveStrayAction threw:", (e as Error)?.message);
    return false;
  }
}
