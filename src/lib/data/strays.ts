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

// Who is looking at the Strays surface. Drives visibility scoping:
//   - org_owner  → sees every stray in the org (admin recovery).
//   - member     → sees ONLY strays for pages THEY created (created_by =
//                  personId). A member's own faulty page is theirs to fix; it
//                  must not leak to other members. NULL-creator strays (e.g.
//                  MCP/import orphans with no author) are owner-only.
export interface StrayViewer {
  role: string;
  personId: string;
}

// Fetch unresolved strays for an org, scoped to what `viewer` may see. Does NOT
// sweep — callers scan first. Pulls each referenced page's title + created_by in
// one query: the title feeds the row, created_by drives member scoping.
async function fetchScopedStrays(
  supabase: Awaited<ReturnType<typeof createAdminClient>>,
  orgId: string,
  viewer?: StrayViewer,
): Promise<StrayRow[]> {
  const { data, error } = await supabase
    .from("workspace_strays")
    .select(
      "id, page_id, entity_type, reason, detail, source, created_at, resolved",
    )
    .eq("org_id", orgId)
    .eq("resolved", false)
    .order("created_at", { ascending: false });
  if (error || !data) {
    if (error) console.error("[strays] list failed:", error.message);
    return [];
  }

  // Live title + creator for every referenced page (one round-trip).
  const pageIds = data
    .map((r) => r.page_id as string | null)
    .filter((id): id is string => !!id);
  const pageMeta = new Map<
    string,
    { title: string | null; createdBy: string | null }
  >();
  if (pageIds.length > 0) {
    const { data: pages } = await supabase
      .from("workspace_pages")
      .select("id, title, created_by")
      .in("id", pageIds);
    for (const p of pages ?? [])
      pageMeta.set(p.id as string, {
        title: (p.title as string | null) ?? null,
        createdBy: (p.created_by as string | null) ?? null,
      });
  }

  const isMember = !!viewer && viewer.role !== "org_owner";
  const rows: StrayRow[] = [];
  for (const r of data) {
    const meta = r.page_id ? pageMeta.get(r.page_id as string) : undefined;
    // Member scoping: only strays for pages this member authored. A
    // NULL-creator stray (no author) is never a member's to see.
    if (isMember && meta?.createdBy !== viewer!.personId) continue;
    const d = (r.detail ?? {}) as Record<string, unknown>;
    const detailTitle = typeof d.title === "string" ? d.title : null;
    rows.push({
      id: r.id as string,
      pageId: (r.page_id as string | null) ?? null,
      entityType: (r.entity_type as string) ?? "page",
      reason: (r.reason as string) ?? "",
      title: detailTitle ?? meta?.title ?? null,
      source: (r.source as string) ?? "scan",
      createdAt: r.created_at as string,
      resolved: !!r.resolved,
    });
  }
  return rows;
}

// List an org's strays for the Strays surface. Sweeps first (so the list is
// fresh and self-corrects), then returns the unresolved rows the viewer may
// see, newest-first.
export async function listWorkspaceStrays(
  orgId: string,
  viewer?: StrayViewer,
): Promise<StrayRow[]> {
  try {
    const supabase = await createAdminClient();
    await scanWorkspaceStrays(supabase, orgId);
    return await fetchScopedStrays(supabase, orgId, viewer);
  } catch (e) {
    console.error("[strays] listWorkspaceStrays threw:", (e as Error)?.message);
    return [];
  }
}

// Server-side wrapper for the workspace shell: sweep the org for orphan strays
// (which also auto-resolves any since fixed) and return the unresolved count
// that drives the "check your strays" toast + sidebar badge. Scoped to the
// viewer: an org_owner sees the whole-org count; a member only their own. The
// sweep itself stays org-wide so the owner's view is always complete.
// Best-effort — never throws into the layout render.
export async function scanAndCountStrays(
  orgId: string,
  viewer?: StrayViewer,
): Promise<number> {
  try {
    const supabase = await createAdminClient();
    await scanWorkspaceStrays(supabase, orgId);
    // Owner (or no identity): cheap head-count of every unresolved stray.
    if (!viewer || viewer.role === "org_owner") {
      return await getUnresolvedStrayCount(supabase, orgId);
    }
    // Member: count only the strays they authored.
    const rows = await fetchScopedStrays(supabase, orgId, viewer);
    return rows.length;
  } catch (e) {
    console.error("[strays] scanAndCountStrays failed:", (e as Error)?.message);
    return 0;
  }
}
