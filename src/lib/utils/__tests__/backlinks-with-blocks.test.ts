import { describe, it, expect } from "vitest";
import { extractPageMentionsWithBlocks } from "../backlinks";

// extractPageMentionsWithBlocks tracks the enclosing block id alongside
// each mention so Phase 3's block_references dual-write can stamp
// source_block_id. Sister of extractPageMentions; the existing test
// file covers only the simpler one.

describe("extractPageMentionsWithBlocks", () => {
  it("returns [] for null / undefined / primitives", () => {
    expect(extractPageMentionsWithBlocks(null)).toEqual([]);
    expect(extractPageMentionsWithBlocks(undefined)).toEqual([]);
    expect(extractPageMentionsWithBlocks(42)).toEqual([]);
    expect(extractPageMentionsWithBlocks("string")).toEqual([]);
  });

  it("attaches the enclosing block's id to each mention", () => {
    const content = [
      {
        id: "block-1",
        type: "paragraph",
        content: [{ type: "pageMention", props: { pageId: "p-1" } }],
      },
    ];
    expect(extractPageMentionsWithBlocks(content)).toEqual([
      { blockId: "block-1", targetPageId: "p-1" },
    ]);
  });

  it("inherits the OUTERMOST block's id when nested in unidentified inline tree", () => {
    // pageMention inline nodes don't have their own id; they belong to
    // the surrounding block's line. Walking deeper through a node
    // without an id keeps the parent's blockId.
    const content = [
      {
        id: "outer",
        type: "paragraph",
        content: [
          { type: "text" }, // no id
          { type: "pageMention", props: { pageId: "p-1" } },
        ],
      },
    ];
    expect(extractPageMentionsWithBlocks(content)).toEqual([
      { blockId: "outer", targetPageId: "p-1" },
    ]);
  });

  it("nested children with their OWN id replace the block context", () => {
    // A bulletListItem nested inside another carries its own id; any
    // mention inside it should attribute to the inner id, not the
    // outer one. This matches the BlockNote tree shape.
    const content = [
      {
        id: "outer",
        type: "bulletListItem",
        content: [{ type: "pageMention", props: { pageId: "p-outer" } }],
        children: [
          {
            id: "inner",
            type: "bulletListItem",
            content: [{ type: "pageMention", props: { pageId: "p-inner" } }],
          },
        ],
      },
    ];
    // Walk visits children first, then content — emit order reflects
    // that, but the assertion uses arrayContaining so the contract is
    // "both pairs present", not the traversal order specifically.
    expect(extractPageMentionsWithBlocks(content)).toEqual(
      expect.arrayContaining([
        { blockId: "outer", targetPageId: "p-outer" },
        { blockId: "inner", targetPageId: "p-inner" },
      ]),
    );
    expect(extractPageMentionsWithBlocks(content)).toHaveLength(2);
  });

  it("dedupes (blockId, targetPageId) pairs even when the mention repeats", () => {
    const content = [
      {
        id: "block-1",
        type: "paragraph",
        content: [
          { type: "pageMention", props: { pageId: "p-1" } },
          { type: "pageMention", props: { pageId: "p-1" } },
          { type: "pageMention", props: { pageId: "p-2" } },
        ],
      },
    ];
    expect(extractPageMentionsWithBlocks(content)).toEqual([
      { blockId: "block-1", targetPageId: "p-1" },
      { blockId: "block-1", targetPageId: "p-2" },
    ]);
  });

  it("the SAME page mentioned in two different blocks emits both entries", () => {
    const content = [
      {
        id: "b-a",
        type: "paragraph",
        content: [{ type: "pageMention", props: { pageId: "p" } }],
      },
      {
        id: "b-b",
        type: "paragraph",
        content: [{ type: "pageMention", props: { pageId: "p" } }],
      },
    ];
    expect(extractPageMentionsWithBlocks(content)).toEqual([
      { blockId: "b-a", targetPageId: "p" },
      { blockId: "b-b", targetPageId: "p" },
    ]);
  });

  it("drops mentions that aren't anchored to a block (no enclosing id)", () => {
    // A loose mention floating at the top of the document with no
    // wrapping block can't be written back to block_references —
    // source_block_id is NOT NULL. Skip silently.
    const content = [
      { type: "pageMention", props: { pageId: "p-orphan" } },
    ];
    expect(extractPageMentionsWithBlocks(content)).toEqual([]);
  });

  it("ignores empty / non-string / missing pageId values", () => {
    const content = [
      {
        id: "block-1",
        type: "paragraph",
        content: [
          { type: "pageMention", props: { pageId: "" } },
          { type: "pageMention", props: {} },
          { type: "pageMention" },
          { type: "pageMention", props: { pageId: 42 } },
          { type: "pageMention", props: { pageId: "ok" } },
        ],
      },
    ];
    expect(extractPageMentionsWithBlocks(content)).toEqual([
      { blockId: "block-1", targetPageId: "ok" },
    ]);
  });

  it("doesn't throw on malformed shapes", () => {
    const content = [
      null,
      undefined,
      "string",
      42,
      { id: "b", type: "paragraph", content: "not-an-array" },
      { id: "b", type: "paragraph", children: "also-not-an-array" },
    ];
    expect(() => extractPageMentionsWithBlocks(content)).not.toThrow();
    expect(extractPageMentionsWithBlocks(content)).toEqual([]);
  });
});
