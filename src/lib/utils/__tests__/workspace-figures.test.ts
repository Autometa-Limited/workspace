import { describe, it, expect } from "vitest";
import { collectFigureItems } from "../workspace-figures";

// The `&` figure-reference menu lists the images already on the page so the
// author can cite one as "Figure N". collectFigureItems walks the BlockNote
// document (including nested column/toggle children), numbers images in
// document order, labels each by its caption (falling back to "Figure N"),
// and filters by query.

const img = (id: string, url: string, caption?: string, name?: string) => ({
  id,
  type: "image",
  props: { url, ...(caption !== undefined ? { caption } : {}), ...(name !== undefined ? { name } : {}) },
});

const para = (id: string) => ({ id, type: "paragraph", props: {}, content: [] });

describe("collectFigureItems", () => {
  it("collects images in document order with caption labels", () => {
    const out = collectFigureItems([
      para("p1"),
      img("a", "u-a", "Figure 1: Architecture"),
      para("p2"),
      img("b", "u-b", "Figure 2: Flow"),
    ]);
    expect(out.map((f) => f.id)).toEqual(["a", "b"]);
    expect(out.map((f) => f.label)).toEqual([
      "Figure 1: Architecture",
      "Figure 2: Flow",
    ]);
    expect(out[0].url).toBe("u-a");
  });

  it("falls back to 'Figure N' (1-based document order) when no caption", () => {
    const out = collectFigureItems([
      img("a", "u-a"),
      img("b", "u-b", "  "), // whitespace-only caption counts as empty
      img("c", "u-c", "Custom"),
    ]);
    expect(out.map((f) => f.label)).toEqual(["Figure 1", "Figure 2", "Custom"]);
  });

  it("uses the filename when there is no caption", () => {
    const out = collectFigureItems([img("a", "u-a", undefined, "diagram.png")]);
    expect(out[0].label).toBe("diagram.png");
    expect(out[0].caption).toBe("diagram.png");
  });

  it("walks nested children (columns / toggles)", () => {
    const out = collectFigureItems([
      {
        id: "cl",
        type: "columnList",
        props: {},
        children: [
          {
            id: "col1",
            type: "column",
            props: {},
            children: [img("nested", "u-nested", "Nested fig")],
          },
        ],
      },
    ]);
    expect(out.map((f) => f.id)).toEqual(["nested"]);
    expect(out[0].label).toBe("Nested fig");
  });

  it("skips image blocks without a url", () => {
    const out = collectFigureItems([
      { id: "x", type: "image", props: {} },
      img("a", "u-a", "Real"),
    ]);
    expect(out.map((f) => f.id)).toEqual(["a"]);
  });

  it("filters by query case-insensitively against the label", () => {
    const blocks = [
      img("a", "u-a", "Architecture"),
      img("b", "u-b", "Sequence flow"),
      img("c", "u-c"), // label "Figure 3"
    ];
    expect(collectFigureItems(blocks, "flow").map((f) => f.id)).toEqual(["b"]);
    expect(collectFigureItems(blocks, "ARCH").map((f) => f.id)).toEqual(["a"]);
    expect(collectFigureItems(blocks, "figure 3").map((f) => f.id)).toEqual([
      "c",
    ]);
  });

  it("numbers by full document order, not the filtered subset", () => {
    // Even when an earlier captioned image exists, an uncaptioned later image
    // keeps its document-order number.
    const out = collectFigureItems([
      img("a", "u-a", "Intro"),
      img("b", "u-b"), // 2nd image overall → "Figure 2"
    ]);
    expect(out.find((f) => f.id === "b")?.label).toBe("Figure 2");
  });

  it("caps results at 12", () => {
    const many = Array.from({ length: 20 }, (_, i) =>
      img(`i${i}`, `u${i}`),
    );
    expect(collectFigureItems(many)).toHaveLength(12);
  });

  it("returns [] for non-array or empty input", () => {
    expect(collectFigureItems([])).toEqual([]);
    expect(collectFigureItems(undefined as unknown as unknown[])).toEqual([]);
  });
});
