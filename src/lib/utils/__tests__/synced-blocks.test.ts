import { describe, it, expect, vi } from "vitest";
import { loadBlockSubtree, resolveSyncedBlocks } from "../synced-blocks";

// Tiny chainable supabase stub. Each call returns the stub itself except
// the terminal `.eq(...)` for non-id columns, which awaits to whatever
// `_data` was loaded with. Enough surface for the fallback walk in
// loadBlockSubtree without pulling supabase-js into the test.
function makeSupabase() {
  const state: { rpc: unknown; queues: Record<string, unknown[][]> } = {
    rpc: { data: null, error: null },
    queues: { all: [] },
  };

  const stub = {
    rpc: vi.fn(async () => state.rpc),
    from: vi.fn(() => stub),
    select: vi.fn(() => stub),
    in: vi.fn(() => stub),
    eq: vi.fn(async () => {
      const next = state.queues.all.shift();
      return { data: next ?? [], error: null };
    }),
    _setRpc(r: unknown) {
      state.rpc = r;
    },
    _queueResults(...batches: unknown[][]) {
      state.queues.all = batches;
    },
  };
  return stub;
}

describe("loadBlockSubtree", () => {
  it("uses the RPC happy path when it returns rows", async () => {
    const sb = makeSupabase();
    sb._setRpc({
      data: [
        // Root has two children, second child has a grandchild.
        {
          id: "child-a",
          type: "paragraph",
          properties: {},
          content: [],
          parent_block_id: "root",
          position: 0,
          synced_from_block_id: null,
        },
        {
          id: "child-b",
          type: "heading",
          properties: { level: 2 },
          content: [],
          parent_block_id: "root",
          position: 1,
          synced_from_block_id: null,
        },
        {
          id: "grand",
          type: "paragraph",
          properties: {},
          content: [],
          parent_block_id: "child-b",
          position: 0,
          synced_from_block_id: null,
        },
      ],
      error: null,
    });

    const tree = await loadBlockSubtree(sb as never, "root");

    expect(sb.rpc).toHaveBeenCalledWith("load_block_subtree", {
      p_root_block_id: "root",
    });
    expect(tree).toHaveLength(2);
    expect(tree[0].id).toBe("child-a");
    expect(tree[1].id).toBe("child-b");
    // Heading's stored level prop survives the row→tree mapping.
    expect((tree[1].props as { level?: number }).level).toBe(2);
    // Grandchild lands as a child of child-b, sorted by position.
    expect(tree[1].children).toHaveLength(1);
    expect(tree[1].children?.[0].id).toBe("grand");
  });

  it("sorts siblings by position, not insertion order", async () => {
    const sb = makeSupabase();
    sb._setRpc({
      data: [
        {
          id: "c",
          type: "paragraph",
          properties: {},
          content: [],
          parent_block_id: "root",
          position: 2,
          synced_from_block_id: null,
        },
        {
          id: "a",
          type: "paragraph",
          properties: {},
          content: [],
          parent_block_id: "root",
          position: 0,
          synced_from_block_id: null,
        },
        {
          id: "b",
          type: "paragraph",
          properties: {},
          content: [],
          parent_block_id: "root",
          position: 1,
          synced_from_block_id: null,
        },
      ],
      error: null,
    });
    const tree = await loadBlockSubtree(sb as never, "root");
    expect(tree.map((b) => b.id)).toEqual(["a", "b", "c"]);
  });

  it("returns empty array when the RPC returns no rows", async () => {
    const sb = makeSupabase();
    sb._setRpc({ data: [], error: null });
    expect(await loadBlockSubtree(sb as never, "root")).toEqual([]);
  });

  it("returns empty when data is null but no error", async () => {
    const sb = makeSupabase();
    sb._setRpc({ data: null, error: null });
    expect(await loadBlockSubtree(sb as never, "root")).toEqual([]);
  });

  it("falls back to per-level walk when RPC errors", async () => {
    const sb = makeSupabase();
    sb._setRpc({ data: null, error: { message: "rpc not deployed" } });
    // Fallback: first call seeds with root, then walks children level by
    // level. Two batches: one root-only row, then its children, then
    // empty (terminates).
    sb._queueResults(
      [
        {
          id: "root",
          type: "paragraph",
          properties: {},
          content: [],
          parent_block_id: null,
          position: 0,
          synced_from_block_id: null,
        },
      ],
      [
        {
          id: "child",
          type: "paragraph",
          properties: {},
          content: [],
          parent_block_id: "root",
          position: 0,
          synced_from_block_id: null,
        },
      ],
      [],
    );
    const tree = await loadBlockSubtree(sb as never, "root");
    // The fallback returns the root's children — same contract as the
    // RPC path. The root itself is the wrapper, not part of the result.
    expect(tree.map((b) => b.id)).toEqual(["child"]);
  });
});

