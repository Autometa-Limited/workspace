import { describe, it, expect } from "vitest";
import { normalizeBlockContent } from "../workspace";

// Guards the MCP content-write fix: page/template `content` is a JSONB array of
// BlockNote blocks. Clients that send the array JSON-encoded as a string used to
// have it stored verbatim, so the editor couldn't re-seed and fell back to an
// empty paragraph. normalizeBlockContent() coerces a JSON string into the array
// and rejects anything that isn't (or can't become) an array.

describe("normalizeBlockContent", () => {
  it("passes a real array through unchanged", () => {
    const blocks = [{ type: "paragraph", content: "hi" }];
    expect(normalizeBlockContent(blocks)).toEqual({ blocks });
  });

  it("accepts an empty array", () => {
    expect(normalizeBlockContent([])).toEqual({ blocks: [] });
  });

  it("parses a JSON string of an array (the reported bug)", () => {
    const blocks = [
      { type: "heading", content: "Title" },
      { type: "paragraph", content: "body" },
    ];
    const result = normalizeBlockContent(JSON.stringify(blocks));
    expect(result).toEqual({ blocks });
  });

  it("treats an empty / whitespace string as an empty document", () => {
    expect(normalizeBlockContent("")).toEqual({ blocks: [] });
    expect(normalizeBlockContent("   ")).toEqual({ blocks: [] });
  });

  it("rejects a JSON string that parses to a non-array (object)", () => {
    const result = normalizeBlockContent(JSON.stringify({ type: "paragraph" }));
    expect(result).toHaveProperty("error");
    expect("error" in result && result.error).toMatch(/non-array/i);
  });

  it("rejects a JSON string that parses to a primitive", () => {
    expect(normalizeBlockContent("42")).toHaveProperty("error");
  });

  it("rejects an unparseable / plain-text string", () => {
    const result = normalizeBlockContent("just some text");
    expect(result).toHaveProperty("error");
    expect("error" in result && result.error).toMatch(/unparseable/i);
  });

  it("rejects non-string, non-array values", () => {
    expect(normalizeBlockContent(undefined)).toHaveProperty("error");
    expect(normalizeBlockContent(null)).toHaveProperty("error");
    expect(normalizeBlockContent({ foo: "bar" })).toHaveProperty("error");
    expect(normalizeBlockContent(123)).toHaveProperty("error");
  });
});
