import { describe, it, expect } from "vitest";
import { normalizeBlockContent } from "../workspace";

// Guards the MCP content-write fix: page/template/row `content` is a JSONB array
// of BlockNote blocks. Clients (e.g. a Notion import) send minimal blocks with
// no id / props / children; stored verbatim, the editor can't load them and the
// page renders blank. normalizeBlockContent() coerces a JSON string into the
// array AND normalizes every block into a valid BlockNote block.

describe("normalizeBlockContent", () => {
  it("normalizes a minimal block: adds id, full props, children, inline content", () => {
    const result = normalizeBlockContent([{ type: "paragraph", content: "hi" }]);
    expect("blocks" in result).toBe(true);
    const [b] = (result as { blocks: Record<string, unknown>[] }).blocks;
    expect(typeof b.id).toBe("string");
    expect(b.props).toEqual({
      textColor: "default",
      backgroundColor: "default",
      textAlignment: "left",
    });
    expect(b.content).toEqual([{ type: "text", text: "hi", styles: {} }]);
    expect(b.children).toEqual([]);
  });

  it("fills type-specific props (heading level, checkListItem checked)", () => {
    const result = normalizeBlockContent([
      { type: "heading", props: { level: 2 }, content: "Title" },
      { type: "checkListItem", content: "todo" },
    ]);
    const [h, c] = (result as { blocks: Record<string, unknown>[] }).blocks;
    expect((h.props as Record<string, unknown>).level).toBe(2);
    expect((c.props as Record<string, unknown>).checked).toBe(false);
  });

  it("preserves an existing block id instead of regenerating", () => {
    const result = normalizeBlockContent([
      { id: "keep-me", type: "paragraph", content: [] },
    ]);
    const [b] = (result as { blocks: Record<string, unknown>[] }).blocks;
    expect(b.id).toBe("keep-me");
  });

  it("repairs a bad /workspace/page/ inline link href", () => {
    const result = normalizeBlockContent([
      {
        type: "paragraph",
        content: [
          {
            type: "link",
            href: "/workspace/page/abc-123",
            content: [{ type: "text", text: "x", styles: {} }],
          },
        ],
      },
    ]);
    const [b] = (result as { blocks: Record<string, unknown>[] }).blocks;
    const link = (b.content as Array<Record<string, unknown>>)[0];
    expect(link.href).toBe("/workspace/abc-123");
  });

  it("accepts an empty array", () => {
    expect(normalizeBlockContent([])).toEqual({ blocks: [] });
  });

  it("preserves a table block's structured object content (does not wipe it to [])", () => {
    const tableContent = {
      type: "tableContent",
      columnWidths: [null, null],
      rows: [
        { cells: [[{ type: "text", text: "A", styles: {} }], []] },
        { cells: [[{ type: "text", text: "B", styles: {} }], []] },
      ],
    };
    const result = normalizeBlockContent([
      { type: "table", content: tableContent },
    ]);
    const [b] = (result as { blocks: Record<string, unknown>[] }).blocks;
    expect(b.type).toBe("table");
    // The whole table body survives intact — previously this object hit the
    // `else` branch and was silently replaced with an empty [].
    expect(b.content).toEqual(tableContent);
  });

  it("parses a JSON string of an array and normalizes it (the reported bug)", () => {
    const result = normalizeBlockContent(
      JSON.stringify([{ type: "heading", content: "Title" }]),
    );
    const [b] = (result as { blocks: Record<string, unknown>[] }).blocks;
    expect(b.type).toBe("heading");
    expect(typeof b.id).toBe("string");
    expect((b.props as Record<string, unknown>).level).toBe(1);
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
