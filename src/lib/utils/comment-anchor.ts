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
 * stored anchor (and the comment's quoted_text), walks to the block by
 * `data-id` and re-locates the quoted span within the block so the
 * highlight tracks the text as words are inserted before/between it.
 * Falls back to clamped absolute offsets when the quote is absent or no
 * longer present, so the highlight degrades gracefully instead of
 * vanishing.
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
 * Find the occurrence of `needle` inside `haystack` whose start index is
 * closest to `preferIndex`. Single linear pass over the matches (uses
 * String.indexOf which is O(n·m) worst case but in practice linear for
 * realistic text), so a ~10k-word block resolves without the quadratic
 * blow-up of re-scanning the whole string per candidate. Returns -1 when
 * the needle isn't present.
 *
 * Disambiguating by nearest-to-original-offset is what lets a re-located
 * highlight stay on the SAME phrase when the quoted text repeats elsewhere
 * in the block — the stored offset still points roughly where the user
 * commented even after surrounding edits shift it a little.
 */
function nearestOccurrence(
  haystack: string,
  needle: string,
  preferIndex: number,
): number {
  if (!needle) return -1;
  let best = -1;
  let bestDist = Number.POSITIVE_INFINITY;
  let from = 0;
  for (;;) {
    const idx = haystack.indexOf(needle, from);
    if (idx === -1) break;
    const dist = Math.abs(idx - preferIndex);
    if (dist < bestDist) {
      bestDist = dist;
      best = idx;
    }
    // Past the preferred index and getting further away — occurrences are
    // monotonically increasing, so we can stop early.
    if (idx >= preferIndex) break;
    from = idx + 1;
  }
  return best;
}

/**
 * Rebuild a DOM Range for an anchored comment against the current editor
 * DOM.
 *
 * The stored offsets are ABSOLUTE and are never rewritten when the
 * document text changes, so typing words BEFORE or BETWEEN the anchored
 * span would otherwise leave the offsets pointing at the wrong
 * characters. To survive that, when `quotedText` is supplied we re-locate
 * it within the block: if the text currently sitting at
 * [startOffset,endOffset] no longer equals the stored quote, we search
 * the block's text for the quote and rebuild the Range at the occurrence
 * nearest the original startOffset (disambiguates repeats). This tracks
 * the highlight as the surrounding text grows/shrinks, as long as the
 * quoted span itself isn't edited.
 *
 * Falls back to the clamped-offset behaviour when `quotedText` is
 * empty/not found, so legacy rows with NULL offsets and comments whose
 * quote was itself edited still degrade gracefully instead of vanishing.
 */
export function rangeFromAnchor(
  anchor: CommentAnchor,
  quotedText?: string | null,
): Range | null {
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

  const blockText = textNodes.map((t) => t.node.textContent || "").join("");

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

  const buildRange = (s: number, e: number): Range | null => {
    const startPoint = findNodeAt(s);
    const endPoint = findNodeAt(e);
    if (!startPoint || !endPoint) return null;
    try {
      const range = new Range();
      range.setStart(startPoint.node, startPoint.offset);
      range.setEnd(endPoint.node, endPoint.offset);
      return range;
    } catch {
      return null;
    }
  };

  // Re-locate path. Only attempt when we have a quote to anchor on.
  const quote = quotedText ? quotedText.trim() : "";
  if (quote) {
    const start = Math.min(anchor.startOffset, total);
    const end = Math.min(Math.max(anchor.endOffset, start + 1), total);
    const atStored = blockText.slice(start, end);

    // Fast path: the text under the stored offsets is still the quote, so
    // nothing moved — use the offsets directly.
    if (atStored === quote) {
      const fast = buildRange(start, end);
      if (fast) return fast;
    } else {
      // Text shifted (or shrank/grew around the quote). Search the block
      // for the quote and rebuild at the occurrence nearest the original
      // start offset.
      const idx = nearestOccurrence(blockText, quote, anchor.startOffset);
      if (idx !== -1) {
        const relocated = buildRange(idx, idx + quote.length);
        if (relocated) return relocated;
      }
    }
  }

  // Fallback: clamped absolute offsets (legacy NULL-quote rows, or a quote
  // that was itself edited so it can't be found). Clamps so a comment whose
  // underlying text shrank still highlights the surviving range.
  const start = Math.min(anchor.startOffset, total);
  const end = Math.min(Math.max(anchor.endOffset, start + 1), total);
  return buildRange(start, end);
}
