import type { SupabaseClient } from "@supabase/supabase-js";

// Stray instrumentation core.
//
// A "stray" is an orphaned / malformed workspace entity that would otherwise
// sit silently broken in the database:
//   - orphan_no_parent : a top-level page with neither parent_id NOR a
//     teamspace_id, so getWorkspacePage can't resolve a governing teamspace and
//     the page 404s on direct open. (The canonical stray.)
//   - missing_parent_db : a database_row whose parent database is gone.
//   - malformed_block / unknown_block_type : content the editor can't render.
//
// We do NOT move or delete the offending row — recordStray() only writes a
// non-destructive reference + reason into workspace_strays (scoped by org_id),
// so the UI can nudge the user. Detection is app-level: callers (MCP tools and
// UI server actions) invoke these helpers at the write/read chokepoints.
//
// All functions are best-effort and never throw into their caller — a logging
// failure must never break a real write or page load.

export type StrayReason =
  | "orphan_no_parent"
  | "missing_parent_db"
  | "malformed_block"
  | "unknown_block_type";

export interface RecordStrayParams {
  orgId: string;
  pageId?: string | null;
  entityType?: string;
  reason: StrayReason | string;
  detail?: Record<string, unknown>;
  source: "mcp" | "ui" | "scan";
}

// Upsert one stray. Deduped on (org_id, page_id, reason) so re-detecting the
// same orphan doesn't pile rows. ignoreDuplicates means an already-recorded
// (or already-resolved) stray is left untouched.
export async function recordStray(
  supabase: SupabaseClient,
  params: RecordStrayParams,
): Promise<void> {
  try {
    const { error } = await supabase.from("workspace_strays").upsert(
      {
        org_id: params.orgId,
        page_id: params.pageId ?? null,
        entity_type: params.entityType ?? "page",
        reason: params.reason,
        detail: params.detail ?? {},
        source: params.source,
      },
      { onConflict: "org_id,page_id,reason", ignoreDuplicates: true },
    );
    if (error) {
      // Table missing (pre-migration) or any failure — log, never throw.
      console.error("[strays] recordStray skipped:", error.message);
    }
  } catch (e) {
    console.error("[strays] recordStray threw:", (e as Error)?.message);
  }
}

// Sweep an org for orphan top-level pages, record any found, and AUTO-RESOLVE
// previously-recorded orphan strays whose page is no longer an orphan (it was
// filed under a teamspace/parent, archived, or deleted). Keeps the unresolved
// count self-correcting without a cron. Returns the current orphan count.
export async function scanWorkspaceStrays(
  supabase: SupabaseClient,
  orgId: string,
): Promise<number> {
  // Orphan = real content page/database, not archived, with no parent AND no
  // teamspace AND no creator. The created_by filter is the crux: a top-level
  // teamspace-less page WITH a creator is a legitimate *Private* page — its
  // creator (and org_owners) open it fine (getWorkspacePage returns
  // `rootCreatedBy === user.id` for the null-teamspace case), so it is NOT
  // broken and must not be flagged. Only a creator-LESS such page is truly
  // unreachable for everyone but the org_owner — the MCP/import orphan this
  // surface exists to catch. Without this filter every Private page got
  // mis-flagged as a stray and surfaced to its own creator.
  const { data: orphans, error } = await supabase
    .from("workspace_pages")
    .select("id, title, page_type")
    .eq("org_id", orgId)
    .is("parent_id", null)
    .is("teamspace_id", null)
    .is("created_by", null)
    .eq("is_archived", false)
    .in("page_type", ["page", "database"]);

  if (error || !orphans) {
    if (error) console.error("[strays] scan query failed:", error.message);
    return 0;
  }

  for (const o of orphans) {
    await recordStray(supabase, {
      orgId,
      pageId: o.id as string,
      entityType: (o.page_type as string) === "database" ? "database" : "page",
      reason: "orphan_no_parent",
      detail: { title: (o.title as string | null) ?? null },
      source: "scan",
    });
  }

  await autoResolveFixedOrphans(
    supabase,
    orgId,
    new Set(orphans.map((o) => o.id as string)),
  );

  return orphans.length;
}

// Resolve open orphan_no_parent strays whose page_id is no longer in the
// current orphan set — the user fixed/filed/deleted it.
async function autoResolveFixedOrphans(
  supabase: SupabaseClient,
  orgId: string,
  currentOrphanIds: Set<string>,
): Promise<void> {
  const { data: open, error } = await supabase
    .from("workspace_strays")
    .select("id, page_id")
    .eq("org_id", orgId)
    .eq("reason", "orphan_no_parent")
    .eq("resolved", false);
  if (error || !open) return;

  const toResolve = open
    .filter(
      (s) => s.page_id && !currentOrphanIds.has(s.page_id as string),
    )
    .map((s) => s.id as string);
  if (toResolve.length === 0) return;

  const { error: updErr } = await supabase
    .from("workspace_strays")
    .update({ resolved: true, resolved_at: new Date().toISOString() })
    .in("id", toResolve);
  if (updErr) console.error("[strays] auto-resolve failed:", updErr.message);
}

// Count unresolved strays for an org (drives the UI alert).
export async function getUnresolvedStrayCount(
  supabase: SupabaseClient,
  orgId: string,
): Promise<number> {
  const { count, error } = await supabase
    .from("workspace_strays")
    .select("id", { count: "exact", head: true })
    .eq("org_id", orgId)
    .eq("resolved", false);
  if (error) {
    console.error("[strays] count failed:", error.message);
    return 0;
  }
  return count ?? 0;
}
