import { describe, it, expect } from "vitest";
import { looksLikeMarkdown } from "../markdown-detect";

// The paste handler gates "parse pasted text into formatted blocks" on this
// heuristic. These tests pin both directions: real markdown source must be
// detected (so it renders formatted), and ordinary prose must NOT be (so it
// falls through to BlockNote's default paste and isn't mangled).

describe("looksLikeMarkdown — detects markdown source", () => {
  it.each([
    ["heading", "# Title"],
    ["h6 heading", "###### Deep"],
    ["bullet list (-)", "- one\n- two"],
    ["bullet list (*)", "* item"],
    ["bullet list (+)", "+ item"],
    ["ordered list", "1. first\n2. second"],
    ["blockquote", "> a quote"],
    ["fenced code", "```ts\nconst x = 1;\n```"],
    ["horizontal rule", "---"],
    ["link", "see [docs](https://example.com)"],
    ["bold", "this is **bold** text"],
    ["inline code", "run `npm test` now"],
    ["table row", "| a | b |\n| - | - |"],
    ["indented bullet", "   - nested-ish"],
  ])("returns true for %s", (_label, input) => {
    expect(looksLikeMarkdown(input)).toBe(true);
  });
});

describe("looksLikeMarkdown — leaves ordinary text alone", () => {
  it.each([
    ["plain sentence", "Just a normal sentence with no markers."],
    ["multi-line prose", "First line of prose.\nSecond line of prose."],
    ["number not a list", "There were 3. apples"],
    ["hash mid-line", "issue #42 is open"],
    ["dash mid-word", "well-formed hyphenated-word"],
    ["single asterisk", "5 * 3 = 15"],
    ["empty string", ""],
  ])("returns false for %s", (_label, input) => {
    expect(looksLikeMarkdown(input)).toBe(false);
  });

  it("returns false for null / undefined", () => {
    expect(looksLikeMarkdown(null)).toBe(false);
    expect(looksLikeMarkdown(undefined)).toBe(false);
  });
});
