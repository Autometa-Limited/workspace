import { describe, it, expect } from "vitest";
import {
  extractMdStem,
  resolveMdHrefToPage,
  rewriteMdLinksInBlocks,
} from "@/lib/utils/md-link-resolver";

describe("extractMdStem", () => {
  it("pulls the stem from bare, http, and path forms", () => {
    expect(extractMdStem("BASICS.md")).toBe("BASICS");
    expect(extractMdStem("http://BASICS.md")).toBe("BASICS");
    expect(extractMdStem("./docs/VOICEOVER_BASICS.md")).toBe("VOICEOVER_BASICS");
    expect(extractMdStem("https://example.com/x.md")).toBe("x");
  });
  it("returns null for non-.md, empty, and skipped protocols", () => {
    expect(extractMdStem("https://example.com/post")).toBeNull();
    expect(extractMdStem("mailto:foo@bar.com")).toBeNull();
    expect(extractMdStem("tel:123")).toBeNull();
    expect(extractMdStem("javascript:alert(1)")).toBeNull();
    expect(extractMdStem("")).toBeNull();
    expect(extractMdStem(null)).toBeNull();
    expect(extractMdStem(undefined)).toBeNull();
    expect(extractMdStem("   ")).toBeNull();
  });
  it("handles query/hash suffixes", () => {
    expect(extractMdStem("Foo.md?x=1")).toBe("Foo");
    expect(extractMdStem("Foo.md#section")).toBe("Foo");
  });
});

describe("resolveMdHrefToPage", () => {
  const pages = [
    { id: "1", title: "Production Basics" },
    { id: "2", title: "Voice Over Basics" },
    { id: "3", title: "BASICS" },
  ];

  it("returns null with no pages or no stem", () => {
    expect(resolveMdHrefToPage("Foo.md", [])).toBeNull();
    expect(resolveMdHrefToPage("Foo.md", undefined)).toBeNull();
    expect(resolveMdHrefToPage("https://x.com/post", pages)).toBeNull();
  });

  it("tier 1: exact normalised match", () => {
    expect(resolveMdHrefToPage("BASICS.md", pages)?.id).toBe("3");
  });

  it("tier 2: separator-collapsed concat match (UPPER_SNAKE → spaced title)", () => {
    expect(resolveMdHrefToPage("VOICEOVER_BASICS.md", pages)?.id).toBe("2");
  });

  it("tier 3: token overlap, shorter title wins on ties", () => {
    const r = resolveMdHrefToPage("PRODUCTION.md", pages);
    expect(r?.id).toBe("1"); // only "Production Basics" shares the token
  });

  it("returns null when no token overlaps", () => {
    expect(
      resolveMdHrefToPage("ZZZ.md", [{ id: "9", title: "Unrelated" }]),
    ).toBeNull();
  });
});

describe("rewriteMdLinksInBlocks", () => {
  const pages = [{ id: "p1", title: "Basics" }];

  it("no-op with no pages", () => {
    const blocks = [{ type: "paragraph", content: [] }];
    const r = rewriteMdLinksInBlocks(blocks, []);
    expect(r.rewriteCount).toBe(0);
    expect(r.blocks).toBe(blocks);
  });

  it("rewrites a matching .md link into a pageMention", () => {
    const blocks = [
      {
        type: "paragraph",
        content: [
          { type: "link", href: "Basics.md", content: [] },
          { type: "text", text: "after" },
        ],
      },
    ];
    const r = rewriteMdLinksInBlocks(blocks as never, pages);
    expect(r.rewriteCount).toBe(1);
    const inline = (r.blocks[0] as { content: { type: string; props?: { pageId: string } }[] }).content;
    expect(inline[0].type).toBe("pageMention");
    expect(inline[0].props?.pageId).toBe("p1");
    expect(inline[1].type).toBe("text");
  });

  it("leaves non-matching links untouched and recurses children", () => {
    const blocks = [
      {
        type: "bulletListItem",
        content: [{ type: "link", href: "https://x.com", content: [] }],
        children: [
          {
            type: "paragraph",
            content: [{ type: "link", href: "Basics.md", content: [] }],
          },
        ],
      },
    ];
    const r = rewriteMdLinksInBlocks(blocks as never, pages);
    expect(r.rewriteCount).toBe(1); // only the child .md link
    const top = r.blocks[0] as { content: { type: string }[]; children: { content: { type: string }[] }[] };
    expect(top.content[0].type).toBe("link"); // external link kept
    expect(top.children[0].content[0].type).toBe("pageMention");
  });
});
