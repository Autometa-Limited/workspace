import { describe, it, expect } from "vitest";
import { parseFrontmatter } from "../markdown-frontmatter";

describe("parseFrontmatter — no frontmatter", () => {
  it("plain markdown returns body untouched + null frontmatter", () => {
    const src = "# Hello\n\nparagraph.";
    const out = parseFrontmatter(src);
    expect(out.frontmatter).toBeNull();
    expect(out.body).toBe(src);
  });

  it("source with --- mid-document is not parsed as frontmatter", () => {
    const src = "intro\n\n---\nbody";
    const out = parseFrontmatter(src);
    expect(out.frontmatter).toBeNull();
    expect(out.body).toBe(src);
  });

  it("empty input returns null + empty body", () => {
    expect(parseFrontmatter("")).toEqual({ frontmatter: null, body: "" });
  });
});

describe("parseFrontmatter — basic key:value", () => {
  it("parses title + icon", () => {
    const src = `---\ntitle: My Page\nicon: 📄\n---\nbody here`;
    const out = parseFrontmatter(src);
    expect(out.frontmatter).toEqual({ title: "My Page", icon: "📄" });
    expect(out.body).toBe("body here");
  });

  it("eats trailing whitespace + newlines after the closing ---", () => {
    // \s* in the closing-match swallows the blank line + newline,
    // so body starts at the first content character. Known parser
    // behavior.
    const src = `---\ntitle: X\n---\n\nbody`;
    const out = parseFrontmatter(src);
    expect(out.frontmatter).toEqual({ title: "X" });
    expect(out.body).toBe("body");
  });

  it("ignores blank lines + comment lines", () => {
    const src = `---\n# this is a comment\n\ntitle: T\n# another\n---\n`;
    const out = parseFrontmatter(src);
    expect(out.frontmatter).toEqual({ title: "T" });
  });

  it("ignores lines missing a colon", () => {
    const src = `---\ntitle: T\nbogusline\nicon: 📄\n---\n`;
    const out = parseFrontmatter(src);
    expect(out.frontmatter).toEqual({ title: "T", icon: "📄" });
  });

  it("ignores empty key (line starts with colon)", () => {
    const src = `---\n: novalue\ntitle: T\n---\n`;
    const out = parseFrontmatter(src);
    expect(out.frontmatter).toEqual({ title: "T" });
  });
});

describe("parseFrontmatter — quoting", () => {
  it("unwraps double quotes (preserves inner colon)", () => {
    const src = `---\ntitle: "Hello: world"\n---\n`;
    expect(parseFrontmatter(src).frontmatter?.title).toBe("Hello: world");
  });

  it("unwraps single quotes", () => {
    const src = `---\ntitle: 'Hello'\n---\n`;
    expect(parseFrontmatter(src).frontmatter?.title).toBe("Hello");
  });

  it("leaves unbalanced quotes alone", () => {
    const src = `---\ntitle: "Hello\n---\n`;
    expect(parseFrontmatter(src).frontmatter?.title).toBe('"Hello');
  });
});

describe("parseFrontmatter — type coercion", () => {
  it("true / false become booleans", () => {
    const src = `---\nis_public: true\nis_archived: false\n---\n`;
    const fm = parseFrontmatter(src).frontmatter;
    expect(fm?.is_public).toBe(true);
    expect(fm?.is_archived).toBe(false);
  });

  it("integers become numbers", () => {
    const src = `---\nposition: 42\nyear: 2026\n---\n`;
    const fm = parseFrontmatter(src).frontmatter;
    expect(fm?.position).toBe(42);
    expect(fm?.year).toBe(2026);
  });

  it("decimals become numbers", () => {
    const src = `---\nratio: 3.14\n---\n`;
    expect(parseFrontmatter(src).frontmatter?.ratio).toBe(3.14);
  });

  it("negative numbers parse correctly", () => {
    const src = `---\noffset: -5\n---\n`;
    expect(parseFrontmatter(src).frontmatter?.offset).toBe(-5);
  });
});

describe("parseFrontmatter — inline arrays", () => {
  it("parses simple [a, b, c]", () => {
    const src = `---\ntags: [foo, bar, baz]\n---\n`;
    expect(parseFrontmatter(src).frontmatter?.tags).toEqual([
      "foo",
      "bar",
      "baz",
    ]);
  });

  it("parses array with quoted entry containing spaces", () => {
    const src = `---\ntags: [foo, "baz qux", bar]\n---\n`;
    expect(parseFrontmatter(src).frontmatter?.tags).toEqual([
      "foo",
      "baz qux",
      "bar",
    ]);
  });

  it("empty array returns []", () => {
    const src = `---\ntags: []\n---\n`;
    expect(parseFrontmatter(src).frontmatter?.tags).toEqual([]);
  });

  it("array with single-quoted entry", () => {
    const src = `---\ntags: ['a', 'b']\n---\n`;
    expect(parseFrontmatter(src).frontmatter?.tags).toEqual(["a", "b"]);
  });
});

describe("parseFrontmatter — edge cases", () => {
  it("CRLF line endings work", () => {
    const src = `---\r\ntitle: X\r\n---\r\nbody`;
    expect(parseFrontmatter(src).frontmatter?.title).toBe("X");
  });

  it("page_type field passes through as string union", () => {
    const src = `---\npage_type: database\n---\n`;
    expect(parseFrontmatter(src).frontmatter?.page_type).toBe("database");
  });

  it("body preserves leading hash heading", () => {
    const src = `---\ntitle: T\n---\n# Hello\n\nbody.`;
    const out = parseFrontmatter(src);
    expect(out.body).toBe("# Hello\n\nbody.");
  });
});
