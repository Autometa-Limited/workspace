/**
 * Workaround converter for the dual-write defect that left ~149 of 316
 * AI Labs pages with workspace_blocks rows that have correct type
 * metadata but empty `content: []` arrays. The original text still lives
 * in the legacy `workspace_pages.content` JSONB in a much simpler shape
 * — `{type, text}` — that pre-dates BlockNote's nested inline content
 * format. When the block-mirror rebuild comes back degenerate (every
 * block empty) we run this converter against the legacy JSONB so the
 * editor receives a valid BlockNote tree and the user sees their
 * content again. A backfill script will normalise workspace_blocks
 * later; until then this read-side patch keeps the pages legible.
 */

import { randomUUID } from "node:crypto";

interface LegacyBlock {
  type?: string;
  text?: string;
  [k: string]: unknown;
}

export interface BlockNoteBlock {
  id: string;
  type: string;
  props: Record<string, unknown>;
  content: unknown;
  children: BlockNoteBlock[];
}

const TEXT_BEARING_TYPES = new Set([
  "paragraph",
  "heading",
  "heading_1",
  "heading_2",
  "heading_3",
  "bulleted_list_item",
  "numbered_list_item",
  "checklist_item",
  "quote",
  "callout",
  "code",
  "code_block",
]);

const TYPE_MAP: Record<string, { type: string; props?: Record<string, unknown> }> = {
  paragraph: { type: "paragraph" },
  heading: { type: "heading", props: { level: 1 } },
  heading_1: { type: "heading", props: { level: 1 } },
  heading_2: { type: "heading", props: { level: 2 } },
  heading_3: { type: "heading", props: { level: 3 } },
  bulleted_list_item: { type: "bulletListItem" },
  numbered_list_item: { type: "numberedListItem" },
  checklist_item: { type: "checkListItem" },
  divider: { type: "divider" },
  quote: { type: "quote" },
  code: { type: "codeBlock" },
  code_block: { type: "codeBlock" },
  callout: { type: "callout" },
};

/**
 * Convert a single legacy block to a BlockNote block. Returns null when
 * the block isn't recognisable enough to render — caller skips silently
 * rather than dropping a placeholder into the editor.
 */
export function legacyBlockToBlockNote(
  block: unknown,
): BlockNoteBlock | null {
  if (!block || typeof block !== "object") return null;
  const lb = block as LegacyBlock;
  const legacyType = typeof lb.type === "string" ? lb.type : "paragraph";

  // Custom blocks (pageLink / databaseEmbed / linkedView / pageMention) are
  // already stored in shapes the editor understands as their own custom
  // block types; lift their `props` out as the new block's props.
  //
  // Earlier this used `const { type, text, ...rest } = lb` and assigned
  // `props: rest` — which left the original block's `id`, `props`, and
  // `children` keys sitting at the top level of the new block's props.
  // That nested the real prop under `props.props.pageId`, which is not
  // what block-editor's pageLink → pageMention conversion reads. The
  // pageId fell through to "" and every pageLink card rendered as
  // "Untitled" with a broken click target.
  const knownCustomTypes = new Set([
    "pageLink",
    "pageMention",
    "databaseEmbed",
    "linkedView",
    "syncedBlock",
  ]);
  if (knownCustomTypes.has(legacyType)) {
    return {
      id: randomUUID(),
      type: legacyType,
      props: (lb.props ?? {}) as Record<string, unknown>,
      content: [],
      children: [],
    };
  }

  const mapping = TYPE_MAP[legacyType];
  if (!mapping) {
    // Unknown type — stash as a paragraph so the user still sees the text
    // rather than losing it. Better than a hard skip.
    if (typeof lb.text === "string" && lb.text.length > 0) {
      return {
        id: randomUUID(),
        type: "paragraph",
        props: {},
        content: [{ type: "text", text: lb.text, styles: {} }],
        children: [],
      };
    }
    return null;
  }

  // Text-bearing blocks: wrap the legacy `text` field in BlockNote's
  // inline-runs shape. Empty `text` becomes empty content (the editor
  // renders a blank line, which matches what the user originally saw).
  if (TEXT_BEARING_TYPES.has(legacyType)) {
    const text = typeof lb.text === "string" ? lb.text : "";
    return {
      id: randomUUID(),
      type: mapping.type,
      props: { ...(mapping.props ?? {}) },
      content: text
        ? [{ type: "text", text, styles: {} }]
        : [],
      children: [],
    };
  }

  // Non-text blocks (divider) — no inline content needed.
  return {
    id: randomUUID(),
    type: mapping.type,
    props: { ...(mapping.props ?? {}) },
    content: [],
    children: [],
  };
}

export function legacyContentToBlockNote(
  legacy: unknown,
): BlockNoteBlock[] {
  if (!Array.isArray(legacy)) return [];
  const out: BlockNoteBlock[] = [];
  for (const blk of legacy) {
    const converted = legacyBlockToBlockNote(blk);
    if (converted) out.push(converted);
  }
  return out;
}

/**
 * Heuristic used by the read path: decide whether a workspace_blocks
 * rebuild is "degenerate" — i.e., every block has an empty inline
 * content array. Defensive: nested children are inspected too, so a
 * page made entirely of empty bullets at depth 2 is still flagged.
 */
export function hasAnyInlineContent(blocks: BlockNoteBlock[]): boolean {
  for (const b of blocks) {
    if (Array.isArray(b.content) && b.content.length > 0) return true;
    if (b.children?.length && hasAnyInlineContent(b.children)) return true;
  }
  return false;
}
