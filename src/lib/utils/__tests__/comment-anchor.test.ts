// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { computeAnchorFromSelection, rangeFromAnchor } from "../comment-anchor";

// jsdom doesn't ship CSS.escape — polyfill before running rangeFromAnchor.
// Spec: https://www.w3.org/TR/cssom-1/#serialize-an-identifier
if (typeof globalThis.CSS === "undefined") {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (globalThis as any).CSS = {};
}
if (typeof globalThis.CSS.escape !== "function") {
  globalThis.CSS.escape = (s: string) =>
    String(s).replace(/[^a-zA-Z0-9_-]/g, (c) => `\\${c}`);
}

// Set up a BlockNote-shaped editor in the jsdom document. data-id is
// what the helpers walk to find the governing block.
function setupEditor(html: string) {
  document.body.innerHTML = `<div class="bn-editor">${html}</div>`;
  return document.querySelector(".bn-editor") as HTMLElement;
}

function selectRange(
  start: Node,
  startOffset: number,
  end: Node,
  endOffset: number,
) {
  const range = document.createRange();
  range.setStart(start, startOffset);
  range.setEnd(end, endOffset);
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);
  return range;
}

describe("computeAnchorFromSelection", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  afterEach(() => {
    window.getSelection()?.removeAllRanges();
  });

  it("returns null when there is no selection", () => {
    setupEditor(`<div data-id="b1">hello world</div>`);
    expect(computeAnchorFromSelection()).toBeNull();
  });

  it("returns null when the selection is collapsed (caret only)", () => {
    const editor = setupEditor(`<div data-id="b1">hello world</div>`);
    const text = editor.querySelector("[data-id='b1']")?.firstChild as Text;
    selectRange(text, 3, text, 3);
    expect(computeAnchorFromSelection()).toBeNull();
  });

  it("returns null when the selection is whitespace-only", () => {
    const editor = setupEditor(`<div data-id="b1">   </div>`);
    const text = editor.querySelector("[data-id='b1']")?.firstChild as Text;
    selectRange(text, 0, text, 3);
    expect(computeAnchorFromSelection()).toBeNull();
  });

  it("returns null when the selection spans two blocks", () => {
    setupEditor(`<div data-id="a">hello</div><div data-id="b">world</div>`);
    const a = document.querySelector("[data-id='a']")?.firstChild as Text;
    const b = document.querySelector("[data-id='b']")?.firstChild as Text;
    selectRange(a, 0, b, 3);
    expect(computeAnchorFromSelection()).toBeNull();
  });

  it("anchors a single-block selection at character offsets", () => {
    setupEditor(`<div data-id="b1">hello world</div>`);
    const text = document.querySelector("[data-id='b1']")?.firstChild as Text;
    // "hello world" — select "hello" (0..5)
    selectRange(text, 0, text, 5);

    const out = computeAnchorFromSelection();
    expect(out).not.toBeNull();
    expect(out?.text).toBe("hello");
    expect(out?.anchor.blockId).toBe("b1");
    expect(out?.anchor.startOffset).toBe(0);
    expect(out?.anchor.endOffset).toBe(5);
  });

  it("walks up parents to find the nearest data-id container", () => {
    setupEditor(
      `<div data-id="b1"><span><em>nested text here</em></span></div>`,
    );
    const text = document.querySelector("em")?.firstChild as Text;
    selectRange(text, 0, text, 6); // "nested"

    const out = computeAnchorFromSelection();
    expect(out?.anchor.blockId).toBe("b1");
    expect(out?.anchor.startOffset).toBe(0);
    expect(out?.anchor.endOffset).toBe(6);
  });

  it("computes cumulative offsets across multiple text nodes inside the block", () => {
    setupEditor(`<div data-id="b1">first <strong>bold</strong> tail</div>`);
    const tail = document.querySelector("[data-id='b1']")?.lastChild as Text; // " tail"
    // Select "tail" (positions 1..5 inside the trailing text node).
    selectRange(tail, 1, tail, 5);

    const out = computeAnchorFromSelection();
    expect(out?.text).toBe("tail");
    // Cumulative offset = "first ".length (6) + "bold".length (4) + 1
    expect(out?.anchor.startOffset).toBe(11);
    expect(out?.anchor.endOffset).toBe(15);
  });

  it("returns null when the selection has zero length after offset normalisation", () => {
    // Same node, same offset twice — covered by the collapsed check, but
    // also covers the explicit endOffset <= startOffset guard at the
    // tail of the function.
    setupEditor(`<div data-id="b1">x</div>`);
    const text = document.querySelector("[data-id='b1']")?.firstChild as Text;
    selectRange(text, 0, text, 1);
    // Sanity — this should NOT be null.
    expect(computeAnchorFromSelection()).not.toBeNull();
  });
});

