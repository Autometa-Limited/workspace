import { describe, it, expect, vi } from "vitest";
import { loadPageContentFromBlocks } from "../blocks-to-content";

// Build a chainable supabase stub. The builder collects every filter
// applied so the test can assert on them, and a terminal `.order()`
// resolves with whatever rows the test queued.
function makeSupabase(rows: unknown[] | null, error: unknown = null) {
  const calls: { from: string; eq: Array<[string, unknown]> } = {
    from: "",
    eq: [],
  };
  const stub = {
    from: vi.fn((tbl: string) => {
      calls.from = tbl;
      return stub;
    }),
    select: vi.fn(() => stub),
    eq: vi.fn((col: string, val: unknown) => {
      calls.eq.push([col, val]);
      return stub;
    }),
    order: vi.fn(async () => ({ data: rows, error })),
    _calls: () => calls,
  };
  return stub;
}

const baseRow = (overrides: Record<string, unknown> = {}) => ({
  id: "block-id",
  type: "paragraph",
  properties: null,
  content: [],
  parent_block_id: null,
  position: 0,
  synced_from_block_id: null,
  ...overrides,
});

describe("loadPageContentFromBlocks", () => {
  it("returns [] and logs when supabase errors", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const sb = makeSupabase(null, { message: "boom" });

    const out = await loadPageContentFromBlocks(sb as never, "p1");

    expect(out).toEqual([]);
    expect(err).toHaveBeenCalled();
    err.mockRestore();
  });

  it("returns [] when no rows match the page", async () => {
    const sb = makeSupabase([]);
    const out = await loadPageContentFromBlocks(sb as never, "p1");
    expect(out).toEqual([]);
  });

  it("filters by page_id + lane='main' + is_archived=false by default", async () => {
    const sb = makeSupabase([]);
    await loadPageContentFromBlocks(sb as never, "page-1");
    const filters = sb._calls().eq;
    expect(filters).toContainEqual(["page_id", "page-1"]);
    expect(filters).toContainEqual(["lane", "main"]);
    expect(filters).toContainEqual(["is_archived", false]);
  });

  it("uses row_id (not page_id) when isRow=true (database row pages)", async () => {
    const sb = makeSupabase([]);
    await loadPageContentFromBlocks(sb as never, "row-9", "main", true);
    const filters = sb._calls().eq;
    expect(filters).toContainEqual(["row_id", "row-9"]);
    expect(filters).not.toContainEqual(["page_id", "row-9"]);
  });

  it("respects an explicit lane (after) so getWorkspacePage's content_after path works", async () => {
    const sb = makeSupabase([]);
    await loadPageContentFromBlocks(sb as never, "p1", "after");
    expect(sb._calls().eq).toContainEqual(["lane", "after"]);
  });

  it("rebuilds a flat document with two siblings preserving SQL order", async () => {
    const sb = makeSupabase([
      baseRow({ id: "a", position: 0 }),
      baseRow({ id: "b", position: 1 }),
    ]);
    const out = await loadPageContentFromBlocks(sb as never, "p1");
    expect(out.map((b) => b.id)).toEqual(["a", "b"]);
  });

  it("sorts siblings by position when SQL order arrived shuffled", async () => {
    const sb = makeSupabase([
      baseRow({ id: "c", position: 2 }),
      baseRow({ id: "a", position: 0 }),
      baseRow({ id: "b", position: 1 }),
    ]);
    const out = await loadPageContentFromBlocks(sb as never, "p1");
    expect(out.map((b) => b.id)).toEqual(["a", "b", "c"]);
  });

  it("nests children under their parent_block_id", async () => {
    const sb = makeSupabase([
      baseRow({ id: "root", position: 0 }),
      baseRow({ id: "child-a", parent_block_id: "root", position: 0 }),
      baseRow({ id: "child-b", parent_block_id: "root", position: 1 }),
      baseRow({
        id: "grand",
        parent_block_id: "child-b",
        position: 0,
      }),
    ]);
    const out = await loadPageContentFromBlocks(sb as never, "p1");
    expect(out).toHaveLength(1);
    expect(out[0].id).toBe("root");
    expect(out[0].children.map((c) => c.id)).toEqual(["child-a", "child-b"]);
    expect(out[0].children[1].children[0].id).toBe("grand");
  });

  it("uses original_blocknote_type from props as the source of truth for type", async () => {
    const sb = makeSupabase([
      baseRow({
        type: "heading_2", // workspace_blocks enum
        properties: { original_blocknote_type: "heading", level: 2 },
      }),
    ]);
    const out = await loadPageContentFromBlocks(sb as never, "p1");
    expect(out[0].type).toBe("heading");
    // Internal breadcrumb stripped before handing back to the editor.
    expect((out[0].props as Record<string, unknown>).original_blocknote_type).toBeUndefined();
    // Other props passed through.
    expect((out[0].props as Record<string, unknown>).level).toBe(2);
  });

  it("falls back to REVERSE_BLOCK_TYPE_MAP when original_blocknote_type is missing", async () => {
    const sb = makeSupabase([
      baseRow({ type: "bulleted_list_item", properties: {} }),
    ]);
    const out = await loadPageContentFromBlocks(sb as never, "p1");
    expect(out[0].type).toBe("bulletListItem");
  });

  it("falls back to paragraph for unknown workspace_blocks types", async () => {
    const sb = makeSupabase([
      baseRow({ type: "alien_block", properties: {} }),
    ]);
    const out = await loadPageContentFromBlocks(sb as never, "p1");
    expect(out[0].type).toBe("paragraph");
  });

  it("surfaces synced_from_block_id back as a prop for the editor card", async () => {
    const sb = makeSupabase([
      baseRow({
        id: "ref-1",
        synced_from_block_id: "orig-1",
        properties: {},
      }),
    ]);
    const out = await loadPageContentFromBlocks(sb as never, "p1");
    expect(
      (out[0].props as Record<string, unknown>).syncedFromBlockId,
    ).toBe("orig-1");
    // Children deliberately empty — synced expansion is a separate
    // pass (resolveSyncedBlocks); the read path leaves the wrapper alone.
    expect(out[0].children).toEqual([]);
  });

  it("treats null/undefined content as []", async () => {
    const sb = makeSupabase([baseRow({ content: null })]);
    const out = await loadPageContentFromBlocks(sb as never, "p1");
    expect(out[0].content).toEqual([]);
  });

  // Pre-2026-05 sync runs sometimes stamped the workspace_blocks enum
  // value into properties.original_blocknote_type instead of the
  // BlockNote type. Reading those rows back used to hand the editor an
  // unknown type ("heading_2") and crash ProseMirror inside
  // replaceBlocks with "Cannot read properties of undefined (reading
  // 'isInGroup')". The normalizer collapses these to canonical types.
  it("normalizes legacy heading_2 stamped in original_blocknote_type → heading + level 2", async () => {
    const sb = makeSupabase([
      baseRow({
        type: "paragraph",
        properties: { original_blocknote_type: "heading_2" },
      }),
    ]);
    const out = await loadPageContentFromBlocks(sb as never, "p1");
    expect(out[0].type).toBe("heading");
    expect((out[0].props as Record<string, unknown>).level).toBe(2);
  });

  it("normalizes legacy heading_1 → heading + level 1", async () => {
    const sb = makeSupabase([
      baseRow({
        type: "paragraph",
        properties: { original_blocknote_type: "heading_1" },
      }),
    ]);
    const out = await loadPageContentFromBlocks(sb as never, "p1");
    expect(out[0].type).toBe("heading");
    expect((out[0].props as Record<string, unknown>).level).toBe(1);
  });

  it("normalizes bulleted_list_item / numbered_list_item / to_do / code", async () => {
    const sb = makeSupabase([
      baseRow({
        id: "a",
        properties: { original_blocknote_type: "bulleted_list_item" },
      }),
      baseRow({
        id: "b",
        properties: { original_blocknote_type: "numbered_list_item" },
      }),
      baseRow({ id: "c", properties: { original_blocknote_type: "to_do" } }),
      baseRow({ id: "d", properties: { original_blocknote_type: "code" } }),
    ]);
    const out = await loadPageContentFromBlocks(sb as never, "p1");
    expect(out.map((b) => b.type)).toEqual([
      "bulletListItem",
      "numberedListItem",
      "checkListItem",
      "codeBlock",
    ]);
  });
});
