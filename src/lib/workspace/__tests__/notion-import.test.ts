import { describe, it, expect } from "vitest";
import {
  preprocessNotionMarkdown,
  pageLinkBlock,
  columnBlock,
  columnListBlock,
  pageMentionParagraph,
  addBlockIds,
  notionMarkdownToBlocks,
  collectImageBlocks,
} from "../notion-import";

// Helpers to read loosely-typed block fields in assertions.
const t = (b: unknown) => (b as { type?: string }).type;
const props = (b: unknown) => (b as { props?: Record<string, unknown> }).props ?? {};
const children = (b: unknown) => (b as { children?: unknown[] }).children ?? [];
const blockText = (b: unknown): string =>
  ((b as { content?: Array<{ text?: string }> }).content ?? [])
    .map((c) => c.text ?? "")
    .join("");

// ────────────────────────────────────────────────────────────────────────────
// Unit: preprocessNotionMarkdown
// ────────────────────────────────────────────────────────────────────────────
describe("preprocessNotionMarkdown", () => {
  it("strips <span> wrappers but keeps the inner text", () => {
    const out = preprocessNotionMarkdown(
      'Intro <span discussion-urls="discussion://a/b/c">commented text</span> end',
    );
    expect(out).toContain("commented text");
    expect(out).not.toContain("<span");
    expect(out).not.toContain("discussion-urls");
  });

  it("converts <br> to a newline", () => {
    expect(preprocessNotionMarkdown("line1<br>line2")).toBe("line1\nline2");
    expect(preprocessNotionMarkdown("a<br/>b<br />c")).toBe("a\nb\nc");
  });

  it("drops <empty-block/> spacers", () => {
    expect(preprocessNotionMarkdown("a<empty-block/>b")).toBe("ab");
    expect(preprocessNotionMarkdown("a<empty-block></empty-block>b")).toBe("ab");
  });

  it("converts an HTML <table> into bullet rows", () => {
    const md = `<table header-row="true">
<tr><td>Wrong</td><td>Right</td></tr>
<tr><td>Terminal-based.</td><td>Claude Code lives in your terminal.</td></tr>
</table>`;
    const out = preprocessNotionMarkdown(md);
    expect(out).not.toContain("<table");
    expect(out).not.toContain("<tr");
    expect(out).toContain("- Wrong | Right");
    expect(out).toContain("- Terminal-based. | Claude Code lives in your terminal.");
  });

  it("strips cell attributes and nested inline tags from a table", () => {
    // Notion emits attribute-laden <tr>/<td> and inline markup inside cells.
    const md = `<table header-row="true">
<tr class="r"><td colspan="2"><strong>Wrong</strong></td><td>Right</td></tr>
</table>`;
    const out = preprocessNotionMarkdown(md);
    expect(out).toContain("- Wrong | Right");
    expect(out).not.toContain("<td");
    expect(out).not.toContain("colspan");
    expect(out).not.toContain("<strong");
  });

  it("drops <empty-block /> even with internal whitespace", () => {
    expect(preprocessNotionMarkdown("a<empty-block />b")).toBe("ab");
  });

  it("strips span tags exactly, injecting nothing", () => {
    // toBe (not toContain) so a replacement that injects text is caught.
    expect(preprocessNotionMarkdown('a<span x="1">b</span>c')).toBe("abc");
  });

  it("is a no-op on plain markdown", () => {
    const md = "# Title\n\nSome **bold** text.\n\n- a\n- b";
    expect(preprocessNotionMarkdown(md)).toBe(md);
  });

  it("handles empty / falsy input", () => {
    expect(preprocessNotionMarkdown("")).toBe("");
  });
});

