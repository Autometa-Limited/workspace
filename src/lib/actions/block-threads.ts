"use server";

/**
 * Phase 3 dual-write: BlockNote inline threads → block_comments.
 *
 * BlockNote keeps thread metadata in a Yjs CRDT map (workspace_pages.threads_yjs_state).
 * The same threads anchor into block content via `comment` inline-content
 * marks (each marked range references threadId). We can't usefully parse
 * the Yjs binary server-side, so the client snapshots threads + the
 * thread→block map after every edit and posts them here.
 *
 * The server action upserts each comment in a thread into block_comments
 * with the resolved block_id. Comments not seen in the snapshot but
 * present in the table are deleted (mirrors hard-deleted threads/comments).
 *
 * Failure model: best-effort. Yjs is the source of truth for threads in
 * Phase 3. block_comments is a mirror that will become canonical in
 * Phase 4. A failed sync logs but doesn't surface to the user.
 *
 * See project_block_comments_gap.md for the broader migration plan.
 */

import { createAdminClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/data/common";

export interface ThreadCommentSnapshot {
  /** Comment id from BlockNote — used as block_comments.id so updates idempotent. */
  id: string;
  /** BlockNote user id (== person id in our app). */
  userId: string;
  /** Plain-text body or BlockNote rich-text body, normalised to JSONB array. */
  body: unknown;
  createdAt: string; // ISO timestamp
  updatedAt: string;
  deletedAt?: string | null;
}

export interface ThreadSnapshot {
  id: string;
  /** Block id this thread is anchored to, resolved from the document scan. */
  blockId: string | null;
  /**
   * Character offsets of the highlighted range within the block's plain text,
   * matching Notion's `{block_id, start_offset, end_offset}` anchor model.
   * `null` for threads without a range (page-level threads or pre-migration
   * data). The renderer falls back to quoted_text matching when null.
   */
  startOffset?: number | null;
  endOffset?: number | null;
  resolved: boolean;
  resolvedBy?: string | null;
  resolvedAt?: string | null;
  comments: ThreadCommentSnapshot[];
  deletedAt?: string | null;
}

/**
 * Sync a page's BlockNote threads into block_comments.
 * Called after each Yjs threads-state save (debounced client-side).
 */
export async function syncBlockThreadsForPage(
  pageId: string,
  threads: ThreadSnapshot[],
): Promise<{ ok: boolean; synced: number; error?: string }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, synced: 0, error: "Unauthorised" };

  const supabase = await createAdminClient();

  const { data: page } = await supabase
    .from("workspace_pages")
    .select("org_id")
    .eq("id", pageId)
    .single();

  if (!page) return { ok: false, synced: 0, error: "Page not found" };
  const orgId = page.org_id as string;

  // Flatten thread → comment list for upsert. Each comment row carries
  // its parent_comment_id = thread root's first comment when applicable.
  // For simplicity in Phase 3, every comment in a thread is a peer (no
  // reply nesting) and shares the thread's block_id.
  //
  // BlockNote's first block has the literal id "initialBlockId" (string,
  // not UUID). Inserting that into block_comments.block_id (UUID column)
  // throws Postgres 22P02 and the entire upsert batch rolls back.
  // Coerce non-UUID block ids to null so the row still saves and the
  // editor's anchor falls back to quoted_text matching.
  const UUID_REGEX =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const sanitizeBlockId = (id: string | null) =>
    id && UUID_REGEX.test(id) ? id : null;

  const incomingIds = new Set<string>();
  const upserts: Array<Record<string, unknown>> = [];

  for (const thread of threads) {
    if (thread.deletedAt) continue;
    for (const c of thread.comments) {
      if (c.deletedAt) continue;
      incomingIds.add(c.id);
      const body = Array.isArray(c.body)
        ? c.body
        : [{ type: "text", text: String(c.body ?? "") }];
      upserts.push({
        id: c.id,
        org_id: orgId,
        page_id: pageId,
        block_id: sanitizeBlockId(thread.blockId),
        parent_comment_id: null,
        author_id: c.userId,
        content: body,
        quoted_text: null,
        resolved: thread.resolved,
        resolved_by: thread.resolvedBy ?? null,
        resolved_at: thread.resolvedAt ?? null,
        // Anchor range — Notion-parity. Stored on every comment in
        // the thread because each row needs to be self-describing for
        // simple SELECTs / external readers (BlockNote keeps the live
        // range in Yjs marks but that's not visible without parsing
        // the binary state). Both columns are nullable; the CHECK
        // constraint enforces that they're either both set or both
        // null.
        start_offset: thread.startOffset ?? null,
        end_offset: thread.endOffset ?? null,
        created_at: c.createdAt,
        updated_at: c.updatedAt,
      });
    }
  }

  let synced = 0;
  if (upserts.length > 0) {
    const { error: upsertError } = await supabase
      .from("block_comments")
      .upsert(upserts, { onConflict: "id" });
    if (upsertError) {
      console.error("[dual-write] block_comments upsert failed:", upsertError);
      return { ok: false, synced: 0, error: upsertError.message };
    }
    synced = upserts.length;
  }

  // NOTE: stale-comment delete reconciliation removed (was here pre-collab).
  //
  // With Yjs-backed real-time collaboration the editor's threadsMap is
  // shared across every connected tab. Each tab's threads-save effect
  // fires on *every* ydoc update — including remote keystrokes from
  // other users that have nothing to do with comments. Two tabs racing
  // their snapshots produced sub-second windows where one tab's
  // snapshot was missing a freshly-created thread, and this delete
  // path then hard-deleted the comment from block_comments. The
  // notification fired (Slack alert seen), the row briefly existed, and
  // then disappeared. Reproduces every time on a populated page.
  //
  // Hard deletes for thread/comment removal must come from an explicit
  // delete-comment server action instead (single-writer, no
  // reconciliation race). The existing flow already does this for the
  // page_comments-derived rows; thread deletes via BlockNote will get
  // the same treatment in a follow-up. In the meantime this function
  // is upsert-only — orphaned soft-deleted rows just sit in
  // block_comments and the read path filters them out via deletedAt.
  return { ok: true, synced };
}
