// Walks a BlockNote content tree (array of blocks) and returns the unique
// set of page IDs referenced via pageMention inline content. Used to sync
// the page_references index whenever a page's content is saved.
//
// Block shape (simplified):
//   { type: "paragraph", content: [{ type: "pageMention", props: { pageId } }, ...], children?: [...] }
//
// This function is pure and defensive — bad data shouldn't throw.

export function extractPageMentions(content: unknown): string[] {
  // Standalone walk — does NOT require blocks to carry an `id` field. The
  // page_references index just needs the unique set of target page IDs;
  // the structural block context only matters for block_references
  // (which is what extractPageMentionsWithBlocks below is for).
  const ids = new Set<string>();

  const visit = (node: unknown) => {
    if (!node) return;
    if (Array.isArray(node)) {
      for (const n of node) visit(n);
      return;
    }
    if (typeof node !== "object") return;
    const obj = node as Record<string, unknown>;

    if (obj.type === "pageMention") {
      const props = obj.props as Record<string, unknown> | undefined;
      const pid = props?.pageId;
      if (typeof pid === "string" && pid) ids.add(pid);
    }

    if (Array.isArray(obj.children)) visit(obj.children);
    if (Array.isArray(obj.content)) visit(obj.content);
  };

  visit(content);
  return [...ids];
}

// Phase 4f support: same walk as extractPageMentions but tracks the
// enclosing block's id alongside each mention. Used by Phase 3
// dual-write into block_references, where source_block_id is required.
// A mention nested inside a block's children inherits the OUTERMOST
// block's id — that matches the BlockNote model where the page mention
// "belongs to" the line/paragraph that contains it. Nested children
// keep their own block id when they have one of their own.
export interface PageMentionRef {
  blockId: string;
  targetPageId: string;
}

export function extractPageMentionsWithBlocks(
  content: unknown,
): PageMentionRef[] {
  const out: PageMentionRef[] = [];
  // Dedupe on (blockId, targetPageId) — BlockNote can repeat the same
  // mention inside one block (rare, but defensively de-dup).
  const seen = new Set<string>();

  const visit = (node: unknown, currentBlockId: string | null) => {
    if (!node) return;
    if (Array.isArray(node)) {
      for (const n of node) visit(n, currentBlockId);
      return;
    }
    if (typeof node !== "object") return;
    const obj = node as Record<string, unknown>;

    // A node with its own id replaces the current block context as we
    // walk deeper. pageMention inline nodes don't have an id field, so
    // they correctly fall through and inherit the enclosing block.
    const ownId =
      typeof obj.id === "string" && obj.id ? (obj.id as string) : null;
    const blockId = ownId ?? currentBlockId;

    if (obj.type === "pageMention") {
      const props = obj.props as Record<string, unknown> | undefined;
      const pid = props?.pageId;
      if (typeof pid === "string" && pid && blockId) {
        const key = `${blockId}:${pid}`;
        if (!seen.has(key)) {
          seen.add(key);
          out.push({ blockId, targetPageId: pid });
        }
      }
    }

    if (Array.isArray(obj.children)) visit(obj.children, blockId);
    if (Array.isArray(obj.content)) visit(obj.content, blockId);
  };
  visit(content, null);
  return out;
}
