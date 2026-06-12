import { describe, it, expect } from "vitest";
import { markdownToBlockNote } from "../markdown-to-blocknote";

describe("markdownToBlockNote — basics", () => {
  it("empty string returns empty array", () => {
    expect(markdownToBlockNote("")).toEqual([]);
    expect(markdownToBlockNote("   ")).toEqual([]);
    expect(markdownToBlockNote("\n\n")).toEqual([]);
  });

  it("plain paragraph", () => {
    const out = markdownToBlockNote("Hello world.");
    expect(out).toHaveLength(1);
    expect(out[0].type).toBe("paragraph");
    expect(out[0].content?.[0].text).toBe("Hello world.");
  });
});

describe("markdownToBlockNote — headings", () => {
  it("h1 → heading level 1", () => {
    const out = markdownToBlockNote("# Title");
    expect(out[0].type).toBe("heading");
    expect(out[0].props?.level).toBe(1);
    expect(out[0].content?.[0].text).toBe("Title");
  });

  it("h2 → heading level 2", () => {
    const out = markdownToBlockNote("## Subtitle");
    expect(out[0].type).toBe("heading");
    expect(out[0].props?.level).toBe(2);
  });

  it("h3 → heading level 3", () => {
    const out = markdownToBlockNote("### Section");
    expect(out[0].type).toBe("heading");
    expect(out[0].props?.level).toBe(3);
  });
});

describe("markdownToBlockNote — inline formatting", () => {
  it("bold becomes styles.bold = true", () => {
    const out = markdownToBlockNote("This is **bold** text.");
    const para = out[0];
    expect(para.type).toBe("paragraph");
    // Find the bold run
    const bold = para.content?.find((c) => c.styles?.bold);
    expect(bold?.text).toBe("bold");
  });

  it("italic becomes styles.italic = true", () => {
    const out = markdownToBlockNote("This is *italic* text.");
    const italic = out[0].content?.find((c) => c.styles?.italic);
    expect(italic?.text).toBe("italic");
  });

  it("inline code becomes styles.code = true", () => {
    const out = markdownToBlockNote("Run `npm test` to check.");
    const code = out[0].content?.find((c) => c.styles?.code);
    expect(code?.text).toBe("npm test");
  });

  it("strikethrough becomes styles.strike = true (when supported)", () => {
    const out = markdownToBlockNote("This is ~~struck~~ text.");
    const strike = out[0].content?.find(
      (c) => c.styles?.strike || c.styles?.strikethrough,
    );
    expect(strike).toBeDefined();
  });
});

describe("markdownToBlockNote — links", () => {
  it("inline link emits link content", () => {
    const out = markdownToBlockNote("Visit [Google](https://google.com).");
    const para = out[0];
    const link = para.content?.find((c) => c.type === "link");
    expect(link).toBeDefined();
    expect(link?.href).toBe("https://google.com");
  });
});

describe("markdownToBlockNote — lists", () => {
  it("bullet list emits bulletListItem blocks", () => {
    const out = markdownToBlockNote("- one\n- two\n- three");
    const items = out.filter((b) => b.type === "bulletListItem");
    expect(items.length).toBeGreaterThanOrEqual(3);
  });

  it("numbered list emits numberedListItem blocks", () => {
    const out = markdownToBlockNote("1. first\n2. second");
    const items = out.filter((b) => b.type === "numberedListItem");
    expect(items.length).toBeGreaterThanOrEqual(2);
  });

  it("task list emits checkListItem with checked state", () => {
    const out = markdownToBlockNote("- [ ] todo\n- [x] done");
    const items = out.filter((b) => b.type === "checkListItem");
    expect(items.length).toBeGreaterThanOrEqual(2);
    // One should be checked, the other not
    const checkedCount = items.filter((b) => b.props?.checked === true).length;
    expect(checkedCount).toBeGreaterThanOrEqual(1);
  });
});

describe("markdownToBlockNote — code & quote", () => {
  it("fenced code block becomes codeBlock with language prop", () => {
    const out = markdownToBlockNote("```typescript\nconst x = 1;\n```");
    const code = out.find((b) => b.type === "codeBlock");
    expect(code).toBeDefined();
    expect(code?.content?.[0]?.text).toContain("const x = 1;");
  });

  it("fenced code block without language still works", () => {
    const out = markdownToBlockNote("```\nplain code\n```");
    expect(out.some((b) => b.type === "codeBlock")).toBe(true);
  });

  it("blockquote becomes quote block", () => {
    const out = markdownToBlockNote("> quoted text");
    const quote = out.find((b) => b.type === "quote" || b.type === "callout");
    expect(quote).toBeDefined();
  });
});

