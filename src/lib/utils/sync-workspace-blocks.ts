/**
 * Phase 3 dual-write helper: rebuild workspace_blocks rows for a page
 * from the BlockNote content array. Called from updatePageContent after
 * the legacy JSONB write succeeds.
 *
 * Strategy: full replace per save (DELETE then INSERT). Each save is
 * already debounced by the editor, and dual-write is a temporary
 * rendering of the data — Phase 4 read-switch will eventually flip to
 * workspace_blocks as canonical and the JSONB write goes away.
 *
 * Failure model: best-effort. Legacy workspace_pages.content has
 * already been written when this runs, so a mirror failure logs but
 * doesn't drop user data. A future catch-up backfill (re-running this
 * helper) cleans drift the way migration 00076's catch-up did for the
 * FK column.
 *
 * Block-type mapping mirrors scripts/migrations/migrate-blocks.ts so
 * historical and live migrations produce identical row shapes. Keep
 * the two in sync when adding new block types.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

interface BlockNoteBlock {
  id?: string;
  type: string;
  props?: Record<string, unknown>;
  attrs?: Record<string, unknown>;
  content?: unknown;
  children?: BlockNoteBlock[];
}

const BLOCK_TYPE_MAP: Record<string, string> = {
  paragraph: "paragraph",
  heading: "heading_1", // refined via props.level below
  bulletListItem: "bulleted_list_item",
  numberedListItem: "numbered_list_item",
  checkListItem: "to_do",
  quote: "quote",
  codeBlock: "code",
  image: "image",
  video: "video",
  audio: "audio",
  file: "file",
  callout: "callout",
  pdf: "pdf",
  bookmark: "bookmark",
  toggle: "toggle",
  table: "table",
  divider: "divider",
};

function mapBlockType(
  blockNoteType: string,
  props: Record<string, unknown> = {},
): string {
  if (blockNoteType === "heading") {
    const level = props.level as number | undefined;
    if (level === 1) return "heading_1";
    if (level === 2) return "heading_2";
    if (level === 3) return "heading_3";
    return "heading_1";
  }
  return BLOCK_TYPE_MAP[blockNoteType] ?? "paragraph";
}

interface SyncResult {
  ok: boolean;
  inserted: number;
  error?: string;
}

/**
 * Rebuild workspace_blocks rows for a single page or database row.
 * Walks the BlockNote tree depth-first, preserving parent_block_id chain.
 * Existing rows for this page/row are deleted first.
 *
 * The `lane` parameter (Phase 4a) scopes the delete + insert to either
 * the primary editor ('main', default) or the trailing editor below an
 * inline database ('after'). Pages that host an inline DB have two
 * editors which save independently; without lane scoping, syncing one
 * would wipe the other's blocks.
 */
export type BlockLane = "main" | "after";

export async function syncWorkspaceBlocks(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any, "public", any>,
  pageId: string,
  content: unknown[],
  lane: BlockLane = "main",
): Promise<SyncResult> {
  const { data: page } = await supabase
    .from("workspace_pages")
    .select("org_id, page_type")
    .eq("id", pageId)
    .single();

  if (!page) {
    return { ok: false, inserted: 0, error: "Page not found" };
  }

  const isRow = page.page_type === "database_row";
  const orgId = page.org_id as string;

  // Delete existing rows for this page or row, scoped to the lane being
  // rebuilt. The two flavours (page vs row) never overlap, and within a
  // page the two lanes are independent — wiping 'main' must not touch
  // 'after' rows and vice versa.
  if (isRow) {
    await supabase
      .from("workspace_blocks")
      .delete()
      .eq("row_id", pageId)
      .eq("lane", lane);
  } else {
    await supabase
      .from("workspace_blocks")
      .delete()
      .eq("page_id", pageId)
      .eq("lane", lane);
  }

  if (!Array.isArray(content) || content.length === 0) {
    return { ok: true, inserted: 0 };
  }

  // Walk depth-first, recording parent chain. Inserts are sequential so
  // each child can reference its parent's just-generated id.
  let inserted = 0;
  const errors: string[] = [];

  async function insertList(
    blocks: BlockNoteBlock[],
    parentBlockId: string | null,
  ): Promise<void> {
    let position = 1000;
    for (const block of blocks) {
      const type = mapBlockType(
        block.type,
        (block.props ?? block.attrs) as Record<string, unknown>,
      );
      const rawProps: Record<string, unknown> = {
        ...(block.props ?? {}),
        ...(block.attrs ?? {}),
        original_blocknote_type: block.type,
      };

      // Synced-block specifics: the editor stores the source id as
      // a regular prop (so BlockNote can roundtrip it through Yjs +
      // its JSON), but the row layer keeps it as a dedicated column
      // for the FK + index in 00107. Extract it here so the prop
      // doesn't end up duplicated in both places — the column is the
      // source of truth and the resolver never reads back from props.
      const syncedFromBlockIdRaw = rawProps.syncedFromBlockId;
      const syncedFromBlockId =
        typeof syncedFromBlockIdRaw === "string" && syncedFromBlockIdRaw
          ? syncedFromBlockIdRaw
          : null;
      const properties = { ...rawProps };
      delete properties.syncedFromBlockId;

      const { data, error } = await supabase
        .from("workspace_blocks")
        .insert({
          org_id: orgId,
          page_id: isRow ? null : pageId,
          row_id: isRow ? pageId : null,
          parent_block_id: parentBlockId,
          type,
          properties,
          content: block.content ?? [],
          position,
          lane,
          synced_from_block_id: syncedFromBlockId,
        })
        .select("id")
        .single();

      if (error) {
        errors.push(`type=${type}: ${error.message}`);
        position += 1000;
        continue;
      }
      inserted++;

      if (block.children && block.children.length > 0) {
        await insertList(block.children, data!.id as string);
      }
      position += 1000;
    }
  }

  await insertList(content as BlockNoteBlock[], null);

  if (errors.length > 0) {
    return { ok: false, inserted, error: errors.join("; ") };
  }
  return { ok: true, inserted };
}
