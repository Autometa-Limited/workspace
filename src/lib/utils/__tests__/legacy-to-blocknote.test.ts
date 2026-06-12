import { describe, it, expect } from "vitest";
import {
  legacyBlockToBlockNote,
  legacyContentToBlockNote,
  hasAnyInlineContent,
} from "../legacy-to-blocknote";

// Each generated block gets a fresh UUID id, so tests strip it before
// comparing structure.
function strip(b: ReturnType<typeof legacyBlockToBlockNote>) {
  if (!b) return null;
  return { ...b, id: "<uuid>" };
}

describe("legacyBlockToBlockNote", () => {
  it("returns null for nullish / non-object input", () => {
    expect(legacyBlockToBlockNote(null)).toBeNull();
    expect(legacyBlockToBlockNote(undefined)).toBeNull();
    expect(legacyBlockToBlockNote("oops" as never)).toBeNull();
    expect(legacyBlockToBlockNote(42 as never)).toBeNull();
  });

  it("converts a paragraph with text into BlockNote inline runs", () => {
    expect(strip(legacyBlockToBlockNote({ type: "paragraph", text: "Hello" })))
      .toEqual({
        id: "<uuid>",
        type: "paragraph",
        props: {},
        content: [{ type: "text", text: "Hello", styles: {} }],
        children: [],
      });
  });

  it("emits an empty content array for an empty-text paragraph (renders blank line)", () => {
    expect(strip(legacyBlockToBlockNote({ type: "paragraph", text: "" })))
      .toEqual({
        id: "<uuid>",
        type: "paragraph",
        props: {},
        content: [],
        children: [],
      });
  });

  it("maps heading_2 → BlockNote heading with level 2", () => {
    expect(
      strip(legacyBlockToBlockNote({ type: "heading_2", text: "Section" })),
    ).toEqual({
      id: "<uuid>",
      type: "heading",
      props: { level: 2 },
      content: [{ type: "text", text: "Section", styles: {} }],
      children: [],
    });
  });

  it("maps heading_1 / heading_3 to the correct BlockNote level", () => {
    const h1 = strip(legacyBlockToBlockNote({ type: "heading_1", text: "Top" }));
    const h3 = strip(legacyBlockToBlockNote({ type: "heading_3", text: "Bottom" }));
    expect((h1 as unknown as { props: { level: number } }).props.level).toBe(1);
    expect((h3 as unknown as { props: { level: number } }).props.level).toBe(3);
  });

  it("treats bare 'heading' type as level 1", () => {
    expect(
      (strip(legacyBlockToBlockNote({ type: "heading", text: "X" })) as unknown as {
        props: { level: number };
      }).props.level,
    ).toBe(1);
  });

  it("maps bulleted_list_item → bulletListItem", () => {
    expect(
      (strip(
        legacyBlockToBlockNote({ type: "bulleted_list_item", text: "Point" }),
      ) as { type: string }).type,
    ).toBe("bulletListItem");
  });

  it("maps numbered_list_item → numberedListItem", () => {
    expect(
      (strip(
        legacyBlockToBlockNote({ type: "numbered_list_item", text: "1." }),
      ) as { type: string }).type,
    ).toBe("numberedListItem");
  });

  it("converts divider to a BlockNote divider with empty content", () => {
    expect(strip(legacyBlockToBlockNote({ type: "divider" }))).toEqual({
      id: "<uuid>",
      type: "divider",
      props: {},
      content: [],
      children: [],
    });
  });

  it("preserves custom block types (databaseEmbed / pageMention) with their props", () => {
    // Real legacy custom blocks store their props under a nested `props`
    // key ({ type, props: {...} }), which the converter lifts onto the new
    // block. (An earlier version of this test fed top-level props — the
    // shape never produced in practice — and silently drifted from the impl.)
    const out = strip(
      legacyBlockToBlockNote({
        type: "databaseEmbed",
        props: { databaseId: "db-1", viewType: "table" },
      }),
    );
    expect(out).toEqual({
      id: "<uuid>",
      type: "databaseEmbed",
      props: { databaseId: "db-1", viewType: "table" },
      content: [],
      children: [],
    });
  });

  it("falls back to a paragraph for unknown text-bearing types so content isn't lost", () => {
    expect(
      strip(legacyBlockToBlockNote({ type: "footnote", text: "Side note" })),
    ).toEqual({
      id: "<uuid>",
      type: "paragraph",
      props: {},
      content: [{ type: "text", text: "Side note", styles: {} }],
      children: [],
    });
  });

  it("returns null for unknown type with no text (nothing to render)", () => {
    expect(legacyBlockToBlockNote({ type: "footnote" })).toBeNull();
  });
});

describe("legacyContentToBlockNote", () => {
  it("returns [] for non-array input", () => {
    expect(legacyContentToBlockNote(null)).toEqual([]);
    expect(legacyContentToBlockNote("not an array")).toEqual([]);
    expect(legacyContentToBlockNote({ type: "paragraph", text: "x" })).toEqual([]);
  });

  it("converts an array of legacy blocks to BlockNote shape, skipping null results", () => {
    const out = legacyContentToBlockNote([
      { type: "paragraph", text: "A" },
      { type: "divider" },
      { type: "footnote" }, // unknown + no text → skipped
      { type: "heading_2", text: "Section" },
    ]);
    expect(out).toHaveLength(3);
    expect(out.map((b) => b.type)).toEqual(["paragraph", "divider", "heading"]);
  });
});

describe("hasAnyInlineContent", () => {
  it("returns true when any top-level block has content", () => {
    expect(
      hasAnyInlineContent([
        {
          id: "x",
          type: "paragraph",
          props: {},
          content: [{ type: "text", text: "hello", styles: {} }],
          children: [],
        },
      ]),
    ).toBe(true);
  });

  it("returns false for an empty array", () => {
    expect(hasAnyInlineContent([])).toBe(false);
  });

  it("returns false when every block has an empty content array (the bug)", () => {
    expect(
      hasAnyInlineContent([
        { id: "a", type: "paragraph", props: {}, content: [], children: [] },
        { id: "b", type: "divider", props: {}, content: [], children: [] },
      ]),
    ).toBe(false);
  });

  it("walks into children — content nested inside still counts as non-empty", () => {
    expect(
      hasAnyInlineContent([
        {
          id: "outer",
          type: "bulletListItem",
          props: {},
          content: [],
          children: [
            {
              id: "inner",
              type: "paragraph",
              props: {},
              content: [{ type: "text", text: "deep", styles: {} }],
              children: [],
            },
          ],
        },
      ]),
    ).toBe(true);
  });
});
