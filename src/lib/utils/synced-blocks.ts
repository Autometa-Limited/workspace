// Synced-block resolution layer.
//
// A synced block is a workspace_blocks row whose `synced_from_block_id`
// points at another (original) block. Its own content/children are
// ignored at render time — we substitute the original's subtree.
//
// This module is the single read-time entry point for that resolution
// so that page-load, MCP, and printing/export paths all behave the
// same way. Writes (creating a reference, deleting an original, etc.)
// live in src/lib/actions/workspace.ts.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { BlockNoteBlock } from "./blocks-to-content";

/**
 * Internal: load a block and every descendant of it as a BlockNote tree.
 * Used to materialise the content that a synced reference should render.
 *
 * Implemented as a recursive CTE so we hit the database once per
 * resolution regardless of subtree depth — important for the slash-menu
 * preview UX that may render many references on the same page.
 */
export async function loadBlockSubtree(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any, "public", any>,
  rootBlockId: string,
): Promise<BlockNoteBlock[]> {
  // Recursive CTE: start with the root, then walk parent_block_id
  // until we have the entire descendant set in one round-trip.
  const { data, error } = await supabase.rpc("load_block_subtree", {
    p_root_block_id: rootBlockId,
  });

  if (error) {
    // Fall back to a multi-query walk — slower, but guarantees the
    // feature degrades gracefully if the RPC isn't deployed yet on a
    // given environment (e.g. preview branches before migration runs).
    return loadBlockSubtreeFallback(supabase, rootBlockId);
  }

  return rowsToBlockNoteTree(data ?? [], rootBlockId);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function loadBlockSubtreeFallback(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any, "public", any>,
  rootBlockId: string,
): Promise<BlockNoteBlock[]> {
  const collected: DbBlockRow[] = [];
  const stack: string[] = [rootBlockId];

  while (stack.length > 0) {
    const ids = stack.splice(0, stack.length);
    const { data } = await supabase
      .from("workspace_blocks")
      .select(
        "id, type, properties, content, parent_block_id, position, synced_from_block_id",
      )
      .in(
        ids.length === 1 ? "id" : "parent_block_id",
        ids.length === 1 ? ids : ids,
      )
      .eq("is_archived", false);

    if (!data) break;
    collected.push(...(data as DbBlockRow[]));
    stack.push(...data.map((r) => r.id as string));
  }

  return rowsToBlockNoteTree(collected, rootBlockId);
}

interface DbBlockRow {
  id: string;
  type: string;
  properties: Record<string, unknown> | null;
  content: unknown[] | null;
  parent_block_id: string | null;
  position: number;
  synced_from_block_id: string | null;
}

/**
 * Build a BlockNote tree where the root id is treated as the children
 * of the synced reference (so the reference itself is replaced by the
 * original's *children*, not by the original block wrapper). This is
 * what the user sees: their reference acts like a transparent window
 * onto the original's contents.
 */
function rowsToBlockNoteTree(
  rows: DbBlockRow[],
  rootId: string,
): BlockNoteBlock[] {
  // Bucket by parent so build is O(n).
  const byParent = new Map<string | null, DbBlockRow[]>();
  for (const r of rows) {
    const key = r.parent_block_id ?? null;
    const bucket = byParent.get(key);
    if (bucket) bucket.push(r);
    else byParent.set(key, [r]);
  }
  for (const bucket of byParent.values()) {
    bucket.sort((a, b) => a.position - b.position);
  }

  const build = (parentId: string): BlockNoteBlock[] => {
    const bucket = byParent.get(parentId);
    if (!bucket) return [];
    return bucket.map((r) => ({
      id: r.id,
      type: r.type,
      props: (r.properties ?? {}) as Record<string, string | number | boolean>,
      content: (r.content ?? []) as BlockNoteBlock["content"],
      children: build(r.id),
    }));
  };

  // Return the root's children as the rendered tree. The root block
  // itself is the original "container"; its children are the synced
  // content the user wants to see in their reference's place.
  return build(rootId);
}

/**
 * Replace synced references in a freshly-loaded BlockNote tree with
 * their resolved content. Walks the tree recursively. Each reference
 * gets one round-trip; for pages with many references this could be
 * batched in future, but typical pages have ≤2 so we keep it simple.
 *
 * The reference block stays in the tree as the wrapper (it still has
 * its own id, so collaborative editing keeps working) — only its
 * `children` get replaced with the original's resolved subtree.
 */
export async function resolveSyncedBlocks(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any, "public", any>,
  blocks: BlockNoteBlock[],
  syncedFromMap: Map<string, string>,
): Promise<BlockNoteBlock[]> {
  if (syncedFromMap.size === 0) return blocks;

  const resolveRecursive = async (
    nodes: BlockNoteBlock[],
  ): Promise<BlockNoteBlock[]> => {
    return Promise.all(
      nodes.map(async (node) => {
        const originalId = syncedFromMap.get(node.id as string);
        if (originalId) {
          // Reference → replace children with the original's subtree.
          const resolvedChildren = await loadBlockSubtree(supabase, originalId);
          return {
            ...node,
            // Mark visually so the editor can render the "Synced from"
            // chip + colored border.
            props: {
              ...(node.props ?? {}),
              syncedFromBlockId: originalId,
            },
            children: resolvedChildren,
          };
        }
        // Not a reference — recurse into children unchanged.
        if (node.children && node.children.length > 0) {
          return { ...node, children: await resolveRecursive(node.children) };
        }
        return node;
      }),
    );
  };

  return resolveRecursive(blocks);
}
