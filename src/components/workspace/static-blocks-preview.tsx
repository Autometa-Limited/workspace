/**
 * First-paint static renderer for a BlockNote document. Server-
 * renderable (no "use client", no hooks, no editor imports), so it
 * lands in the initial SSR HTML and Chrome can capture its first
 * paragraph as the LCP element instead of waiting for BlockEditor +
 * Liveblocks + ProseMirror to mount client-side (which has been
 * costing ~24s LCP on workspace pages).
 *
 * Once BlockEditor finishes mounting it fires an onReady callback;
 * the parent hides this preview and the live editor takes over.
 * Both render into the same column so layout shift is minimal.
 *
 * Coverage is intentionally narrow — we render the block types that
 * appear in the first viewport's worth of content for typical pages:
 *   paragraph, heading, bulletListItem, numberedListItem, checkListItem,
 *   to_do, quote, divider/horizontalRule, codeBlock, image, file,
 *   pageLink, pageMention (inline).
 *
 * Anything we don't recognise renders as a blank line (no error, no
 * placeholder visible to the user) so a partial preview is never
 * worse than the previous empty pulsing div.
 */

import { Fragment } from "react";
import { workspacePageHref } from "@/lib/utils/page-slug";
import {
  ShareDatabaseTable,
  type EmbeddedShareDb,
} from "./share-database-table";

interface InlineNode {
  type?: string;
  text?: string;
  href?: string;
  content?: InlineNode[];
  styles?: Record<string, boolean>;
  props?: Record<string, unknown>;
}

interface BlockNode {
  id?: string;
  type?: string;
  props?: Record<string, unknown>;
  content?: InlineNode[] | unknown;
  children?: BlockNode[];
}

interface Props {
  content: unknown;
  orgSlug?: string;
  // Limits how many top-level blocks we paint. The LCP element is
  // typically the first ~3 paragraphs/heading; cap at 30 so we never
  // pay to render an entire 500-block page just to throw it away.
  maxBlocks?: number;
  // Pre-fetched read-only data for databases EMBEDDED in the page, keyed by
  // databaseId. Supplied by the public share route so an embedded database
  // renders as a read-only table instead of being dropped. Omitted for the
  // first-paint preview (the live editor takes over there).
  embeddedDatabases?: Record<string, EmbeddedShareDb>;
}

function renderInline(
  nodes: InlineNode[] | undefined,
  orgSlug: string | undefined,
  keyPrefix: string,
): React.ReactNode[] {
  if (!Array.isArray(nodes)) return [];
  return nodes.map((n, i) => {
    const k = `${keyPrefix}-${i}`;
    if (!n) return null;
    if (n.type === "link") {
      // Plain hyperlink; markdown cross-refs land here until paste/
      // import resolves them to pageMention.
      return (
        <a key={k} href={n.href} rel="noopener noreferrer">
          {renderInline(n.content, orgSlug, k)}
        </a>
      );
    }
    if (n.type === "pageMention") {
      const props = (n.props ?? {}) as {
        pageId?: string;
        pageTitle?: string;
        pageIcon?: string;
      };
      const pid = props.pageId;
      const title = props.pageTitle || "Untitled";
      if (pid && orgSlug) {
        // workspacePageHref needs a page-shaped object; we don't have
        // the slug here so we link by id (router accepts the 32-hex form).
        const href = workspacePageHref(orgSlug, { id: pid, title });
        return (
          <a key={k} href={href}>
            {title}
          </a>
        );
      }
      return <span key={k}>{title}</span>;
    }
    if (n.type === "figureRef") {
      // Cross-reference to an image on the page. The live editor renders a
      // clickable pill that opens the lens; in the static first-paint we just
      // show the caption text so the reference doesn't vanish during hydration.
      const props = (n.props ?? {}) as { caption?: string };
      return <span key={k}>{props.caption || "Figure"}</span>;
    }
    // Default "text" leaf — apply the styles we know about as wrapping
    // tags. Anything unknown falls through as plain text so we never
    // leave a styled span empty.
    const styles = n.styles || {};
    let out: React.ReactNode = n.text ?? "";
    if (styles.bold) out = <strong>{out}</strong>;
    if (styles.italic) out = <em>{out}</em>;
    if (styles.underline) out = <u>{out}</u>;
    if (styles.strike) out = <s>{out}</s>;
    if (styles.code) out = <code>{out}</code>;
    return <Fragment key={k}>{out}</Fragment>;
  });
}

