"use client";

import { useState, useEffect, useRef, useTransition, useCallback } from "react";
import type { PageComment } from "@/lib/actions/comments";
import { getPageComments } from "@/lib/actions/comments";
import { rangeFromAnchor } from "@/lib/utils/comment-anchor";
import { createClient as createBrowserSupabase } from "@/lib/supabase/client";

// Comment highlight colors (cycle through for different comments)
export const HIGHLIGHT_COLORS = [
  "rgba(255, 212, 0, 0.22)", // yellow
  "rgba(130, 200, 255, 0.22)", // blue
  "rgba(130, 255, 170, 0.22)", // green
  "rgba(255, 170, 200, 0.22)", // pink
  "rgba(200, 170, 255, 0.22)", // purple
  "rgba(255, 190, 130, 0.22)", // orange
];
export const FLASH_COLOR = "rgba(255, 196, 0, 0.45)";
export const MAX_COLORS = HIGHLIGHT_COLORS.length;

let highlightStyleInjected = false;
function injectHighlightStyles() {
  if (highlightStyleInjected) return;
  highlightStyleInjected = true;
  const style = document.createElement("style");
  style.textContent = [
    `::highlight(comment-flash) { background-color: ${FLASH_COLOR}; }`,
    ...HIGHLIGHT_COLORS.map(
      (c, i) => `::highlight(comment-${i}) { background-color: ${c}; }`,
    ),
  ].join("\n");
  document.head.appendChild(style);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const HL =
  typeof window !== "undefined" && "Highlight" in window
    ? (window as any).Highlight
    : null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const cssHighlights =
  typeof CSS !== "undefined" && "highlights" in CSS
    ? ((CSS as any).highlights as Map<string, unknown>)
    : null;

export function getEditorEl() {
  return (
    document.querySelector(".bn-editor") ||
    document.querySelector("[contenteditable='true']") ||
    document.querySelector(".ProseMirror")
  );
}

/** Find the nearest block-level ancestor of a text node */
export function getBlockAncestor(node: Node): HTMLElement | null {
  let el = node.parentElement;
  while (el) {
    const display = window.getComputedStyle(el).display;
    if (display === "block" || display === "flex" || display === "list-item") {
      return el;
    }
    if (
      el.classList.contains("bn-editor") ||
      el.getAttribute("contenteditable")
    ) {
      return null;
    }
    el = el.parentElement;
  }
  return null;
}

/** Find a text Range matching a stored quoted_text against the current
 *  editor body. Three strategies, in order:
 *
 *   1. Whole-string substring (works for append/prepend and unchanged
 *      text, e.g. "abc" → "abcde" still finds "abc" at position 0).
 *   2. Notion-style "head…tail" split — synthesise head+tail fragments
 *      and bridge whatever was inserted between them. Triggers on:
 *      - explicit "…" / "..." truncation in the stored quoted_text
 *      - any string of length ≥ 4 (proportional head/tail size, min 2
 *        chars each). Lowered from the original ≥ 12 cutoff so short
 *        comments like "hello" still survive a mid-text insertion:
 *        "hello" → "he-XX-llo" finds head "he" + tail "lo" and
 *        highlights the bridged "he-XX-llo" span instead of vanishing.
 *      - single-character strings are handled separately (case 3).
 *   3. Single-character / 2-3-char strings fall back to a forgiving
 *      first-occurrence substring match (best-effort, since these are
 *      too short for head/tail bridging to be reliable).
 *   4. If nothing hits, return null and let the caller fall back to the
 *      raw {blockId, startOffset, endOffset} anchor.
 */
export function findQuotedRange(quotedText: string): Range | null {
  const editorEl = getEditorEl();
  if (!editorEl) return null;

  const cleaned = quotedText.replace(/[…]/g, "...");
  const explicitParts = cleaned.split("...").map((s) => s.trim());
  const hasExplicitSplit = explicitParts.length > 1 && explicitParts[1];

  const wholeFrag = cleaned
    .replace(/\.{3,}/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[,.\s]+$/, "")
    .replace(/^[,.\s]+/, "");
  if (wholeFrag.length < 1) return null;

  const walker = document.createTreeWalker(editorEl, NodeFilter.SHOW_TEXT);
  const textNodes: { node: Node; start: number }[] = [];
  let totalLen = 0;
  let n: Node | null;
  while ((n = walker.nextNode())) {
    textNodes.push({ node: n, start: totalLen });
    totalLen += (n.textContent || "").length;
  }
  const fullText = textNodes.map((t) => t.node.textContent || "").join("");
  const lowerFull = fullText.toLowerCase();

  const findNodeAt = (pos: number) => {
    for (let i = textNodes.length - 1; i >= 0; i--) {
      if (textNodes[i].start <= pos) {
        return {
          node: textNodes[i].node,
          offset: Math.min(
            pos - textNodes[i].start,
            (textNodes[i].node.textContent || "").length,
          ),
        };
      }
    }
    return null;
  };

  const buildRange = (s: number, e: number): Range | null => {
    const sp = findNodeAt(s);
    const ep = findNodeAt(e);
    if (!sp || !ep) return null;
    try {
      const range = new Range();
      range.setStart(sp.node, sp.offset);
      range.setEnd(ep.node, ep.offset);
      return range;
    } catch {
      return null;
    }
  };

  const directIdx = lowerFull.indexOf(wholeFrag.toLowerCase());
  if (directIdx !== -1) {
    return buildRange(directIdx, directIdx + wholeFrag.length);
  }

  // Head/tail bridging. Proportional sizing so short comments still
  // benefit: 4-char "test" → head="te" tail="st"; 7-char "comment"
  // → head="com" tail="ent". Floor with a min of 2 so we always have
  // at least 2-char fragments to search on.
  let head: string;
  let tail: string;
  if (hasExplicitSplit) {
    head = explicitParts[0].replace(/[,.\s]+$/, "").replace(/^[,.\s]+/, "");
    tail = explicitParts[explicitParts.length - 1]
      .replace(/^[,.\s]+/, "")
      .replace(/[,.\s]+$/, "");
  } else if (wholeFrag.length >= 4) {
    const segLen = Math.max(2, Math.floor(wholeFrag.length * 0.4));
    head = wholeFrag.slice(0, segLen);
    tail = wholeFrag.slice(-segLen);
  } else {
    // 1-3 char quoted text. Bridging isn't reliable here (head/tail
    // of length 1 produces too many false matches). Do one more pass
    // with the most forgiving normalisation possible — try the raw
    // string with surrounding whitespace stripped only.
    const minimal = wholeFrag.trim();
    if (minimal.length >= 1) {
      const idx = lowerFull.indexOf(minimal.toLowerCase());
      if (idx !== -1) return buildRange(idx, idx + minimal.length);
    }
    return null;
  }
  if (head.length < 2 || tail.length < 2) return null;

  const headIdx = lowerFull.indexOf(head.toLowerCase());
  if (headIdx === -1) return null;
  // Allow head and tail to overlap by up to (segLen-1) chars so a
  // mid-insertion that splits "hello" into "he-llo" still works:
  // head="he" found at 0, tail="lo" searched from position 1 (not 2),
  // because the user's insertion may have left no room between them.
  const tailSearchFrom = Math.max(headIdx + 1, headIdx + head.length - 1);
  const tailIdx = lowerFull.indexOf(tail.toLowerCase(), tailSearchFrom);
  if (tailIdx === -1) return null;

  return buildRange(headIdx, tailIdx + tail.length);
}

/** Flash-highlight when a comment is interacted with.
 *  `scroll` controls whether we also scroll the page to the highlighted text —
 *  true on click, false on hover (hover should only paint the highlight). */
export function flashHighlightBlock(quotedText: string, scroll = true) {
  injectHighlightStyles();
  const range = findQuotedRange(quotedText);
  if (!range) return;

  if (scroll) {
    const block = getBlockAncestor(range.startContainer);
    block?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  if (HL && cssHighlights) {
    cssHighlights.set("comment-flash", new HL(range));
  }
}

export function clearFlashHighlight() {
  cssHighlights?.delete("comment-flash");
}

interface HighlightTarget {
  quotedText: string;
  anchor: import("@/lib/utils/comment-anchor").CommentAnchor | null;
}

let _persistentTargets: HighlightTarget[] = [];

/** Apply/reapply persistent highlights — group ranges by color.
 *  For each comment we try the anchor first (mid-text-edit safe); if the
 *  block has been deleted/emptied below the start offset we fall back to
 *  quoted_text substring matching, which still works for append/prepend. */
function applyPersistentHighlights() {
  if (!HL || !cssHighlights) return;

  for (let i = 0; i < MAX_COLORS; i++) cssHighlights.delete(`comment-${i}`);

  const rangesByColor: Range[][] = Array.from({ length: MAX_COLORS }, () => []);

  for (let i = 0; i < _persistentTargets.length; i++) {
    const target = _persistentTargets[i];
    // Prefer the block-scoped anchor + re-locate: it searches only within
    // the anchored block and disambiguates repeats by nearest-to-original
    // offset, so it stays correct in large docs where findQuotedRange's
    // document-wide first-match could land on the wrong occurrence. Fall
    // back to the document-wide quoted_text matcher for legacy rows that
    // have no anchor (NULL block_id/offsets).
    let range = target.anchor
      ? rangeFromAnchor(target.anchor, target.quotedText)
      : null;
    if (!range) {
      range = findQuotedRange(target.quotedText);
    }
    if (!range) continue;
    const colorIdx = i % MAX_COLORS;
    rangesByColor[colorIdx].push(range);
  }

  for (let i = 0; i < MAX_COLORS; i++) {
    if (rangesByColor[i].length > 0) {
      cssHighlights.set(`comment-${i}`, new HL(...rangesByColor[i]));
    }
  }
}

function addPersistentHighlights(targets: HighlightTarget[]) {
  injectHighlightStyles();
  _persistentTargets = targets;
  applyPersistentHighlights();
}

/**
 * Owns comment data + highlight rendering for a workspace page.
 *
 * Mount once per page (in workspace-page-client). Pass the returned
 * `comments` / `setComments` / `invalidateInFlightLoad` to CommentsSidebar
 * so the sidebar can mount/unmount freely without losing data or
 * tearing down editor highlights.
 *
 * Earlier the sidebar owned both the fetch and the highlight effect,
 * which meant collapsing the sidebar unmounted the effect and its
 * cleanup deleted every CSS Highlight from the editor — the user-
 * visible "yellow highlights vanish on collapse" bug.
 */
export function useCommentHighlights({ pageId }: { pageId: string }) {
  const [comments, setComments] = useState<PageComment[]>([]);
  const loadTokenRef = useRef(0);
  const [, startTransition] = useTransition();

  // Initial load. Each load tags itself with a monotonic fetch token —
  // an earlier in-flight load that resolves AFTER a user-driven write
  // (createPageComment / handleUpdate / handleDelete in the sidebar)
  // would otherwise clobber the optimistic local state with a stale
  // snapshot. invalidateInFlightLoad bumps the token on every locally-
  // driven mutation; this useEffect ignores stale loads and merges
  // any rows the load found that we don't know about locally.
  useEffect(() => {
    const token = ++loadTokenRef.current;
    startTransition(async () => {
      const data = await getPageComments(pageId);
      if (token !== loadTokenRef.current) {
        setComments((prev) => {
          const known = new Set(prev.map((c) => c.id));
          const extras = data.filter((c) => !known.has(c.id));
          return extras.length > 0 ? [...prev, ...extras] : prev;
        });
        return;
      }
      setComments(data);
    });
  }, [pageId]);

  const invalidateInFlightLoad = useCallback(() => {
    loadTokenRef.current += 1;
  }, []);

  const channelRef = useRef<ReturnType<
    ReturnType<typeof createBrowserSupabase>["channel"]
  > | null>(null);

  useEffect(() => {
    const supabase = createBrowserSupabase();
    let pendingRefetch: ReturnType<typeof setTimeout> | null = null;

    const refetch = async () => {
      const data = await getPageComments(pageId);
      loadTokenRef.current += 1;
      setComments(data);
    };
    const channel = supabase
      .channel(`comments:${pageId}`)
      .on("broadcast", { event: "mutation" }, () => {
        if (pendingRefetch) clearTimeout(pendingRefetch);
        pendingRefetch = setTimeout(refetch, 200);
      })
      .subscribe();

    channelRef.current = channel;

    return () => {
      if (pendingRefetch) clearTimeout(pendingRefetch);
      channelRef.current = null;
      supabase.removeChannel(channel);
    };
  }, [pageId, setComments]);
  const notifyCommentMutation = useCallback(() => {
    const ch = channelRef.current;
    if (!ch) return;
    ch.send({ type: "broadcast", event: "mutation", payload: {} });
  }, []);
  useEffect(() => {
    if (comments.length === 0) return;

    const rootComments = comments.filter(
      (c) => !c.parent_comment_id && !c.resolved && c.quoted_text,
    );
    const targets: HighlightTarget[] = rootComments.map((c) => ({
      quotedText: c.quoted_text as string,
      anchor:
        c.block_id != null && c.start_offset != null && c.end_offset != null
          ? {
              blockId: c.block_id,
              startOffset: c.start_offset,
              endOffset: c.end_offset,
            }
          : null,
    }));

    const t1 = setTimeout(() => addPersistentHighlights(targets), 800);
    const t2 = setTimeout(() => applyPersistentHighlights(), 2000);

    let observer: MutationObserver | null = null;
    let reapplyTimer: ReturnType<typeof setTimeout> | null = null;
    const t3 = setTimeout(() => {
      const editorEl = getEditorEl();
      if (!editorEl || typeof MutationObserver === "undefined") return;
      observer = new MutationObserver(() => {
        if (reapplyTimer) clearTimeout(reapplyTimer);
        reapplyTimer = setTimeout(() => applyPersistentHighlights(), 250);
      });
      observer.observe(editorEl, {
        characterData: true,
        childList: true,
        subtree: true,
      });
    }, 1000);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      if (reapplyTimer) clearTimeout(reapplyTimer);
      if (observer) observer.disconnect();
  
    };
  }, [comments]);

  return {
    comments,
    setComments,
    invalidateInFlightLoad,
    notifyCommentMutation,
  };
}
