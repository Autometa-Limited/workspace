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

  it("a flat list item has children: undefined, never an empty array", () => {
    // Pins the `childBlocks.length > 0 ? childBlocks : undefined` contract:
    // items without nesting must omit children (undefined), not carry `[]`.
    const out = markdownToBlockNote("- a\n- b\n- c");
    const items = out.filter((b) => b.type === "bulletListItem");
    expect(items.length).toBe(3);
    for (const it of items) expect(it.children).toBeUndefined();
  });
});

describe("markdownToBlockNote — multi-paragraph blockquote", () => {
  it("joins multi-paragraph quote with blank-line separators", () => {
    const md = "> first para\n>\n> second para";
    const out = markdownToBlockNote(md);
    const quote = out.find((b) => b.type === "quote");
    expect(quote).toBeDefined();
    const flat = (quote?.content ?? []).map((c) => c.text ?? "").join("");
    // Exact blank-line separator between the two paragraphs.
    expect(flat).toBe("first para\n\nsecond para");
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

// ────────────────────────────────────────────────────────────────────────────
// Mutation-hardened: exact assertions + previously-uncovered branches.
// These exist to KILL surviving mutants (line coverage was 100% but the
// assertions were too loose to catch broken logic).
// ────────────────────────────────────────────────────────────────────────────
describe("markdownToBlockNote — heading depth is clamped to 1..3", () => {
  it("h4/h5/h6 all clamp to level 3 (Math.min(3, …))", () => {
    expect(markdownToBlockNote("#### four")[0].props?.level).toBe(3);
    expect(markdownToBlockNote("###### six")[0].props?.level).toBe(3);
  });

  it("each valid depth maps exactly (no off-by-one)", () => {
    expect(markdownToBlockNote("# a")[0].props?.level).toBe(1);
    expect(markdownToBlockNote("## a")[0].props?.level).toBe(2);
    expect(markdownToBlockNote("### a")[0].props?.level).toBe(3);
  });
});

describe("markdownToBlockNote — exact inline shapes", () => {
  it("plain text run carries an empty styles object, not bold/italic", () => {
    const run = markdownToBlockNote("plain")[0].content?.[0];
    expect(run?.type).toBe("text");
    expect(run?.text).toBe("plain");
    expect(run?.styles).toEqual({});
  });

  it("inline code sets ONLY code: true", () => {
    const run = markdownToBlockNote("`x`")[0].content?.[0];
    expect(run?.styles).toEqual({ code: true });
  });

  it("strikethrough sets ONLY strike: true", () => {
    const run = markdownToBlockNote("~~x~~")[0].content?.find((c) => c.text === "x");
    expect(run?.styles).toEqual({ strike: true });
  });

  it("link node has type link, exact href, and inline text child", () => {
    const link = markdownToBlockNote("[label](https://e.com)")[0].content?.find(
      (c) => c.type === "link",
    );
    expect(link?.href).toBe("https://e.com");
    expect(link?.content?.[0]?.text).toBe("label");
  });

  it("escaped markdown char is preserved as literal text", () => {
    // `\*` → marked emits an `escape` token; the literal asterisk must survive.
    const out = markdownToBlockNote("a \\* b");
    const text = (out[0].content ?? []).map((c) => c.text ?? "").join("");
    expect(text).toContain("*");
  });

  it("hard line break emits a newline-bearing text run", () => {
    // Two trailing spaces before the newline → marked `br` token.
    const out = markdownToBlockNote("line1  \nline2");
    const text = (out[0].content ?? []).map((c) => c.text ?? "").join("");
    expect(text).toContain("\n");
  });

  it("inline (mid-paragraph) image degrades to a link with alt text", () => {
    const out = markdownToBlockNote("see ![alt](https://e.com/i.png) end");
    expect(out[0].type).toBe("paragraph");
    const link = out[0].content?.find((c) => c.type === "link");
    expect(link?.href).toBe("https://e.com/i.png");
    expect(link?.content?.[0]?.text).toBe("alt");
  });

  it("inline image without alt falls back to the href as link text", () => {
    // Exercises the `t.text || t.href` fallback.
    const out = markdownToBlockNote("see ![](https://e.com/i.png) end");
    const link = out[0].content?.find((c) => c.type === "link");
    expect(link?.content?.[0]?.text).toBe("https://e.com/i.png");
  });

  it("inline raw HTML is preserved verbatim as text runs", () => {
    // Exercises the inline `html` case (was previously uncovered).
    const out = markdownToBlockNote("see <sub>x</sub> end");
    const text = (out[0].content ?? []).map((c) => c.text ?? "").join("");
    expect(text).toContain("<sub>");
    expect(text).toContain("</sub>");
    expect(text).toContain("x");
  });
});

describe("markdownToBlockNote — code block exact props", () => {
  it("captures the fence language verbatim", () => {
    const code = markdownToBlockNote("```typescript\nconst x = 1;\n```").find(
      (b) => b.type === "codeBlock",
    );
    expect(code?.props?.language).toBe("typescript");
    expect(code?.content?.[0]?.text).toBe("const x = 1;");
  });

  it("no language → empty-string language, not undefined", () => {
    const code = markdownToBlockNote("```\nplain\n```").find((b) => b.type === "codeBlock");
    expect(code?.props?.language).toBe("");
  });
});

describe("markdownToBlockNote — list item types are exact", () => {
  it("checkbox items report their checked state precisely", () => {
    const items = markdownToBlockNote("- [ ] todo\n- [x] done").filter(
      (b) => b.type === "checkListItem",
    );
    expect(items).toHaveLength(2);
    expect(items[0].props?.checked).toBe(false);
    expect(items[1].props?.checked).toBe(true);
  });

  it("ordered list items are numberedListItem, not bullet", () => {
    const out = markdownToBlockNote("1. a\n2. b");
    expect(out.map((b) => b.type)).toEqual(["numberedListItem", "numberedListItem"]);
  });

  it("plain bullet items have no checked prop", () => {
    const item = markdownToBlockNote("- a")[0];
    expect(item.type).toBe("bulletListItem");
    expect(item.props).toBeUndefined();
  });
});

describe("markdownToBlockNote — horizontal rule + unknown blocks", () => {
  it("--- emits an actual horizontalRule block", () => {
    const out = markdownToBlockNote("a\n\n---\n\nb");
    expect(out.some((b) => b.type === "horizontalRule")).toBe(true);
  });

  it("an unsupported block (GFM table) degrades to a paragraph, never dropped", () => {
    const md = "| h1 | h2 |\n| --- | --- |\n| a | b |";
    const out = markdownToBlockNote(md);
    expect(out.length).toBeGreaterThan(0);
    const text = out
      .flatMap((b) => b.content ?? [])
      .map((c) => c.text ?? "")
      .join(" ");
    // Data survives even though tables aren't a native block type.
    expect(text).toContain("h1");
    expect(text).toContain("a");
  });
});

// ────────────────────────────────────────────────────────────────────────────
// Inline-run IDENTITY assertions. Every emitted run must carry the exact
// `type: "text"` tag (BlockNote rejects an untyped/empty-typed inline run on
// load). The looser tests above only checked `.text`/`.styles`, so a broken
// `type` literal slipped through — these pin the type and the exact text for
// each construct that produces an inline run.
// ────────────────────────────────────────────────────────────────────────────
describe("markdownToBlockNote — inline run identity (exact .type + text)", () => {
  it("escaped char is a literal text run, not the raw backslash sequence", () => {
    // `\*` → escape token. Dropping the `escape` case would fall back to the
    // raw token text ("\\*"); the run must be a `text` node holding just "*".
    const c = markdownToBlockNote("a \\* b")[0].content ?? [];
    expect(c[1]?.type).toBe("text");
    expect(c[1]?.text).toBe("*");
  });

  it("inline code is a text run carrying the code style", () => {
    const c = markdownToBlockNote("`x`")[0].content ?? [];
    expect(c[0]?.type).toBe("text");
    expect(c[0]?.styles).toEqual({ code: true });
  });

  it("hard break is a text run whose text is exactly one newline", () => {
    // The `br` token's raw is "  \n" (two spaces + newline); the emitted run
    // must normalise to a bare "\n" text node, not the raw whitespace.
    const c = markdownToBlockNote("line1  \nline2")[0].content ?? [];
    const nl = c.find((r) => r.text === "\n");
    expect(nl).toBeDefined();
    expect(nl?.type).toBe("text");
    expect(nl?.text).toBe("\n");
  });

  it("inline image degrades to a link whose child is a text run", () => {
    const link = (markdownToBlockNote("see ![alt](https://e.com/i.png) end")[0]
      .content ?? []).find((r) => r.type === "link");
    expect(link?.content?.[0]?.type).toBe("text");
    expect(link?.content?.[0]?.text).toBe("alt");
  });

  it("inline raw HTML is emitted as text runs", () => {
    const c = markdownToBlockNote("see <sub>x</sub> end")[0].content ?? [];
    const tag = c.find((r) => r.text === "<sub>");
    expect(tag).toBeDefined();
    expect(tag?.type).toBe("text");
  });

  it("multi-paragraph blockquote separator is a text run", () => {
    const quote = markdownToBlockNote("> first\n>\n> second").find(
      (b) => b.type === "quote",
    );
    const sep = (quote?.content ?? []).find((r) => r.text === "\n\n");
    expect(sep).toBeDefined();
    expect(sep?.type).toBe("text");
  });

  it("code-block content is a text run", () => {
    const code = markdownToBlockNote("```ts\nconst x = 1;\n```").find(
      (b) => b.type === "codeBlock",
    );
    expect(code?.content?.[0]?.type).toBe("text");
  });

  it("raw-HTML block content is a text run", () => {
    const para = markdownToBlockNote("<div>raw html</div>").find(
      (b) => b.type === "paragraph",
    );
    expect(para?.content?.[0]?.type).toBe("text");
  });

  it("GFM table degrades to a paragraph block holding a text run", () => {
    const out = markdownToBlockNote("| h1 | h2 |\n| --- | --- |\n| a | b |");
    const para = out.find((b) => b.type === "paragraph");
    expect(para).toBeDefined();
    expect(para?.type).toBe("paragraph");
    expect(para?.content?.[0]?.type).toBe("text");
  });

  it("styled item in a LOOSE list keeps its inline style, not flattened to raw", () => {
    // Loose list items wrap their body in a `paragraph` token. The list walker
    // must unwrap that paragraph so inline marks survive; mis-routing it emits
    // the raw "**x**" with no bold run.
    const items = markdownToBlockNote("- **x**\n\n- y").filter(
      (b) => b.type === "bulletListItem",
    );
    expect(items.length).toBe(2);
    const bold = items[0].content?.find((r) => r.styles?.bold);
    expect(bold?.text).toBe("x");
  });
});