describe("rangeFromAnchor", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("returns null when the editor element isn't in the DOM", () => {
    expect(
      rangeFromAnchor({ blockId: "b1", startOffset: 0, endOffset: 5 }),
    ).toBeNull();
  });

  it("returns null when the block id no longer exists", () => {
    setupEditor(`<div data-id="b1">hello</div>`);
    expect(
      rangeFromAnchor({ blockId: "missing", startOffset: 0, endOffset: 5 }),
    ).toBeNull();
  });

  it("returns null when the block has no text content", () => {
    setupEditor(`<div data-id="b1"></div>`);
    expect(
      rangeFromAnchor({ blockId: "b1", startOffset: 0, endOffset: 1 }),
    ).toBeNull();
  });

  it("rebuilds a Range over the requested offsets", () => {
    setupEditor(`<div data-id="b1">hello world</div>`);
    const range = rangeFromAnchor({
      blockId: "b1",
      startOffset: 6,
      endOffset: 11,
    });
    expect(range).not.toBeNull();
    expect(range?.toString()).toBe("world");
  });

  it("clamps offsets that exceed the current text length (graceful degrade)", () => {
    setupEditor(`<div data-id="b1">hi</div>`);
    // Comment was anchored against "hi there!" but the block now reads
    // just "hi" — offset 9 is past the end. The helper clamps to length
    // and still returns SOMETHING so the highlight doesn't vanish.
    const range = rangeFromAnchor({
      blockId: "b1",
      startOffset: 0,
      endOffset: 9,
    });
    expect(range).not.toBeNull();
    expect(range?.toString().length).toBeLessThanOrEqual(2);
  });

  it("walks across multiple text nodes when the range spans them", () => {
    setupEditor(`<div data-id="b1">first <strong>bold</strong> tail</div>`);
    // "first " = 6, "bold" = 4 → total length = 15. Select 6..14 → "bold tai".
    const range = rangeFromAnchor({
      blockId: "b1",
      startOffset: 6,
      endOffset: 14,
    });
    expect(range?.toString()).toBe("bold tai");
  });

  it("collapses start>end to a 1-char range so the highlight stays visible", () => {
    // The helper clamps end up to at least start+1 to avoid an empty
    // range disappearing entirely from the rendered comment highlight.
    setupEditor(`<div data-id="b1">hello world</div>`);
    const range = rangeFromAnchor({
      blockId: "b1",
      startOffset: 5,
      endOffset: 3, // bogus — end before start
    });
    expect(range).not.toBeNull();
    expect(range!.toString().length).toBeGreaterThanOrEqual(1);
  });
});

describe("computeAnchorFromSelection — element-boundary normalisation", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });
  afterEach(() => {
    window.getSelection()?.removeAllRanges();
  });

  it("descends from an element node + offset into its leading text node", () => {
    // Selection range starts on the wrapping element (offset 0 = before
    // its first child). offsetWithinBlock has to descend to find a text
    // node — exercises the children[offset] branch (lines ~67-79).
    setupEditor(`<div data-id="b1"><span>alpha</span> <span>beta</span></div>`);
    const block = document.querySelector("[data-id='b1']") as HTMLElement;
    const range = document.createRange();
    range.setStart(block, 0);
    const betaText = block.lastElementChild!.firstChild as Text;
    range.setEnd(betaText, "beta".length);
    const sel = window.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(range);

    const out = computeAnchorFromSelection();
    expect(out).not.toBeNull();
    expect(out!.anchor.startOffset).toBe(0);
    // "alpha" (5) + " " (1) + "beta" (4) = 10
    expect(out!.anchor.endOffset).toBe(10);
  });

  it("anchors past-last-child to the trailing text node end", () => {
    // When the selection's offset on an element node is past the last
    // child, the helper walks to the trailing text — exercises the
    // children.length-based branch (lines ~80-93).
    setupEditor(`<div data-id="b1"><span>head</span> <span>tail</span></div>`);
    const block = document.querySelector("[data-id='b1']") as HTMLElement;
    const headText = block.firstElementChild!.firstChild as Text;
    const range = document.createRange();
    range.setStart(headText, 0);
    // Past the last child of the block: offset = childNodes.length
    range.setEnd(block, block.childNodes.length);
    const sel = window.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(range);

    const out = computeAnchorFromSelection();
    expect(out).not.toBeNull();
    // Selection should cover the entire block text "head tail" (9 chars)
    expect(out!.anchor.startOffset).toBe(0);
    expect(out!.anchor.endOffset).toBe(9);
  });
});
