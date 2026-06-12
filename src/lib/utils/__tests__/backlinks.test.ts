import { describe, it, expect } from "vitest";
import { extractPageMentions } from "../backlinks";

describe("extractPageMentions", () => {
  it("returns [] for null / undefined / primitives", () => {
    expect(extractPageMentions(null)).toEqual([]);
    expect(extractPageMentions(undefined)).toEqual([]);
    expect(extractPageMentions(42)).toEqual([]);
    expect(extractPageMentions("string")).toEqual([]);
  });

  it("returns [] when content has no pageMention nodes", () => {
    const content = [
      {
        type: "paragraph",
        content: [{ type: "text", text: "Hello" }],
        children: [],
      },
    ];
    expect(extractPageMentions(content)).toEqual([]);
  });

  it("pulls a single pageMention out of inline content", () => {
    const content = [
      {
        type: "paragraph",
        content: [
          { type: "text", text: "See " },
          { type: "pageMention", props: { pageId: "page-123" } },
        ],
      },
    ];
    expect(extractPageMentions(content)).toEqual(["page-123"]);
  });

  it("deduplicates pageIds that appear multiple times", () => {
    const content = [
      {
        type: "paragraph",
        content: [
          { type: "pageMention", props: { pageId: "page-1" } },
          { type: "pageMention", props: { pageId: "page-1" } },
          { type: "pageMention", props: { pageId: "page-2" } },
        ],
      },
    ];
    const ids = extractPageMentions(content);
    expect(ids.sort()).toEqual(["page-1", "page-2"]);
  });

  it("recurses into nested children", () => {
    const content = [
      {
        type: "bulletListItem",
        content: [{ type: "pageMention", props: { pageId: "outer" } }],
        children: [
          {
            type: "bulletListItem",
            content: [{ type: "pageMention", props: { pageId: "inner" } }],
          },
        ],
      },
    ];
    expect(extractPageMentions(content).sort()).toEqual(["inner", "outer"]);
  });

  it("ignores pageMention nodes with a missing / empty pageId", () => {
    const content = [
      {
        type: "paragraph",
        content: [
          { type: "pageMention", props: { pageId: "" } },
          { type: "pageMention", props: {} },
          { type: "pageMention" },
          { type: "pageMention", props: { pageId: "real" } },
        ],
      },
    ];
    expect(extractPageMentions(content)).toEqual(["real"]);
  });

  it("ignores pageId values that aren't strings", () => {
    const content = [
      {
        type: "paragraph",
        content: [
          { type: "pageMention", props: { pageId: 123 } },
          { type: "pageMention", props: { pageId: null } },
          { type: "pageMention", props: { pageId: "ok" } },
        ],
      },
    ];
    expect(extractPageMentions(content)).toEqual(["ok"]);
  });

  it("doesn't throw on malformed nodes", () => {
    const content = [
      null,
      undefined,
      "random string",
      42,
      { type: "paragraph", content: "not-an-array" },
      { type: "paragraph", children: "also-not-an-array" },
    ];
    expect(() => extractPageMentions(content)).not.toThrow();
    expect(extractPageMentions(content)).toEqual([]);
  });
});