// ────────────────────────────────────────────────────────────────────────────
// Unit: block builders
// ────────────────────────────────────────────────────────────────────────────
describe("block builders", () => {
  it("pageLinkBlock has the editor-native shape", () => {
    const b = pageLinkBlock("page-123");
    expect(t(b)).toBe("pageLink");
    expect(props(b)).toEqual({ pageId: "page-123" });
    expect(children(b)).toEqual([]);
    expect(typeof (b as { id: string }).id).toBe("string");
  });

  it("columnListBlock wraps columns, each column its children", () => {
    const cl = columnListBlock([
      columnBlock([pageLinkBlock("a")]),
      columnBlock([pageLinkBlock("b"), pageLinkBlock("c")]),
    ]);
    expect(t(cl)).toBe("columnList");
    expect(children(cl)).toHaveLength(2);
    expect(t(children(cl)[0])).toBe("column");
    expect(props(children(cl)[0])).toEqual({ width: 1 });
    expect(children(children(cl)[1])).toHaveLength(2); // 2 pageLinks in col 2
    expect(t(children(children(cl)[1])[0])).toBe("pageLink");
  });

  it("pageMentionParagraph carries an inline pageMention (not a string/link)", () => {
    const p = pageMentionParagraph("vid-1");
    expect(t(p)).toBe("paragraph");
    const inline = (p as { content: Array<{ type: string; props: Record<string, unknown> }> })
      .content[0];
    expect(inline.type).toBe("pageMention");
    expect(inline.props).toEqual({ pageId: "vid-1", pageIcon: "", pageTitle: "" });
  });
});

// ────────────────────────────────────────────────────────────────────────────
// Unit: addBlockIds
// ────────────────────────────────────────────────────────────────────────────
describe("addBlockIds", () => {
  it("stamps a unique id on every block, recursively", () => {
    const blocks = [
      { type: "paragraph", content: [], children: [] },
      { type: "columnList", children: [{ type: "column", children: [{ type: "paragraph" }] }] },
    ] as never[];
    addBlockIds(blocks);
    const ids: string[] = [];
    const walk = (arr: unknown[]) => {
      for (const b of arr) {
        ids.push((b as { id: string }).id);
        const ch = (b as { children?: unknown[] }).children;
        if (Array.isArray(ch)) walk(ch);
      }
    };
    walk(blocks);
    expect(ids.every((id) => typeof id === "string" && id.length > 0)).toBe(true);
    expect(new Set(ids).size).toBe(ids.length); // all unique
  });

  it("defaults a missing props field to an empty object", () => {
    const blocks = [{ type: "paragraph" }] as never[];
    addBlockIds(blocks);
    // Guards the `if (!b.props) b.props = {}` branch — without it the editor
    // chokes on a prop-less block.
    expect((blocks[0] as { props?: unknown }).props).toEqual({});
  });

  it("recurses so a nested block actually receives its own id", () => {
    const blocks = [
      { type: "columnList", children: [{ type: "column", children: [{ type: "paragraph" }] }] },
    ] as never[];
    addBlockIds(blocks);
    const col = (blocks[0] as { children: Array<{ id: string; children: Array<{ id: string }> }> })
      .children[0];
    const para = col.children[0];
    // If recursion is skipped, these stay undefined.
    expect(typeof col.id).toBe("string");
    expect(col.id.length).toBeGreaterThan(0);
    expect(typeof para.id).toBe("string");
    expect(para.id.length).toBeGreaterThan(0);
  });

  it("drops an empty children array so the editor treats the block as a leaf", () => {
    const blocks = [{ type: "paragraph", children: [] }] as never[];
    addBlockIds(blocks);
    // Guards the `else if (b.children) delete b.children` branch.
    expect("children" in (blocks[0] as object)).toBe(false);
  });
});

