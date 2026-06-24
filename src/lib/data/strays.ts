import { createAdminClient } from "@/lib/supabase/server";
import {
  scanWorkspaceStrays,
  getUnresolvedStrayCount,
} from "@/lib/workspace/strays";

export interface StrayRow {
  id: string;
  pageId: string | null;
  entityType: string;
  reason: string;
  title: string | null;
  source: string;
  createdAt: string;
  resolved: boolean;
}

// List an org's strays for the Strays surface. Sweeps first (so the list is
// fresh and self-corrects), then returns unresolved rows newest-first. Title
// comes from the recorded detail, falling back to the live page title.
export async function listWorkspaceStrays(orgId: string): Promise<StrayRow[]> {
  try {
    const supabase = await createAdminClient();
    await scanWorkspaceStrays(supabase, orgId);

    const { data, error } = await supabase
      .from("workspace_strays")
      .select("id, page_id, entity_type, reason, detail, source, created_at, resolved")
      .eq("org_id", orgId)
      .eq("resolved", false)
      .order("created_at", { ascending: false });
    if (error || !data) {
      if (error) console.error("[strays] list failed:", error.message);
      return [];
    }

    // Resolve live titles for any rows whose recorded detail lacked one.
    const idsNeedingTitle = data
      .filter((r) => {
        const d = (r.detail ?? {}) as Record<string, unknown>;
        return r.page_id && typeof d.title !== "string";
      })
      .map((r) => r.page_id as string);
    const liveTitles = new Map<string, string>();
    if (idsNeedingTitle.length > 0) {
      const { data: pages } = await supabase
        .from("workspace_pages")
        .select("id, title")
        .in("id", idsNeedingTitle);
      for (const p of pages ?? [])
        liveTitles.set(p.id as string, (p.title as string) ?? "");
    }

    return data.map((r) => {
      const d = (r.detail ?? {}) as Record<string, unknown>;
      const detailTitle = typeof d.title === "string" ? d.title : null;
      return {
        id: r.id as string,
        pageId: (r.page_id as string | null) ?? null,
        entityType: (r.entity_type as string) ?? "page",
        reason: (r.reason as string) ?? "",
        title: detailTitle ?? liveTitles.get(r.page_id as string) ?? null,
        source: (r.source as string) ?? "scan",
        createdAt: r.created_at as string,
        resolved: !!r.resolved,
      };
    });
  } catch (e) {
    console.error("[strays] listWorkspaceStrays threw:", (e as Error)?.message);
    return [];
  }
}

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
