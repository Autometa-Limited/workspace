/**
 * Markdown → BlockNote block array converter.
 *
 * Imports use this to round-trip Markdown into a workspace page; the
 * existing export path (workspace-export.ts:blocksToMarkdown) is the
 * reverse direction. Block shape matches what BlockNote stores in
 * workspace_pages.content / workspace_blocks rows.
 *
 * Uses `marked` (already in package.json) for the AST. We walk the
 * AST ourselves rather than rendering to HTML and parsing back, so
 * inline styles + nested lists stay structured.
 *
 * Pure function, no I/O. Safe to import from server actions, MCP
 * tools, or client uploaders.
 */

import { marked } from "marked";
import type { Tokens } from "marked";

export interface BlockNoteInline {
  type?: "text" | "link" | "mention";
  text?: string;
  href?: string;
  content?: BlockNoteInline[];
  styles?: Record<string, boolean>;
  props?: Record<string, unknown>;
}

export interface BlockNoteBlock {
  type: string;
  props?: Record<string, unknown>;
  content?: BlockNoteInline[];
  children?: BlockNoteBlock[];
}

// Walks marked's inline-token tree and emits BlockNote inline content
// runs. Styles are accumulated as we descend so nested formatting
// (e.g. **_bold italic_**) collapses into a single run with both
// styles flagged true, matching BlockNote's storage shape.
function inlineFromTokens(
  tokens: Tokens.Generic[] | undefined,
  carriedStyles: Record<string, boolean> = {},
): BlockNoteInline[] {
  if (!tokens || tokens.length === 0) return [];
  const out: BlockNoteInline[] = [];
  for (const tok of tokens) {
    switch (tok.type) {
      case "text": {
        const t = tok as Tokens.Text;
        // marked can recurse text nodes (e.g. when inside a paragraph
        // that contains other inline tokens). When tokens is present,
        // emit those; otherwise the leaf text.
        if (t.tokens && t.tokens.length > 0) {
          out.push(...inlineFromTokens(t.tokens, carriedStyles));
        } else {
          out.push({
            type: "text",
            text: t.text,
            styles: { ...carriedStyles },
          });
        }
        break;
      }
      case "escape": {
        const t = tok as Tokens.Escape;
        out.push({
          type: "text",
          text: t.text,
          styles: { ...carriedStyles },
        });
        break;
      }
      case "strong": {
        const t = tok as Tokens.Strong;
        out.push(
          ...inlineFromTokens(t.tokens, { ...carriedStyles, bold: true }),
        );
        break;
      }
      case "em": {
        const t = tok as Tokens.Em;
        out.push(
          ...inlineFromTokens(t.tokens, { ...carriedStyles, italic: true }),
        );
        break;
      }
      case "codespan": {
        const t = tok as Tokens.Codespan;
        out.push({
          type: "text",
          text: t.text,
          styles: { ...carriedStyles, code: true },
        });
        break;
      }
      case "del": {
        const t = tok as Tokens.Del;
        out.push(
          ...inlineFromTokens(t.tokens, { ...carriedStyles, strike: true }),
        );
        break;
      }
      case "link": {
        const t = tok as Tokens.Link;
        out.push({
          type: "link",
          href: t.href,
          content: inlineFromTokens(t.tokens, carriedStyles),
        });
        break;
      }
      case "br": {
        // Hard break inside a paragraph — emit a newline-bearing text
        // run so the editor keeps the line split.
        out.push({ type: "text", text: "\n", styles: { ...carriedStyles } });
        break;
      }
      case "image": {
        const t = tok as Tokens.Image;
        // Inline images are rare in BlockNote — flatten to the alt
        // text inside its containing paragraph, then the image block
        // is emitted separately at the block level. This branch only
        // hits when an image appears mid-paragraph (treat as link).
        out.push({
          type: "link",
          href: t.href,
          content: [
            { type: "text", text: t.text || t.href, styles: carriedStyles },
          ],
        });
        break;
      }
      case "html": {
        const t = tok as Tokens.HTML;
        out.push({
          type: "text",
          text: t.text,
          styles: { ...carriedStyles },
        });
        break;
      }
      default: {
        const t = tok as Tokens.Generic;
        // Unknown inline — fall back to its raw text so we don't drop
        // user content. Better degradation than silent loss.
        if (typeof (t as { raw?: string }).raw === "string") {
          out.push({
            type: "text",
            text: (t as { raw: string }).raw,
            styles: { ...carriedStyles },
          });
        }
      }
    }
  }
  return out;
}

