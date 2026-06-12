// Figure references (`&` trigger in the editor). Pure logic for collecting the
// images already placed on the current page so the author can cite one as
// "Figure N". Kept out of block-editor.tsx so it stays unit-testable without
// pulling in the editor's heavy import graph.

export interface FigureItem {
  /** BlockNote image block id (stable target for the reference). */
  id: string;
  /** Public workspace-files URL of the image. */
  url: string;
  /** The image's own caption, trimmed (may be empty). */
  caption: string;
  /** What the suggestion menu + pill display: caption, else "Figure N". */
  label: string;
}

interface RawBlock {
  id?: string;
  type?: string;
  props?: { url?: string; caption?: string; name?: string };
  children?: unknown[];
}

/**
 * Walk a BlockNote document (including nested column/toggle children) and
 * return the image blocks as figure items, numbered 1-based in document order.
 * Numbering is by position among ALL images so "Figure 1" is always the first
 * image regardless of any query filter. An empty query returns all (capped);
 * a query filters by label (caption or "Figure N") case-insensitively.
 */
export function collectFigureItems(
  blocks: unknown[],
  query = "",
): FigureItem[] {
  const images: { id: string; url: string; caption: string }[] = [];
  const walk = (arr: unknown[]) => {
    for (const raw of arr) {
      const b = raw as RawBlock;
      if (b?.type === "image" && b?.props?.url) {
        images.push({
          id: b.id ?? "",
          url: b.props.url,
          caption: (b.props.caption || b.props.name || "").trim(),
        });
      }
      if (Array.isArray(b?.children) && b.children.length) walk(b.children);
    }
  };
  if (Array.isArray(blocks)) walk(blocks);

  const items: FigureItem[] = images.map((img, i) => ({
    ...img,
    label: img.caption || `Figure ${i + 1}`,
  }));

  const lower = query.trim().toLowerCase();
  const filtered = lower
    ? items.filter((it) => it.label.toLowerCase().includes(lower))
    : items;
  return filtered.slice(0, 12);
}