// A paragraph whose ONLY content is a single page-mention renders in the live
// editor as a full-width block card (mention.tsx, isStandalone). Detect that
// shape so the static first-paint can draw the SAME card instead of a plain
// "New page" text link — otherwise the user sees the title as text for the
// whole sync window and then watches it morph into a card.
function standalonePageMention(content: unknown): InlineNode | null {
  if (!Array.isArray(content)) return null;
  const meaningful = (content as InlineNode[]).filter(
    (n) => n && (n.type === "pageMention" || (n.text && n.text.trim() !== "")),
  );
  if (meaningful.length === 1 && meaningful[0].type === "pageMention") {
    return meaningful[0];
  }
  return null;
}

// Matches mention.tsx's standalone `cardClass` (sans hover/cursor, which are
// pointless on the throwaway preview) so the first paint and the live card are
// visually identical and the swap is seamless.
const STATIC_CARD_CLASS =
  "flex w-full items-center gap-3 px-4 py-2 my-0.5 rounded-md bg-muted/30 text-foreground no-underline";

function StaticPageCard({
  node,
  orgSlug,
}: {
  node: InlineNode;
  orgSlug: string | undefined;
}) {
  const props = (node.props ?? {}) as { pageId?: string; pageTitle?: string };
  const title = props.pageTitle || "Untitled";
  const inner = (
    <>
      <span className="shrink-0 inline-flex items-center">
        {/* Phosphor FileText (regular) — same glyph mention.tsx renders. */}
        <svg
          viewBox="0 0 256 256"
          className="h-5 w-5 text-muted-foreground/70"
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M213.66,82.34l-56-56A8,8,0,0,0,152,24H56A16,16,0,0,0,40,40V216a16,16,0,0,0,16,16H200a16,16,0,0,0,16-16V88A8,8,0,0,0,213.66,82.34ZM160,51.31,188.69,80H160ZM200,216H56V40h88V88a8,8,0,0,0,8,8h48V216ZM168,136a8,8,0,0,1-8,8H96a8,8,0,0,1,0-16h64A8,8,0,0,1,168,136Zm0,32a8,8,0,0,1-8,8H96a8,8,0,0,1,0-16h64A8,8,0,0,1,168,168Z" />
        </svg>
      </span>
      <span className="text-[15px] font-medium truncate underline decoration-muted-foreground/40 underline-offset-[3px]">
        {title}
      </span>
    </>
  );
  if (props.pageId && orgSlug) {
    const href = workspacePageHref(orgSlug, { id: props.pageId, title });
    return (
      <a href={href} className={STATIC_CARD_CLASS}>
        {inner}
      </a>
    );
  }
  return <div className={STATIC_CARD_CLASS}>{inner}</div>;
}