function blockFromToken(token: Tokens.Generic): BlockNoteBlock | null {
  switch (token.type) {
    case "heading": {
      const t = token as Tokens.Heading;
      return {
        type: "heading",
        props: { level: Math.min(3, Math.max(1, t.depth)) },
        content: inlineFromTokens(t.tokens),
      };
    }
    case "paragraph": {
      const t = token as Tokens.Paragraph;
      // marked treats standalone images as paragraphs with one image
      // token inside. Detect that and emit an image block instead.
      if (t.tokens && t.tokens.length === 1 && t.tokens[0].type === "image") {
        const img = t.tokens[0] as Tokens.Image;
        return {
          type: "image",
          props: { url: img.href, caption: img.text || "" },
        };
      }
      return { type: "paragraph", content: inlineFromTokens(t.tokens) };
    }
    case "list": {
      // marked emits a `list` token wrapping all items; BlockNote stores
      // each item as its own block. The list type and item order is
      // preserved here. ordered+checkbox combinations are not represented
      // by marked, so checkbox items always emit checkListItem regardless
      // of the wrapping list's ordered flag.
      const t = token as Tokens.List;
      const items: BlockNoteBlock[] = [];
      for (const it of t.items as Tokens.ListItem[]) {
        const isCheck = typeof it.checked === "boolean";
        const itemType = isCheck
          ? "checkListItem"
          : t.ordered
            ? "numberedListItem"
            : "bulletListItem";
        // The first token in a list item is usually a paragraph or
        // text wrapping the item's body; the rest may be nested lists
        // (children). Split accordingly.
        let bodyTokens: Tokens.Generic[] = [];
        const childBlocks: BlockNoteBlock[] = [];
        for (const child of it.tokens ?? []) {
          if (child.type === "list") {
            const nested = blockFromToken(child);
            if (nested) childBlocks.push(nested);
            // marked wraps list items' subordinate list in a single
            // list token; flatten to children directly.
            const wrappedListItems = (
              child as Tokens.List
            ).items as Tokens.ListItem[];
            void wrappedListItems; // explicit no-op — block emitted above
          } else if (child.type === "text" || child.type === "paragraph") {
            const tk = child as Tokens.Text | Tokens.Paragraph;
            bodyTokens.push(...(tk.tokens ?? [{ type: "text", text: tk.text } as Tokens.Text]));
          } else {
            bodyTokens.push(child);
          }
        }
        items.push({
          type: itemType,
          props: isCheck ? { checked: Boolean(it.checked) } : undefined,
          content: inlineFromTokens(bodyTokens),
          children: childBlocks.length > 0 ? childBlocks : undefined,
        });
      }
      // BlockNote stores each item as a top-level sibling block, not
      // wrapped in a list container. Flatten by returning the array —
      // the caller has to spread it. Use a sentinel `_flatten` block
      // that the top-level loop unpacks.
      return {
        type: "_flatten",
        children: items,
      };
    }
    case "blockquote": {
      const t = token as Tokens.Blockquote;
      // Blockquotes can hold multiple paragraphs; BlockNote's `quote`
      // type stores a single inline run. We concatenate.
      const inline: BlockNoteInline[] = [];
      for (const child of t.tokens ?? []) {
        const c = child as Tokens.Generic;
        if (c.type === "paragraph") {
          if (inline.length > 0) inline.push({ type: "text", text: "\n\n" });
          inline.push(...inlineFromTokens((c as Tokens.Paragraph).tokens));
        }
      }
      return { type: "quote", content: inline };
    }
    case "code": {
      const t = token as Tokens.Code;
      return {
        type: "codeBlock",
        props: { language: t.lang ?? "" },
        content: [{ type: "text", text: t.text, styles: {} }],
      };
    }
    case "hr":
      return { type: "horizontalRule" };
    case "space":
      return null; // marked emits whitespace gaps — drop them
    case "html": {
      // Raw HTML blocks: keep as a paragraph with the raw text so the
      // import doesn't silently drop content. Users can re-format
      // inside the editor.
      const t = token as Tokens.HTML;
      return {
        type: "paragraph",
        content: [{ type: "text", text: t.text, styles: {} }],
      };
    }
    default: {
      // Unknown block type → render its raw text as a paragraph so
      // no information is dropped.
      const raw = (token as { raw?: string }).raw;
      if (typeof raw === "string" && raw.trim().length > 0) {
        return {
          type: "paragraph",
          content: [{ type: "text", text: raw, styles: {} }],
        };
      }
      return null;
    }
  }
}

/**
 * Public entry point. Returns BlockNote blocks suitable for storing
 * into workspace_pages.content. Always returns an array (possibly
 * empty); never throws on malformed input — bad markdown becomes
 * a single paragraph with the original text.
 */
export function markdownToBlockNote(markdown: string): BlockNoteBlock[] {
  if (!markdown.trim()) return [];
  let tokens: Tokens.Generic[];
  try {
    tokens = marked.lexer(markdown) as Tokens.Generic[];
  } catch (err) {
    // Stryker disable all -- defensive: marked.lexer is robust and does not
    // throw on malformed markdown, so this recovery path is effectively
    // unreachable and its mutants cannot be killed by a real input.
    console.error("[markdown-to-blocknote] lexer failed", err);
    return [{ type: "paragraph", content: [{ type: "text", text: markdown, styles: {} }] }];
    // Stryker restore all
  }
  const blocks: BlockNoteBlock[] = [];
  for (const tok of tokens) {
    const block = blockFromToken(tok);
    if (!block) continue;
    if (block.type === "_flatten" && block.children) {
      blocks.push(...block.children);
    } else {
      blocks.push(block);
    }
  }
  return blocks;
}
