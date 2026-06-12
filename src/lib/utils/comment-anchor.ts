/**
 * DOM-side helpers for computing and resolving Notion-parity comment
 * anchors `{ blockId, startOffset, endOffset }` against the BlockNote
 * editor.
 *
 * Capture (computeAnchorFromSelection): runs at comment-creation time on
 * the current `window.getSelection()` and figures out which BlockNote
 * block the selection lives in plus character offsets within that block.
 * Selections that span multiple blocks return null — the caller falls
 * back to quoted_text-only.
 *
 * Resolve (rangeFromAnchor): runs at highlight-render time. Given a
 * stored anchor, walks to the block by `data-id` and rebuilds a DOM
 * Range from the offsets, clamped to the current text length so the
 * highlight degrades gracefully when the underlying block has shrunk.
 */

export interface CommentAnchor {
  blockId: string;
  startOffset: number;
  endOffset: number;
}

const EDITOR_SELECTORS = [
  ".bn-editor",
  "[contenteditable='true']",
  ".ProseMirror",
] as const;

function getEditorEl(): Element | null {
  for (const sel of EDITOR_SELECTORS) {
    const el = document.querySelector(sel);
    if (el) return el;
  }
  return null;
}

/** Walk up to the nearest element carrying a BlockNote block id. */
function getBlockElement(node: Node): HTMLElement | null {
  let el: HTMLElement | null =
    node.nodeType === Node.ELEMENT_NODE
      ? (node as HTMLElement)
      : node.parentElement;
  while (el) {
    if (el.hasAttribute("data-id")) return el;
    el = el.parentElement;
  }
  return null;
}

/**
 * Compute the cumulative character offset of a (textNode, offsetWithin)
 * point relative to the start of the given block. Walks all text nodes
 * in document order inside the block, summing lengths.
 */
function offsetWithinBlock(
  blockEl: HTMLElement,
  targetNode: Node,
  targetOffset: number,
): number {
  // The selection endpoint can land on an element node (e.g. when the
  // cursor is at the boundary of an inline span). Normalise to a text
  // node by descending to the first text node at the requested offset.
  let node: Node = targetNode;
  let offset = targetOffset;
  if (node.nodeType !== Node.TEXT_NODE) {
    const children = (node as ParentNode).childNodes;
    if (offset < children.length) {
      const child = children[offset];
      // Descend to the leading text node inside this child.
      const tw = document.createTreeWalker(child, NodeFilter.SHOW_TEXT);
      const first = tw.nextNode();
      if (first) {
        node = first;
        offset = 0;
      } else {
        node = child;
        offset = 0;
      }
    } else if (children.length > 0) {
      // Past the last child — anchor at end of the trailing text.
      const last = children[children.length - 1];
      const tw = document.createTreeWalker(last, NodeFilter.SHOW_TEXT);
      let cur = tw.nextNode();
      let trailing: Node | null = cur;
      while (cur) {
        trailing = cur;
        cur = tw.nextNode();
      }
      if (trailing) {
        node = trailing;
        offset = (trailing.textContent || "").length;
      }
    }
  }

  const walker = document.createTreeWalker(blockEl, NodeFilter.SHOW_TEXT);
  let cumulative = 0;
  let n: Node | null;
  while ((n = walker.nextNode())) {
    if (n === node) return cumulative + offset;
    cumulative += (n.textContent || "").length;
  }
  // Selection point not under this block — fall back to cumulative.
  return cumulative;
}

/**
 * Read the current DOM selection and return an anchor + plain text.
 * Returns null when there is no selection, the selection is empty, or
 * the selection spans more than one BlockNote block.
 */
export function computeAnchorFromSelection(): {
  text: string;
  anchor: CommentAnchor;
} | null {
  if (typeof window === "undefined") return null;
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;

  const range = sel.getRangeAt(0);
  const text = sel.toString().trim();
  if (!text) return null;

  const startBlock = getBlockElement(range.startContainer);
  const endBlock = getBlockElement(range.endContainer);
  if (!startBlock || !endBlock) return null;

  // Multi-block selections are out of scope — they don't fit the
  // single-block anchor model. Caller falls back to quoted_text.
  if (startBlock !== endBlock) return null;

  const blockId = startBlock.getAttribute("data-id");
  if (!blockId) return null;

  const startOffset = offsetWithinBlock(
    startBlock,
    range.startContainer,
    range.startOffset,
  );
  const endOffset = offsetWithinBlock(
    startBlock,
    range.endContainer,
    range.endOffset,
  );

  if (endOffset <= startOffset) return null;

  return {
    text,
    anchor: { blockId, startOffset, endOffset },
  };
}

/**
 * Rebuild a DOM Range for an anchored comment against the current
 * editor DOM. Returns null if the block no longer exists or the block
 * has been emptied below the start offset (caller should fall back to
 * quoted_text matching in that case). Offsets are clamped to current
 * length so a comment whose underlying text shrank still highlights
 * the surviving range instead of vanishing.
 */
export function rangeFromAnchor(anchor: CommentAnchor): Range | null {
  const editorEl = getEditorEl();
  if (!editorEl) return null;

  const blockEl = editorEl.querySelector(
    `[data-id="${CSS.escape(anchor.blockId)}"]`,
  ) as HTMLElement | null;
  if (!blockEl) return null;

  const walker = document.createTreeWalker(blockEl, NodeFilter.SHOW_TEXT);
  const textNodes: { node: Node; start: number }[] = [];
  let total = 0;
  let n: Node | null;
  while ((n = walker.nextNode())) {
    textNodes.push({ node: n, start: total });
    total += (n.textContent || "").length;
  }
  if (textNodes.length === 0 || total === 0) return null;

  const start = Math.min(anchor.startOffset, total);
  const end = Math.min(Math.max(anchor.endOffset, start + 1), total);

  const findNodeAt = (pos: number) => {
    for (let i = textNodes.length - 1; i >= 0; i--) {
      if (textNodes[i].start <= pos) {
        const localOffset = Math.min(
          pos - textNodes[i].start,
          (textNodes[i].node.textContent || "").length,
        );
        return { node: textNodes[i].node, offset: localOffset };
      }
    }
    return null;
  };

  const startPoint = findNodeAt(start);
  const endPoint = findNodeAt(end);
  if (!startPoint || !endPoint) return null;

  try {
    const range = new Range();
    range.setStart(startPoint.node, startPoint.offset);
    range.setEnd(endPoint.node, endPoint.offset);
    return range;
  } catch {
    return null;
  }
}
