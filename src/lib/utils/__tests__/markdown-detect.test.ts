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

// ────────────────────────────────────────────────────────────────────────────
// Mutation-hardened: anchor + quantifier boundaries. Each marker is anchored to
// the start of a line (^) and uses specific whitespace quantifiers; these cases
// pin those exact boundaries so a loosened regex (drop ^, \s+→\s, \s*→\S*, drop
// $) is caught instead of silently passing.
// ────────────────────────────────────────────────────────────────────────────
describe("looksLikeMarkdown — markers must be line-anchored (^), not mid-line", () => {
  it.each([
    ["hash mid-line is not a heading", "text # here"],
    ["angle mid-line is not a blockquote", "a > b"],
    ["dashes after a char are not a rule", "x---"],
    ["pipe table must start the line", "x |a|"],
  ])("returns false: %s", (_label, input) => {
    expect(looksLikeMarkdown(input)).toBe(false);
  });
});

describe("looksLikeMarkdown — rule/table must span the whole line ($)", () => {
  it.each([
    ["dashes with trailing text are not a rule", "--- text"],
    ["pipes with trailing text are not a table", "|a| text"],
  ])("returns false: %s", (_label, input) => {
    expect(looksLikeMarkdown(input)).toBe(false);
  });
});

describe("looksLikeMarkdown — whitespace quantifiers are exact", () => {
  it.each([
    ["bullet with two spaces", "-  item"],
    ["ordered with two spaces", "1.  item"],
    ["multi-digit ordered list", "12. item"],
    ["leading-indented ordered list", "  1. item"],
    ["leading-indented blockquote", "  > quote"],
    ["leading-indented rule", "  ---"],
    ["rule with a trailing space", "--- "],
    ["leading-indented table row", "  |a|"],
    ["table row with a trailing space", "|a| "],
    ["inline code at the very start", "`code`"],
  ])("returns true: %s", (_label, input) => {
    expect(looksLikeMarkdown(input)).toBe(true);
  });
});