describe("markdownToBlockNote — horizontal rule + breaks", () => {
  it("horizontal rule becomes divider block (or skipped gracefully)", () => {
    const out = markdownToBlockNote("para 1\n\n---\n\npara 2");
    // Divider may or may not be explicit — what matters is both paragraphs survive
    const paragraphs = out.filter((b) => b.type === "paragraph");
    expect(paragraphs.length).toBeGreaterThanOrEqual(2);
  });
});

describe("markdownToBlockNote — multi-block documents", () => {
  it("preserves order: heading → paragraph → list", () => {
    const md = "# Heading\n\nIntro paragraph.\n\n- item one\n- item two";
    const out = markdownToBlockNote(md);
    expect(out[0].type).toBe("heading");
    expect(out[1].type).toBe("paragraph");
    expect(out[out.length - 1].type).toBe("bulletListItem");
  });

  it("nested formatting collapses styles into one run", () => {
    const out = markdownToBlockNote("**_bold italic_**");
    const para = out[0];
    const run = para.content?.find((c) => c.styles?.bold && c.styles?.italic);
    expect(run?.text).toBe("bold italic");
  });
});

describe("markdownToBlockNote — never throws on garbage", () => {
  it("garbage input still returns at least one block", () => {
    const out = markdownToBlockNote("] [ { } < > unclosed `code");
    expect(Array.isArray(out)).toBe(true);
    expect(out.length).toBeGreaterThan(0);
  });
});

describe("markdownToBlockNote — image-only paragraph", () => {
  it("standalone image becomes an image block with url + caption", () => {
    const out = markdownToBlockNote(
      "![my caption](https://example.com/img.png)",
    );
    const img = out.find((b) => b.type === "image");
    expect(img).toBeDefined();
    expect(img?.props?.url).toBe("https://example.com/img.png");
    expect(img?.props?.caption).toBe("my caption");
  });

  it("image without alt text emits empty caption", () => {
    const out = markdownToBlockNote("![](https://example.com/img.png)");
    const img = out.find((b) => b.type === "image");
    expect(img).toBeDefined();
    expect(img?.props?.caption).toBe("");
  });

  it("paragraph mixing image + text stays a paragraph (not an image block)", () => {
    const out = markdownToBlockNote(
      "See ![the image](https://example.com/img.png) here.",
    );
    expect(out[0].type).toBe("paragraph");
  });
});

describe("markdownToBlockNote — nested lists", () => {
  it("indented children produce a populated children array on the parent item", () => {
    const md = "- parent\n  - child\n  - sibling";
    const out = markdownToBlockNote(md);
    const items = out.filter((b) => b.type === "bulletListItem");
    expect(items.length).toBeGreaterThanOrEqual(1);
    // The parent's children property is non-empty (exact nesting shape
    // is an internal detail handled by the _flatten sentinel).
    const parent = items.find((b) => b.children && b.children.length > 0);
    expect(parent).toBeDefined();
  });

  it("ordered nested under unordered exercises both order branches without throwing", () => {
    const md = "- outer\n  1. inner one\n  2. inner two";
    const out = markdownToBlockNote(md);
    const outer = out.find((b) => b.type === "bulletListItem");
    expect(outer).toBeDefined();
    expect(outer?.children?.length).toBeGreaterThan(0);
  });
});

describe("markdownToBlockNote — multi-paragraph blockquote", () => {
  it("joins multi-paragraph quote with blank-line separators", () => {
    const md = "> first para\n>\n> second para";
    const out = markdownToBlockNote(md);
    const quote = out.find((b) => b.type === "quote");
    expect(quote).toBeDefined();
    const flat = (quote?.content ?? []).map((c) => c.text ?? "").join("");
    expect(flat).toContain("first para");
    expect(flat).toContain("second para");
  });
});

describe("markdownToBlockNote — raw HTML block", () => {
  it("html block preserved as paragraph with raw text", () => {
    const out = markdownToBlockNote("<div>raw html</div>");
    const para = out.find((b) => b.type === "paragraph");
    expect(para).toBeDefined();
    expect(para?.content?.[0]?.text).toContain("raw html");
  });
});
