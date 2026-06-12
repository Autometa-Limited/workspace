/**
 * Phase 4a read-switch helper: rebuild a BlockNote content tree from
 * workspace_blocks rows. Inverse of syncWorkspaceBlocks.
 *
 * Strategy: one query for all rows on the page (filtered by lane),
 * then bucket by parent_block_id and walk recursively to produce the
 * nested BlockNote shape. parent_block_id=null entries are roots.
 *
 * The original_blocknote_type stamped into properties at write time
 * is the source of truth for the BlockNote `type` field — it preserves
 * the editor's exact type even when multiple BlockNote types map to
 * the same workspace_blocks enum (e.g. heading_1/2/3).
 */
/* eslint-disable @typescript-eslint/no-explicit-any */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { BlockLane } from "./sync-workspace-blocks";

interface DbBlockRow {
  id: string;
  type: string;
  properties: Record<string, unknown> | null;
  content: unknown;
  parent_block_id: string | null;
  position: number;
  synced_from_block_id?: string | null;
}

export interface BlockNoteBlock {
  id: string;
  type: string;
  props: Record<string, unknown>;
  content: unknown;
  children: BlockNoteBlock[];
}

// Reverse of mapBlockType in sync-workspace-blocks. Used as a fallback
// when properties.original_blocknote_type is missing (backfilled rows
// or older inserts). Headings are normalised to "heading" — the level
// lives in props.level, mirroring the BlockNote schema.
const REVERSE_BLOCK_TYPE_MAP: Record<string, string> = {
  paragraph: "paragraph",
  heading_1: "heading",
  heading_2: "heading",
  heading_3: "heading",
  bulleted_list_item: "bulletListItem",
  numbered_list_item: "numberedListItem",
  to_do: "checkListItem",
  quote: "quote",
  code: "codeBlock",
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

// Some pre-2026-05 sync runs stamped the workspace_blocks enum value
// ("heading_1", "heading_2", "heading_3", "bulleted_list_item", etc.)
// straight into properties.original_blocknote_type instead of the
// canonical BlockNote type. Reading those rows handed the editor an
// unknown type, which crashes ProseMirror with "Cannot read properties
// of undefined (reading 'isInGroup')" inside replaceBlocks. Normalize
// here so the editor only ever sees types its schema understands.
const LEGACY_TYPE_NORMALIZER: Record<
  string,
  { type: string; addProps?: Record<string, unknown> }
> = {
  heading_1: { type: "heading", addProps: { level: 1 } },
  heading_2: { type: "heading", addProps: { level: 2 } },
  heading_3: { type: "heading", addProps: { level: 3 } },
  bulleted_list_item: { type: "bulletListItem" },
  numbered_list_item: { type: "numberedListItem" },
  to_do: { type: "checkListItem" },
  code: { type: "codeBlock" },
};

function rowToBlockNote(row: DbBlockRow): BlockNoteBlock {
  const props = (row.properties as Record<string, unknown>) ?? {};
  const rawBlockNoteType =
    typeof props.original_blocknote_type === "string"
      ? (props.original_blocknote_type as string)
      : (REVERSE_BLOCK_TYPE_MAP[row.type] ?? "paragraph");

  const normalized = LEGACY_TYPE_NORMALIZER[rawBlockNoteType];
  const blockNoteType = normalized?.type ?? rawBlockNoteType;

  // Strip our internal stash from props before handing back to the
  // editor — original_blocknote_type was a write-side breadcrumb only.
  const cleanProps = { ...props, ...(normalized?.addProps ?? {}) };
  delete cleanProps.original_blocknote_type;

  // Synced reference: the column is the source of truth (sync layer
  // writes it from props at save time and removes the prop). On read
  // we surface it back as a prop so the editor's SyncedBlock React
  // component receives it without having to fetch the column itself.
  if (row.synced_from_block_id) {
    cleanProps.syncedFromBlockId = row.synced_from_block_id;
  }

  return {
    id: row.id,
    type: blockNoteType,
    props: cleanProps,
    content: row.content ?? [],
    children: [],
  };
}

export async function loadPageContentFromBlocks(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any, "public", any>,
  pageId: string,
  lane: BlockLane = "main",
  isRow = false,
): Promise<BlockNoteBlock[]> {
  const filterColumn = isRow ? "row_id" : "page_id";
  const { data, error } = await supabase
    .from("workspace_blocks")
    .select(
      "id, type, properties, content, parent_block_id, position, synced_from_block_id",
    )
    .eq(filterColumn, pageId)
    .eq("lane", lane)
    .eq("is_archived", false)
    .order("position");

  if (error) {
    console.error("[Phase 4a] loadPageContentFromBlocks failed:", error);
    return [];
  }

  const rows = (data ?? []) as DbBlockRow[];
  if (rows.length === 0) return [];

  // Bucket rows by parent_block_id so the recursive build is O(n).
  const byParent = new Map<string | null, DbBlockRow[]>();
  for (const r of rows) {
    const key = r.parent_block_id ?? null;
    const bucket = byParent.get(key);
    if (bucket) bucket.push(r);
    else byParent.set(key, [r]);
  }
  // Each bucket is already in position order from the SQL ORDER BY,
  // but defensive sort in case the order_by didn't apply (e.g. nested
  // rows getting interleaved by another query path).
  for (const bucket of byParent.values()) {
    bucket.sort((a, b) => a.position - b.position);
  }

  const build = (parentId: string | null): BlockNoteBlock[] => {
    const bucket = byParent.get(parentId);
    if (!bucket) return [];
    return bucket.map((r) => {
      const node = rowToBlockNote(r);
      node.children = build(r.id);
      return node;
    });
  };

  // Synced references intentionally are NOT child-substituted at the
  // editor read path: the SyncedBlock React component renders its own
  // self-contained card (link to source + preview snippet), and any
  // `children` we attach here would render BELOW that card and double
  // up the content. Export / MCP / printing paths that want the fully
  // inlined content should call resolveSyncedBlocks() from
  // ./synced-blocks explicitly. The editor needs only the
  // syncedFromBlockId prop, which rowToBlockNote already surfaces.
  return build(null);
}