// ────────────────────────────────────────────────────────────────────────────
// Golden path: real Notion-flavored page samples (mirror the actual import work)
// ────────────────────────────────────────────────────────────────────────────
describe("golden path: notionMarkdownToBlocks", () => {
  it("Voice Over style page — table becomes bullets, no raw HTML leaks", () => {
    const md = `# Voiceover Guide

<table header-row="true">
<tr><td>Wrong</td><td>Right</td></tr>
<tr><td>"Terminal-based."</td><td>"It lives in your terminal."</td></tr>
</table>

> Read it out loud.`;
    const blocks = notionMarkdownToBlocks(md);
    const serialized = JSON.stringify(blocks);
    // No HTML artifacts survived into the block tree.
    expect(serialized).not.toContain("<table");
    expect(serialized).not.toContain("<tr");
    expect(serialized).not.toContain("<span");
    // Heading + list + quote present.
    expect(blocks.some((b) => t(b) === "heading")).toBe(true);
    expect(blocks.some((b) => t(b) === "bulletListItem")).toBe(true);
    expect(blocks.some((b) => t(b) === "quote")).toBe(true);
    // Every block has an id.
    expect(blocks.every((b) => typeof (b as { id?: string }).id === "string")).toBe(true);
  });

  it("Production style page — standalone image becomes an image block", () => {
    const md = `## Handoff

Some text.

![Visual first example](https://example.com/img.png)`;
    const blocks = notionMarkdownToBlocks(md);
    const imgs = collectImageBlocks(blocks);
    expect(imgs).toHaveLength(1);
    expect(props(imgs[0]).url).toBe("https://example.com/img.png");
    expect(props(imgs[0]).caption).toBe("Visual first example");
  });

  it("collects an image nested inside columns (recursive walk)", () => {
    const blocks = [
      {
        type: "columnList",
        children: [
          { type: "column", children: [{ type: "image", props: { url: "https://x/nested.png" } }] },
        ],
      },
    ] as never[];
    const imgs = collectImageBlocks(blocks);
    // If the recursion guard is broken, this returns 0.
    expect(imgs).toHaveLength(1);
    expect(props(imgs[0]).url).toBe("https://x/nested.png");
  });

  it("strips a discussion-anchored span into clean paragraph text", () => {
    const md = `Intro <span discussion-urls="discussion://x/y/z">the actual line</span> tail`;
    const blocks = notionMarkdownToBlocks(md);
    expect(blocks.some((b) => blockText(b).includes("the actual line"))).toBe(true);
    expect(JSON.stringify(blocks)).not.toContain("discussion-urls");
  });
});

// ────────────────────────────────────────────────────────────────────────────
// Golden path: Dashboard / Onboarding layout shapes (what the editor re-seeds)
// ────────────────────────────────────────────────────────────────────────────
describe("golden path: layout block trees", () => {
  it("Dashboard 2-column section layout matches the editor's columnList shape", () => {
    // Col 1: Channel SOPs, Thumbnail System ; Col 2: Channel Testing, Formats
    const layout = [
      columnListBlock([
        columnBlock([pageLinkBlock("channel-sops"), pageLinkBlock("thumb-system")]),
        columnBlock([pageLinkBlock("channel-testing"), pageLinkBlock("formats")]),
      ]),
      pageLinkBlock("documentation"),
    ];
    expect(t(layout[0])).toBe("columnList");
    const cols = children(layout[0]);
    expect(cols).toHaveLength(2);
    expect(children(cols[0]).map(t)).toEqual(["pageLink", "pageLink"]);
    expect(props((children(cols[0])[0]) as unknown)).toEqual({ pageId: "channel-sops" });
    // Full-width link below the columns.
    expect(t(layout[1])).toBe("pageLink");
  });

  it("Onboarding container body is a flat list of pageMention paragraphs (round-trips in editor)", () => {
    const childIds = ["basic", "ai-labs"];
    const body = childIds.map(pageMentionParagraph);
    expect(body.map(t)).toEqual(["paragraph", "paragraph"]);
    expect(
      body.every((p) => {
        const inline = (p as { content: Array<{ type: string }> }).content[0];
        return inline.type === "pageMention";
      }),
    ).toBe(true);
    // Distinct ids, distinct targets.
    const targets = body.map(
      (p) => (p as { content: Array<{ props: { pageId: string } }> }).content[0].props.pageId,
    );
    expect(targets).toEqual(["basic", "ai-labs"]);
  });
});