describe("resolveSyncedBlocks", () => {
  it("is a no-op when the synced map is empty", async () => {
    const sb = makeSupabase();
    const input = [
      { id: "a", type: "paragraph", props: {}, content: [], children: [] },
    ];
    const out = await resolveSyncedBlocks(sb as never, input, new Map());
    // Same reference returned — the function shortcircuits without a copy.
    expect(out).toBe(input);
    expect(sb.rpc).not.toHaveBeenCalled();
  });

  it("replaces a synced reference's children with the original's subtree", async () => {
    const sb = makeSupabase();
    sb._setRpc({
      data: [
        {
          id: "orig-child",
          type: "paragraph",
          properties: {},
          content: [],
          parent_block_id: "orig-1",
          position: 0,
          synced_from_block_id: null,
        },
      ],
      error: null,
    });
    const blocks = [
      {
        id: "ref-1",
        type: "paragraph",
        props: {},
        content: [],
        // Pre-existing children get thrown away — references render the
        // original's tree, not their own stored content.
        children: [
          {
            id: "stale",
            type: "paragraph",
            props: {},
            content: [],
            children: [],
          },
        ],
      },
    ];
    const map = new Map([["ref-1", "orig-1"]]);
    const out = await resolveSyncedBlocks(sb as never, blocks, map);
    expect(out).toHaveLength(1);
    expect(out[0].id).toBe("ref-1");
    // The reference now carries syncedFromBlockId for the editor chip.
    expect((out[0].props as { syncedFromBlockId?: string }).syncedFromBlockId).toBe(
      "orig-1",
    );
    expect(out[0].children).toHaveLength(1);
    expect(out[0].children?.[0].id).toBe("orig-child");
  });

  it("recurses into non-reference children", async () => {
    const sb = makeSupabase();
    sb._setRpc({
      data: [
        {
          id: "deep-child",
          type: "paragraph",
          properties: {},
          content: [],
          parent_block_id: "orig-9",
          position: 0,
          synced_from_block_id: null,
        },
      ],
      error: null,
    });
    const blocks = [
      {
        id: "wrap",
        type: "paragraph",
        props: {},
        content: [],
        children: [
          {
            id: "ref-deep",
            type: "paragraph",
            props: {},
            content: [],
            children: [],
          },
        ],
      },
    ];
    const out = await resolveSyncedBlocks(
      sb as never,
      blocks,
      new Map([["ref-deep", "orig-9"]]),
    );
    // Outer wrapper unchanged in identity but its child got resolved.
    expect(out[0].id).toBe("wrap");
    expect(out[0].children?.[0].id).toBe("ref-deep");
    expect(out[0].children?.[0].children?.[0].id).toBe("deep-child");
  });

  it("leaves leaf non-reference blocks identical", async () => {
    const sb = makeSupabase();
    const blocks = [
      { id: "leaf", type: "paragraph", props: {}, content: [], children: [] },
    ];
    const out = await resolveSyncedBlocks(
      sb as never,
      blocks,
      new Map([["other", "orig"]]),
    );
    // Same shape but new array reference (Promise.all maps fresh).
    expect(out).toEqual(blocks);
    expect(sb.rpc).not.toHaveBeenCalled();
  });
});