function renderBlock(
  b: BlockNode,
  orgSlug: string | undefined,
  idx: number,
  embeddedDatabases?: Record<string, EmbeddedShareDb>,
): React.ReactNode {
  const k = b.id ?? `b${idx}`;
  // Standalone page-mention → draw the card (matches the live editor) so the
  // first paint doesn't show bare title text that later morphs into a card.
  const sm = standalonePageMention(b.content);
  if (sm) return <StaticPageCard key={k} node={sm} orgSlug={orgSlug} />;
  const inline = renderInline(b.content as InlineNode[] | undefined, orgSlug, k);
  switch (b.type) {
    case "paragraph":
      return (
        <p key={k} className="bn-static-paragraph">
          {inline}
        </p>
      );
    case "heading": {
      const level = Number((b.props as { level?: number } | undefined)?.level);
      const Tag =
        level === 1 ? "h1" : level === 2 ? "h2" : level === 3 ? "h3" : "h2";
      return (
        <Tag key={k} className="bn-static-heading">
          {inline}
        </Tag>
      );
    }
    case "heading_2":
      return (
        <h2 key={k} className="bn-static-heading">
          {inline}
        </h2>
      );
    case "heading_3":
      return (
        <h3 key={k} className="bn-static-heading">
          {inline}
        </h3>
      );
    case "bulletListItem":
      return (
        <ul key={k} className="bn-static-list">
          <li>{inline}</li>
        </ul>
      );
    case "numberedListItem":
      return (
        <ol key={k} className="bn-static-list">
          <li>{inline}</li>
        </ol>
      );
    case "checkListItem":
    case "to_do": {
      const checked = Boolean(
        (b.props as { checked?: boolean } | undefined)?.checked,
      );
      return (
        <div key={k} className="bn-static-todo">
          <input type="checkbox" checked={checked} readOnly />
          <span>{inline}</span>
        </div>
      );
    }
    case "quote":
      return (
        <blockquote key={k} className="bn-static-quote">
          {inline}
        </blockquote>
      );
    case "divider":
    case "horizontalRule":
      return <hr key={k} className="bn-static-hr" />;
    case "codeBlock":
      return (
        <pre key={k} className="bn-static-code">
          <code>{inline}</code>
        </pre>
      );
    case "image": {
      const url = (b.props as { url?: string } | undefined)?.url;
      const name = (b.props as { name?: string } | undefined)?.name ?? "";
      if (!url) return null;
      // Use plain <img>; no Next/Image because we have no width/height
      // up front and the swap happens within ~1s anyway.
      return (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={k} src={url} alt={name} className="bn-static-image" />
      );
    }
    case "file": {
      const url = (b.props as { url?: string } | undefined)?.url;
      const name = (b.props as { name?: string } | undefined)?.name ?? "File";
      if (!url) return null;
      return (
        <a key={k} href={url} className="bn-static-file">
          {name}
        </a>
      );
    }
    case "pageLink": {
      const pid = (b.props as { pageId?: string } | undefined)?.pageId;
      if (!pid || !orgSlug) return null;
      const href = workspacePageHref(orgSlug, { id: pid });
      return (
        <a key={k} href={href} className="bn-static-pagelink">
          {/* Title resolves live in the real editor; static stub just
              shows a link affordance. */}
          ↪
        </a>
      );
    }
    case "databaseEmbed":
    case "linkedView": {
      // A database embedded in the page. On the public share surface we get
      // its pre-fetched read-only data; render it as a table instead of
      // dropping the block (the old behaviour → a blank page body).
      const dbId = (b.props as { databaseId?: string } | undefined)?.databaseId;
      const db = dbId ? embeddedDatabases?.[dbId] : undefined;
      if (!db) return null;
      return (
        <ShareDatabaseTable
          key={k}
          title={db.title}
          properties={db.properties}
          rows={db.rows}
        />
      );
    }
    default:
      // Render the inline content as a paragraph fallback so we don't
      // skip text-bearing blocks we forgot to enumerate (e.g. future
      // BlockNote types). Empty if there's no inline.
      if (inline.length === 0) return null;
      return (
        <p key={k} className="bn-static-paragraph">
          {inline}
        </p>
      );
  }
}

export function StaticBlocksPreview({
  content,
  orgSlug,
  maxBlocks = 30,
  embeddedDatabases,
}: Props) {
  if (!Array.isArray(content) || content.length === 0) return null;
  const blocks = (content as BlockNode[]).slice(0, maxBlocks);
  return (
    <div
      className="bn-static-preview"
      aria-hidden="true"
      // The live editor mounts inside the same column. We render the
      // preview first; the parent hides it once BlockEditor signals
      // ready. Until then this is what the user sees + the LCP probe
      // measures.
    >
      {blocks.map((b, i) => renderBlock(b, orgSlug, i, embeddedDatabases))}
    </div>
  );
}
