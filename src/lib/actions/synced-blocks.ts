"use server";

// Synced-block server actions.
//
// Three operations:
//   - createSyncedBlockReference: insert a new block whose
//     synced_from_block_id points at an existing original.
//   - listSyncedReferences: list all pages that contain a
//     reference to a given original (powers the "Used in N pages" UI).
//   - breakSync: detach a reference from its original by copying
//     the original's current content into the reference and clearing
//     synced_from_block_id. The reference becomes a standalone copy.
//
// All ops use the admin client; access control is enforced by the
// caller through the standard workspace permission checks (every
// reference and every original lives on a page; modifying either
// requires write access on that page).

import { createAdminClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/data/common";
import { revalidatePath } from "next/cache";

export interface SyncedReferenceLocation {
  blockId: string;
  pageId: string;
  pageTitle: string | null;
}

export interface SyncableBlock {
  id: string;
  type: string;
  preview: string;
}

/**
 * List the top-level blocks of a page so the synced-block picker can
 * show the user a flat list to choose from. Children are skipped on
 * purpose — synced references at the block level work best when they
 * point at a self-contained top-level block (a callout, a paragraph,
 * a heading group, etc.). Picking a deeply nested item leads to
 * surprising "what is this thing?" behavior at the destination page.
 */
// Defensive: pageId is interpolated into a PostgREST .or() filter below, which
// supabase-js does NOT escape. Reject anything that isn't a plain UUID so a
// crafted value can't break out of the filter expression (filter injection).
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function listSyncableBlocks(
  pageId: string,
): Promise<SyncableBlock[]> {
  const user = await getCurrentUser();
  if (!user) return [];
  if (!UUID_RE.test(pageId)) return [];

  const supabase = await createAdminClient();

  // Pull top-level blocks (parent_block_id IS NULL) on the main lane.
  // Don't expose synced references themselves (user should sync from
  // an original, not from a reference) — filter at the SQL layer.
  const { data, error } = await supabase
    .from("workspace_blocks")
    .select("id, type, content, org_id")
    .or(`page_id.eq.${pageId},row_id.eq.${pageId}`)
    .is("parent_block_id", null)
    .is("synced_from_block_id", null)
    .eq("is_archived", false)
    .order("position");

  if (error) {
    console.error("[synced-blocks] listSyncableBlocks failed:", error);
    return [];
  }

  // Org-scope guard at the app layer (RLS would do this too but the
  // admin client bypasses RLS, so be explicit).
  return (data ?? [])
    .filter((b) => b.org_id === user.org_id)
    .map((b) => ({
      id: b.id as string,
      type: (b.type as string) ?? "paragraph",
      preview: extractPreviewText(b.content),
    }));
}

function extractPreviewText(content: unknown): string {
  if (!content || !Array.isArray(content)) return "";
  const parts: string[] = [];
  for (const item of content) {
    if (typeof item === "object" && item !== null && "text" in item) {
      parts.push(String((item as { text: unknown }).text ?? ""));
    }
    if (parts.join(" ").length >= 100) break;
  }
  return parts.join(" ").slice(0, 100);
}

// ── "Synced status" panel data shape ─────────────────────────────────
// One trip to the DB returns both halves — what the user originated
// on this page that's referenced elsewhere, AND what the page itself
// borrows from elsewhere — so the panel can render in one paint.

export interface OriginalOnPage {
  /** workspace_blocks row id of the original. */
  blockId: string;
  /** Block type (paragraph / heading / callout / etc.) for the chip. */
  type: string;
  /** First ~80 chars of plain text for the row label. */
  preview: string;
  /** Pages where references to this original live. */
  references: {
    pageId: string;
    pageTitle: string | null;
    refBlockId: string;
  }[];
}

export interface ReferenceOnPage {
  /** workspace_blocks row id of the reference (the local block on this page). */
  blockId: string;
  /** workspace_blocks row id of the original this reference points at. */
  syncedFromBlockId: string;
  /** Page that hosts the original. */
  sourcePageId: string;
  sourcePageTitle: string | null;
  /** Preview of the original's content (so users see what they synced). */
  preview: string;
}

export interface PageSyncedStatus {
  originals: OriginalOnPage[];
  references: ReferenceOnPage[];
}

/**
 * Aggregate synced-block status for a given page. Returns both:
 *   - originals: top-level blocks on this page that are referenced
 *     elsewhere (with the list of pages that reference them).
 *   - references: synced references that this page contains (with
 *     their source page + a preview of the original's content).
 *
 * Powers the "Synced status" panel users open via the /sync-status
 * slash command.
 */
export async function getPageSyncedStatus(
  pageId: string,
): Promise<PageSyncedStatus> {
  const user = await getCurrentUser();
  if (!user) return { originals: [], references: [] };
  if (!UUID_RE.test(pageId)) return { originals: [], references: [] };

  const supabase = await createAdminClient();

  // Pull every block on this page (originals + refs) in a single
  // round-trip. Filtering further down is purely in-memory.
  const { data: pageBlocks, error: blocksErr } = await supabase
    .from("workspace_blocks")
    .select("id, type, content, synced_from_block_id, org_id")
    .or(`page_id.eq.${pageId},row_id.eq.${pageId}`)
    .is("parent_block_id", null)
    .eq("is_archived", false)
    .order("position");

  if (blocksErr || !pageBlocks) {
    console.error(
      "[synced-blocks] getPageSyncedStatus blocks failed:",
      blocksErr,
    );
    return { originals: [], references: [] };
  }

  // Org guard at the app layer — admin client bypasses RLS.
  const localOrgBlocks = pageBlocks.filter((b) => b.org_id === user.org_id);

  const originalIds = localOrgBlocks
    .filter((b) => !b.synced_from_block_id)
    .map((b) => b.id as string);
  const refRows = localOrgBlocks.filter(
    (b) => typeof b.synced_from_block_id === "string",
  );

  // Originals → look up references that point at any of them.
  let referenceRows: Array<{
    id: string;
    page_id: string | null;
    row_id: string | null;
    synced_from_block_id: string;
  }> = [];
  if (originalIds.length > 0) {
    const { data: refsToOriginals } = await supabase
      .from("workspace_blocks")
      .select("id, page_id, row_id, synced_from_block_id")
      .in("synced_from_block_id", originalIds)
      .eq("is_archived", false);
    referenceRows = (refsToOriginals ?? []) as typeof referenceRows;
  }

  // Bulk-resolve all the page titles we need (for both halves) in one query.
  const pageIdsNeeded = new Set<string>();
  for (const r of referenceRows) {
    const pid = r.page_id ?? r.row_id;
    if (pid) pageIdsNeeded.add(pid);
  }
  const sourcePageIds = new Set<string>();
  for (const ref of refRows) {
    // For references, we need to know which page the *original* lives on.
    // Look up below in another batch query against original block ids.
  }

  const refOriginalIds = refRows
    .map((r) => r.synced_from_block_id as string)
    .filter(Boolean);
  let originalLocations: Array<{
    id: string;
    page_id: string | null;
    row_id: string | null;
    type: string;
    content: unknown;
  }> = [];
  if (refOriginalIds.length > 0) {
    const { data: originals } = await supabase
      .from("workspace_blocks")
      .select("id, page_id, row_id, type, content")
      .in("id", refOriginalIds);
    originalLocations = (originals ?? []) as typeof originalLocations;
    for (const o of originalLocations) {
      const pid = o.page_id ?? o.row_id;
      if (pid) {
        pageIdsNeeded.add(pid);
        sourcePageIds.add(pid);
      }
    }
  }

  const titleByPageId = new Map<string, string | null>();
  if (pageIdsNeeded.size > 0) {
    const { data: pages } = await supabase
      .from("workspace_pages")
      .select("id, title")
      .in("id", Array.from(pageIdsNeeded));
    for (const p of pages ?? []) {
      titleByPageId.set(p.id as string, (p.title as string) ?? null);
    }
  }

  // Compose the originals half.
  const originals: OriginalOnPage[] = localOrgBlocks
    .filter((b) => !b.synced_from_block_id)
    .map((b) => {
      const refs = referenceRows
        .filter((r) => r.synced_from_block_id === b.id)
        .map((r) => {
          const pid = r.page_id ?? r.row_id ?? "";
          return {
            pageId: pid,
            pageTitle: titleByPageId.get(pid) ?? null,
            refBlockId: r.id,
          };
        });
      return {
        blockId: b.id as string,
        type: (b.type as string) ?? "paragraph",
        preview: extractPreviewText(b.content),
        references: refs,
      };
    })
    .filter((o) => o.references.length > 0); // only show originals that ARE actually referenced

  // Compose the references half.
  const originalById = new Map(originalLocations.map((o) => [o.id, o]));
  const references: ReferenceOnPage[] = refRows.map((r) => {
    const orig = originalById.get(r.synced_from_block_id as string);
    const sourcePageId = orig?.page_id ?? orig?.row_id ?? "";
    return {
      blockId: r.id as string,
      syncedFromBlockId: r.synced_from_block_id as string,
      sourcePageId,
      sourcePageTitle: titleByPageId.get(sourcePageId) ?? null,
      preview: orig ? extractPreviewText(orig.content) : "",
    };
  });

  return { originals, references };
}

/**
 * Create a synced reference to `originalBlockId` on `targetPageId`.
 *
 * The reference inherits the original's `type` (so the editor renders
 * the right BlockNote shape) but stores empty content/children of its
 * own — the resolver substitutes the original's subtree at read time.
 *
 * Returns the new reference block's id, or null on failure.
 */
export async function createSyncedBlockReference(
  originalBlockId: string,
  targetPageId: string,
  position?: number,
): Promise<string | null> {
  const user = await getCurrentUser();
  if (!user) return null;

  const supabase = await createAdminClient();

  // Validate the original exists, isn't itself a reference, and pull
  // its type so the new row has the correct block_type enum value.
  // (The trigger added in 00107 also enforces this, but failing fast
  // with a clean null return beats a 500 from the trigger.)
  const { data: original, error: originalErr } = await supabase
    .from("workspace_blocks")
    .select("id, type, page_id, row_id, org_id, synced_from_block_id")
    .eq("id", originalBlockId)
    .maybeSingle();

  if (originalErr || !original) {
    console.error(
      "[synced-blocks] original not found:",
      originalBlockId,
      originalErr,
    );
    return null;
  }
  if (original.synced_from_block_id) {
    console.error(
      "[synced-blocks] cannot reference a reference; pick an original instead:",
      originalBlockId,
    );
    return null;
  }

  // Resolve the target page's org (so the new block stays in the same
  // tenancy as its host page, not the original's tenancy — synced
  // blocks across orgs would break RLS).
  const { data: targetPage } = await supabase
    .from("workspace_pages")
    .select("id, org_id")
    .eq("id", targetPageId)
    .maybeSingle();
  if (!targetPage) {
    console.error("[synced-blocks] target page not found:", targetPageId);
    return null;
  }

  // Default position: append after current max on the target page's
  // top level. The caller can pass an explicit position when inserting
  // mid-document (e.g. via slash menu at the cursor).
  let resolvedPosition = position;
  if (resolvedPosition === undefined) {
    const { data: lastBlock } = await supabase
      .from("workspace_blocks")
      .select("position")
      .eq("page_id", targetPageId)
      .is("parent_block_id", null)
      .order("position", { ascending: false })
      .limit(1)
      .maybeSingle();
    resolvedPosition = (lastBlock?.position ?? 0) + 1000;
  }

  const { data: created, error: insertErr } = await supabase
    .from("workspace_blocks")
    .insert({
      org_id: targetPage.org_id,
      page_id: targetPageId,
      row_id: null,
      parent_block_id: null,
      type: original.type,
      properties: {},
      content: [],
      position: resolvedPosition,
      synced_from_block_id: originalBlockId,
    })
    .select("id")
    .single();

  if (insertErr || !created) {
    console.error("[synced-blocks] insert failed:", insertErr);
    return null;
  }

  // Targeted revalidation: just the workspace path layout so the new
  // block is visible on next render. Same surgical approach as the
  // other workspace mutations.
  revalidatePath("/org/[orgSlug]/workspace", "layout");
  return created.id;
}

/**
 * List every page that contains a reference to `originalBlockId`,
 * along with the reference's own id (so the UI can deep-link to it).
 */
export async function listSyncedReferences(
  originalBlockId: string,
): Promise<SyncedReferenceLocation[]> {
  const user = await getCurrentUser();
  if (!user) return [];

  const supabase = await createAdminClient();

  const { data, error } = await supabase
    .from("workspace_blocks")
    .select("id, page_id, page:workspace_pages!inner(id, title)")
    .eq("synced_from_block_id", originalBlockId)
    .eq("is_archived", false);

  if (error) {
    console.error("[synced-blocks] listSyncedReferences failed:", error);
    return [];
  }

  // Supabase returns the joined `page` shape generically; cast through
  // unknown to land on the typed local interface.
  return (data ?? [])
    .map((row) => {
      const page = row.page as unknown as {
        id: string;
        title: string | null;
      } | null;
      if (!page) return null;
      return {
        blockId: row.id as string,
        pageId: page.id,
        pageTitle: page.title,
      };
    })
    .filter((x): x is SyncedReferenceLocation => x !== null);
}

/**
 * Detach a reference from its original. The reference's row is patched
 * with a copy of the original's current properties + content, and
 * synced_from_block_id is cleared so the resolver no longer treats it
 * as a reference.
 *
 * Note: descendants of the original are NOT copied — only the block's
 * own properties + content. If the user wants the children too, they
 * should duplicate the page or block tree manually first. This keeps
 * the operation O(1) and the intent surface small.
 */
export async function breakSync(referenceBlockId: string): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user) return false;

  const supabase = await createAdminClient();

  const { data: ref } = await supabase
    .from("workspace_blocks")
    .select("id, synced_from_block_id")
    .eq("id", referenceBlockId)
    .maybeSingle();

  if (!ref || !ref.synced_from_block_id) {
    console.error(
      "[synced-blocks] breakSync target is not a reference:",
      referenceBlockId,
    );
    return false;
  }

  const { data: original } = await supabase
    .from("workspace_blocks")
    .select("type, properties, content")
    .eq("id", ref.synced_from_block_id)
    .maybeSingle();

  if (!original) {
    // Original is gone — just clear the reference flag and let the
    // reference become a regular empty block. Better than leaving the
    // user stuck unable to detach.
    await supabase
      .from("workspace_blocks")
      .update({ synced_from_block_id: null })
      .eq("id", referenceBlockId);
    revalidatePath("/org/[orgSlug]/workspace", "layout");
    return true;
  }

  const { error: updateErr } = await supabase
    .from("workspace_blocks")
    .update({
      type: original.type,
      properties: original.properties,
      content: original.content,
      synced_from_block_id: null,
    })
    .eq("id", referenceBlockId);

  if (updateErr) {
    console.error("[synced-blocks] breakSync update failed:", updateErr);
    return false;
  }

  revalidatePath("/org/[orgSlug]/workspace", "layout");
  return true;
}
