"use server";

/**
 * Emoji reactions on either an editor block or a comment thread.
 * Shared layer used by both the block-level reactions UI (BlockNote
 * hover button — separate follow-up) and the comments sidebar's
 * per-comment reaction bar.
 *
 * Storage: block_reactions table (migration 00069) — block_id XOR
 * comment_id, with UNIQUE (block_id, user_id, emoji) and
 * UNIQUE (comment_id, user_id, emoji) so each user contributes at
 * most one of each emoji per target.
 *
 * Server actions all check the caller's access to the underlying
 * page (a reaction is a write, even if light) and the page-level
 * Notion-style access gating (comment+ for comment reactions,
 * edit+ for block reactions — block reactions modify what others
 * see in the editor, so they're a stronger signal than a comment).
 */

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/data/common";
import { getViewerAccessForPage } from "./workspace";

export interface ReactionSummary {
  emoji: string;
  count: number;
  /** People IDs that reacted with this emoji. Bounded list — for big
   *  rooms the UI shows count and renders the full list on hover. */
  user_ids: string[];
  /** Whether the current viewer is in user_ids. Drives the "active"
   *  toggle state in the UI so a second click un-reacts. */
  viewer_reacted: boolean;
}

export type ReactionTarget =
  | { block_id: string }
  | { comment_id: string };

// Resolve the page_id behind a reaction target so we can run the
// page-level access check. block_id → workspace_blocks.page_id or
// .row_id; comment_id → block_comments.page_id.
async function resolvePageIdForTarget(
  supabase: Awaited<ReturnType<typeof createAdminClient>>,
  target: ReactionTarget,
): Promise<{ pageId: string; orgId: string } | null> {
  if ("block_id" in target) {
    const { data } = await supabase
      .from("workspace_blocks")
      .select("page_id, row_id, org_id")
      .eq("id", target.block_id)
      .maybeSingle();
    if (!data) return null;
    const pageId = (data.page_id ?? data.row_id) as string | null;
    if (!pageId) return null;
    return { pageId, orgId: data.org_id as string };
  }
  const { data } = await supabase
    .from("block_comments")
    .select("page_id, org_id")
    .eq("id", target.comment_id)
    .maybeSingle();
  if (!data?.page_id) return null;
  return { pageId: data.page_id as string, orgId: data.org_id as string };
}

/**
 * Toggle a reaction: if the (target, user, emoji) row already exists
 * delete it, otherwise insert. Returns the updated summary for this
 * target so the caller can re-render without a follow-up read.
 */
export async function toggleReaction(
  target: ReactionTarget,
  emoji: string,
): Promise<{ ok: boolean; reactions?: ReactionSummary[]; error?: string }> {
  if (!emoji) return { ok: false, error: "Missing emoji" };
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Not signed in" };
  const supabase = await createAdminClient();

  const resolved = await resolvePageIdForTarget(supabase, target);
  if (!resolved) return { ok: false, error: "Target not found" };
  if (resolved.orgId !== user.org_id) {
    return { ok: false, error: "Cross-org reaction" };
  }
  // Block reactions require edit+ (they change what others see in
  // the editor); comment reactions allow comment+ (they're inside
  // the discussion layer where comment-only viewers already engage).
  const access = await getViewerAccessForPage(resolved.pageId, user);
  if ("block_id" in target) {
    if (access !== "admin" && access !== "edit") {
      return { ok: false, error: "Not authorised" };
    }
  } else {
    if (
      access !== "admin" &&
      access !== "edit" &&
      access !== "comment"
    ) {
      return { ok: false, error: "Not authorised" };
    }
  }

  // Check existing row to decide insert vs delete. The UNIQUE
  // constraint would catch a duplicate insert but checking first
  // lets us flip behaviour without relying on an error code.
  const targetFilter =
    "block_id" in target
      ? { col: "block_id", val: target.block_id }
      : { col: "comment_id", val: target.comment_id };
  const { data: existing } = await supabase
    .from("block_reactions")
    .select("id")
    .eq(targetFilter.col, targetFilter.val)
    .eq("user_id", user.id)
    .eq("emoji", emoji)
    .maybeSingle();

  if (existing?.id) {
    await supabase.from("block_reactions").delete().eq("id", existing.id);
  } else {
    await supabase.from("block_reactions").insert({
      org_id: user.org_id,
      block_id: "block_id" in target ? target.block_id : null,
      comment_id: "comment_id" in target ? target.comment_id : null,
      user_id: user.id,
      emoji,
    });
  }

  const reactions = await listReactionsForTarget(target);
  // Revalidate the page so other tabs viewing the page pick up the
  // new count on next request. Cheap because the workspace page
  // payload is cached at the layout level.
  revalidatePath(`/org/[orgSlug]/workspace/${resolved.pageId}`, "page");
  return { ok: true, reactions };
}

/**
 * List all reactions for a single target. Used after a toggle for an
 * immediate re-render; for bulk hydration (all comments in a thread)
 * use listReactionsForComments.
 */
export async function listReactionsForTarget(
  target: ReactionTarget,
): Promise<ReactionSummary[]> {
  const user = await getCurrentUser();
  const supabase = await createAdminClient();
  const filter =
    "block_id" in target
      ? { col: "block_id", val: target.block_id }
      : { col: "comment_id", val: target.comment_id };
  const { data } = await supabase
    .from("block_reactions")
    .select("emoji, user_id")
    .eq(filter.col, filter.val);
  return groupReactions(data ?? [], user?.id);
}

/**
 * Hydrate reactions for many comments in one query. The sidebar
 * renders dozens of comments — batched to avoid an N+1.
 */
export async function listReactionsForComments(
  commentIds: string[],
): Promise<Record<string, ReactionSummary[]>> {
  if (commentIds.length === 0) return {};
  const user = await getCurrentUser();
  const supabase = await createAdminClient();
  const { data } = await supabase
    .from("block_reactions")
    .select("comment_id, emoji, user_id")
    .in("comment_id", commentIds);
  const rows = (data ?? []) as Array<{
    comment_id: string;
    emoji: string;
    user_id: string;
  }>;
  const byComment = new Map<string, Array<{ emoji: string; user_id: string }>>();
  for (const r of rows) {
    const list = byComment.get(r.comment_id) ?? [];
    list.push({ emoji: r.emoji, user_id: r.user_id });
    byComment.set(r.comment_id, list);
  }
  const out: Record<string, ReactionSummary[]> = {};
  for (const [commentId, rs] of byComment) {
    out[commentId] = groupReactions(rs, user?.id);
  }
  return out;
}

function groupReactions(
  rows: Array<{ emoji: string; user_id: string }>,
  viewerId: string | undefined,
): ReactionSummary[] {
  const buckets = new Map<string, ReactionSummary>();
  for (const r of rows) {
    const bucket = buckets.get(r.emoji) ?? {
      emoji: r.emoji,
      count: 0,
      user_ids: [],
      viewer_reacted: false,
    };
    bucket.count++;
    bucket.user_ids.push(r.user_id);
    if (viewerId && r.user_id === viewerId) bucket.viewer_reacted = true;
    buckets.set(r.emoji, bucket);
  }
  // Stable order: highest count first, then emoji string for ties.
  return Array.from(buckets.values()).sort(
    (a, b) => b.count - a.count || a.emoji.localeCompare(b.emoji),
  );
}
