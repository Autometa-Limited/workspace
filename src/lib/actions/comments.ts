"use server";

import { createAdminClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/data/common";
import { revalidatePath, updateTag } from "next/cache";
import { createNotification } from "./notifications";
import { getViewerAccessForPage } from "./workspace";

export interface CommentAttachment {
  url: string;
  name: string;
  type: "image" | "video" | "file";
  size?: number;
}

export interface PageComment {
  id: string;
  page_id: string;
  author_id: string;
  content: string;
  quoted_text: string | null;
  parent_comment_id: string | null;
  resolved: boolean;
  created_at: string;
  updated_at: string;
  attachments?: CommentAttachment[];
  author?: { id: string; name: string };
  page?: { id: string; title: string };
  // Block-level anchor (Notion-parity). When set, the highlight renderer
  // resolves the block by id and walks the offsets directly, so the
  // highlight survives mid-text edits that would defeat quoted_text
  // substring matching. Null on legacy rows — quoted_text is the fallback.
  block_id: string | null;
  start_offset: number | null;
  end_offset: number | null;
}

export interface CommentAnchor {
  blockId: string;
  startOffset: number;
  endOffset: number;
}

// Convert block_comments.content (rich-text JSONB array) back to the plain
// string PageComment.content expects. Mirrors the shape Phase 2 backfill
// 00074 produced: [{ type: "text", text: "..." }, ...]. Defensive against
// unexpected shapes — joins all text fragments, falls back to "" on parse
// errors so a single malformed row doesn't drop every comment on the page.
function richTextToPlain(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((node) => {
      if (typeof node === "string") return node;
      if (
        node &&
        typeof node === "object" &&
        "text" in node &&
        typeof (node as { text: unknown }).text === "string"
      ) {
        return (node as { text: string }).text;
      }
      return "";
    })
    .join("");
}

export async function getPageComments(pageId: string): Promise<PageComment[]> {
  const user = await getCurrentUser();
  if (!user) return [];

  const supabase = await createAdminClient();

  const { data, error } = await supabase
    .from("block_comments")
    .select("*, author:people!block_comments_author_id_fkey(id, name)")
    .eq("page_id", pageId)
    .order("created_at", { ascending: true });

  if (error) {
    console.error("Error fetching block_comments (page reads):", error);
    return [];
  }

  return (data || []).map((row) => ({
    id: row.id,
    page_id: row.page_id,
    author_id: row.author_id,
    content: richTextToPlain(row.content),
    quoted_text: row.quoted_text,
    parent_comment_id: row.parent_comment_id,
    resolved: row.resolved,
    created_at: row.created_at,
    updated_at: row.updated_at,
    attachments: (row.attachments as CommentAttachment[]) ?? [],
    author: row.author
      ? { id: row.author.id, name: row.author.name }
      : undefined,
    block_id: row.block_id ?? null,
    start_offset: row.start_offset ?? null,
    end_offset: row.end_offset ?? null,
  })) as PageComment[];
}

export async function getPageCommentCount(pageId: string): Promise<number> {
  const supabase = await createAdminClient();

  const { count, error } = await supabase
    .from("block_comments")
    .select("id", { count: "exact", head: true })
    .eq("page_id", pageId);

  if (error) return 0;
  return count || 0;
}

export async function createPageComment(
  pageId: string,
  content: string,
  parentCommentId?: string,
  quotedText?: string,
  attachments?: CommentAttachment[],
  anchor?: CommentAnchor,
): Promise<PageComment | null> {
  const user = await getCurrentUser();
  if (!user) return null;

  // Block comments require comment+ access. Read-only viewers can see
  // existing threads but cannot post. canEditWorkspacePage covers the
  // strict edit/admin case; we relax to also permit "comment".
  const access = await getViewerAccessForPage(pageId, user);
  if (access !== "admin" && access !== "edit" && access !== "comment") {
    return null;
  }

  const supabase = await createAdminClient();

  const { data: page } = await supabase
    .from("workspace_pages")
    .select("id, title, created_by, org_id, parent_id")
    .eq("id", pageId)
    .single();
  if (!page) return null;

  // Anchor columns are gated by the block_comments_anchor_range_check
  // CHECK constraint (migration 00091): all three fields must be set or
  // all three null. Reject malformed anchors silently to keep the comment
  // creation path robust — the row falls back to quoted_text matching.
  //
  // BlockNote seeds the first block of a fresh document with the literal
  // ID "initialBlockId" (string, not UUID). Selecting text in that block
  // and inserting straight into block_comments.block_id (UUID column)
  // throws Postgres 22P02 "invalid input syntax for type uuid" — the
  // server action then returns null and the user sees "comment didn't
  // post". UUID-shape check below treats any non-UUID blockId as
  // anchor-less, so the comment still saves with quoted_text matching.
  const UUID_REGEX =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const validAnchor =
    anchor &&
    typeof anchor.blockId === "string" &&
    UUID_REGEX.test(anchor.blockId) &&
    Number.isInteger(anchor.startOffset) &&
    Number.isInteger(anchor.endOffset) &&
    anchor.startOffset >= 0 &&
    anchor.endOffset >= anchor.startOffset
      ? anchor
      : null;

  const { data, error } = await supabase
    .from("block_comments")
    .insert({
      org_id: page.org_id,
      page_id: pageId,
      block_id: validAnchor?.blockId ?? null,
      parent_comment_id: parentCommentId || null,
      author_id: user.id,
      content: [{ type: "text", text: content }],
      quoted_text: quotedText || null,
      resolved: false,
      attachments: attachments && attachments.length > 0 ? attachments : [],
      start_offset: validAnchor?.startOffset ?? null,
      end_offset: validAnchor?.endOffset ?? null,
    })
    .select("*, author:people!block_comments_author_id_fkey(id, name)")
    .single();

  if (error || !data) {
    console.error("Error creating comment:", error);
    return null;
  }

  try {
    // Independent reads: the org slug (for the link), the parent comment's
    // author (the reply target), and every other participant on the page.
    // Fetch them together — one cross-region round-trip instead of three
    // sequential ones (the per-hop ~130ms adds up on every comment post).
    const [orgSlug, parentCommentResult, otherCommentsResult] =
      await Promise.all([
        getOrgSlugById(supabase, page.org_id),
        parentCommentId
          ? supabase
              .from("block_comments")
              .select("author_id")
              .eq("id", parentCommentId)
              .single()
          : Promise.resolve({ data: null as { author_id: string } | null }),
        supabase
          .from("block_comments")
          .select("author_id")
          .eq("page_id", pageId)
          .neq("author_id", user.id),
      ]);
    const link = `/org/${orgSlug}/workspace/${pageId}`;

    // Build the deduped recipient list, preserving the original priority:
    // page author → parent-comment author → other participants. The
    // parent-comment author reads as "replied"; everyone else "commented" —
    // but the page author always reads as "commented" even when they also
    // authored the parent comment (the page-author branch claimed them first).
    const pageAuthor =
      page.created_by && page.created_by !== user.id ? page.created_by : null;
    const parentAuthorRaw = (
      parentCommentResult.data as { author_id: string } | null
    )?.author_id;
    const parentAuthor =
      parentAuthorRaw && parentAuthorRaw !== user.id ? parentAuthorRaw : null;

    const recipients: string[] = [];
    const seen = new Set<string>();
    const addRecipient = (id: string | null) => {
      if (id && !seen.has(id)) {
        seen.add(id);
        recipients.push(id);
      }
    };
    addRecipient(pageAuthor);
    addRecipient(parentAuthor);
    for (const c of (otherCommentsResult.data ?? []) as {
      author_id: string;
    }[]) {
      if (c.author_id !== user.id) addRecipient(c.author_id);
    }

    // Each notification is independent and the dedup is already resolved —
    // fire them concurrently instead of one sequential await per recipient.
    await Promise.all(
      recipients.map((rid) =>
        createNotification(
          rid,
          page.org_id,
          "workspace_comment",
          rid === parentAuthor && rid !== pageAuthor
            ? `${user.name} replied to your comment on "${page.title}"`
            : `${user.name} commented on "${page.title}"`,
          content.slice(0, 120),
          link,
        ),
      ),
    );
  } catch (err) {
    console.error("Error sending comment notifications:", err);
  }

  revalidatePath("/org");
  updateTag("page-comment-count");
  return {
    id: data.id,
    page_id: data.page_id,
    author_id: data.author_id,
    content: richTextToPlain(data.content),
    quoted_text: data.quoted_text,
    parent_comment_id: data.parent_comment_id,
    resolved: data.resolved,
    created_at: data.created_at,
    updated_at: data.updated_at,
    attachments: (data.attachments as CommentAttachment[]) ?? [],
    author: data.author
      ? { id: data.author.id, name: data.author.name }
      : undefined,
    block_id: data.block_id ?? null,
    start_offset: data.start_offset ?? null,
    end_offset: data.end_offset ?? null,
  };
}

async function getOrgSlugById(
  supabase: Awaited<ReturnType<typeof createAdminClient>>,
  orgId: string,
): Promise<string> {
  const { data } = await supabase
    .from("organizations")
    .select("slug")
    .eq("id", orgId)
    .single();
  return data?.slug || "";
}

export async function updatePageComment(
  commentId: string,
  content: string,
  // Optional attachments — when provided, replace the existing
  // attachments array on the row. When omitted (legacy 1-arg callers),
  // the column is left alone so old code paths don't accidentally
  // wipe attachments off existing comments.
  attachments?: Array<{
    url: string;
    name: string;
    type: "image" | "video" | "file";
    size?: number;
  }>,
): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user) return false;

  const supabase = await createAdminClient();

  const updates: Record<string, unknown> = {
    content: [{ type: "text", text: content }],
  };
  if (attachments !== undefined) {
    updates.attachments = attachments;
  }

  const { error } = await supabase
    .from("block_comments")
    .update(updates)
    .eq("id", commentId)
    .eq("author_id", user.id);

  if (error) {
    console.error("Error updating comment:", error);
    return false;
  }

  revalidatePath("/org");
  updateTag("page-comment-count");
  return true;
}

export async function deletePageComment(commentId: string): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user) return false;

  const supabase = await createAdminClient();

  const { error } = await supabase
    .from("block_comments")
    .delete()
    .eq("id", commentId)
    .eq("author_id", user.id);

  if (error) {
    console.error("Error deleting comment:", error);
    return false;
  }

  revalidatePath("/org");
  updateTag("page-comment-count");
  return true;
}

export async function resolveComment(
  commentId: string,
  resolved: boolean,
): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user) return false;

  const supabase = await createAdminClient();

  const patch: Record<string, unknown> = { resolved };
  if (resolved) {
    patch.resolved_by = user.id;
    patch.resolved_at = new Date().toISOString();
  } else {
    patch.resolved_by = null;
    patch.resolved_at = null;
  }
  const { error } = await supabase
    .from("block_comments")
    .update(patch)
    .eq("id", commentId);

  if (error) {
    console.error("Error resolving comment:", error);
    return false;
  }

  revalidatePath("/org");
  updateTag("page-comment-count");
  return true;
}
