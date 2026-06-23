/**
 * Notion → workspace import helpers.
 *
 * Extracted from the one-off reconciliation scripts (scripts/import-*.mjs) into
 * a tested, reusable module. Two concerns:
 *
 *  1. preprocessNotionMarkdown — clean the "Notion-flavored markdown" returned
 *     by the Notion MCP `fetch` tool (which embeds HTML-ish artifacts like
 *     <span>, <br>, <empty-block/> and <table>) into plain GFM-ish markdown the
 *     canonical markdownToBlockNote converter understands.
 *
 *  2. block builders — pageLink / column / columnList / image blocks + recursive
 *     id assignment, matching the exact BlockNote shapes the editor re-seeds
 *     from (see project memory: the editor only round-trips pageMention-in-
 *     paragraph and native columnList; every block needs an id + full props +
 *     children).
 *
 * Pure functions, no I/O. Safe to import from server actions, MCP tools, or
 * the standalone migration scripts' TS equivalents.
 */

import { markdownToBlockNote, type BlockNoteBlock } from "@/lib/utils/markdown-to-blocknote";

// ── 1. Notion-flavored markdown preprocessor ────────────────────────────────

/**
 * Strip the HTML-ish artifacts the Notion MCP embeds so the markdown converter
 * sees clean GFM. Order matters: tables are extracted before <br>/<span> so the
 * cell HTML inside them is handled by the table pass, not the generic strippers.
 */
export function preprocessNotionMarkdown(md: string): string {
  if (!md) return "";
  return (
    md
      // HTML tables → bullet lines ("- a | b | c"), one per <tr>. The converter
      // has no table support, so this keeps the data legible instead of dumping
      // raw <table> HTML into a paragraph.
      .replace(/<table\b[^>]*>([\s\S]*?)<\/table>/gi, (_m, body: string) => {
        const rows = [...body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map((r) =>
          [...r[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)]
            .map((c) => c[1].replace(/<[^>]+>/g, "").trim())
            .join(" | "),
        );
        return "\n" + rows.map((r) => `- ${r}`).join("\n") + "\n";
      })
      // Notion's empty spacer blocks — drop entirely.
      .replace(/<empty-block\s*\/?>(?:<\/empty-block>)?/gi, "")
      // Hard breaks → real newlines.
      .replace(/<br\s*\/?>/gi, "\n")
      // Inline annotation wrappers (discussion-urls, underline, color, …) — keep
      // the inner text, drop the tag.
      .replace(/<span\b[^>]*>/gi, "")
      .replace(/<\/span>/gi, "")
  );
}

// ── 2. BlockNote block builders (editor-native shapes) ──────────────────────

// Stryker disable all: pure environment detection. The non-crypto branch is
// unreachable in the test runtime (crypto.randomUUID always exists), so these
// mutants are equivalent/untestable — excluding them keeps the score honest.
const uuid = (): string =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : // deterministic-ish fallback for non-crypto runtimes (tests use crypto)
      "id-" + Math.random().toString(16).slice(2);
// Stryker restore all

/** A block-level link to another page (sub-page block), as the editor stores it. */
export function pageLinkBlock(pageId: string): BlockNoteBlock {
  return { id: uuid(), type: "pageLink", props: { pageId }, children: [] } as unknown as BlockNoteBlock;
}

/** A column wrapping child blocks (width 1 = equal split). */
export function columnBlock(children: BlockNoteBlock[]): BlockNoteBlock {
  return { id: uuid(), type: "column", props: { width: 1 }, children } as unknown as BlockNoteBlock;
}

/** A columnList wrapping ≥2 columns. */
export function columnListBlock(columns: BlockNoteBlock[]): BlockNoteBlock {
  return { id: uuid(), type: "columnList", props: {}, children: columns } as unknown as BlockNoteBlock;
}

/** An inline pageMention paragraph — the shape the editor round-trips cleanly. */
export function pageMentionParagraph(pageId: string): BlockNoteBlock {
  return {
    id: uuid(),
    type: "paragraph",
    props: { textColor: "default", textAlignment: "left", backgroundColor: "default" },
    content: [{ type: "pageMention", props: { pageId, pageIcon: "", pageTitle: "" } }],
    children: [],
  } as unknown as BlockNoteBlock;
}

/** Recursively stamp a unique id + ensure props/children on every block. */
export function addBlockIds(blocks: BlockNoteBlock[]): BlockNoteBlock[] {
  for (const b of blocks as unknown as Array<Record<string, unknown>>) {
    b.id = uuid();
    if (!b.props) b.props = {};
    if (Array.isArray(b.children) && b.children.length) {
      addBlockIds(b.children as BlockNoteBlock[]);
    } else if (b.children) {
      delete b.children;
    }
  }
  return blocks;
}

/**
 * Full Notion-markdown → BlockNote pipeline: clean artifacts, convert with the
 * canonical converter, then stamp ids so the result is directly seedable into
 * workspace_pages.content.
 */
export function notionMarkdownToBlocks(md: string): BlockNoteBlock[] {
  return addBlockIds(markdownToBlockNote(preprocessNotionMarkdown(md)));
}

/** Find every image block (recursively) — used by the re-host walk. */
export function collectImageBlocks(blocks: BlockNoteBlock[]): BlockNoteBlock[] {
  const out: BlockNoteBlock[] = [];
  const walk = (arr: BlockNoteBlock[]) => {
    for (const b of arr) {
      if ((b as { type?: string }).type === "image") out.push(b);
      const children = (b as { children?: BlockNoteBlock[] }).children;
      if (Array.isArray(children) && children.length) walk(children);
    }
  };
  walk(blocks);
  return out;
}
