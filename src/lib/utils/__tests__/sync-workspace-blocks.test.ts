import { describe, it, expect, vi } from "vitest";
import { syncWorkspaceBlocks } from "../sync-workspace-blocks";

// Build a per-test supabase stub. The caller seeds:
//   pageRow:    what `from('workspace_pages').select(...).eq().single()` returns
//   insertIds:  ids handed back, in order, from each insert(...).select().single()
// Every other chain is just collected for assertions.
function makeSupabase({
  pageRow,
  insertIds = [],
  insertError = null,
}: {
  pageRow?: { org_id: string; page_type: string } | null;
  insertIds?: string[];
  insertError?: { message: string } | null;
}) {
  let nextInsert = 0;
  const log: {
    deletes: Array<{ table: string; eq: Array<[string, unknown]> }>;
    inserts: Array<Record<string, unknown>>;
  } = { deletes: [], inserts: [] };

  type Op = "select-page" | "delete" | "insert" | null;

  const make = () => {
    let op: Op = null;
    let table = "";
    const eqList: Array<[string, unknown]> = [];
    let pendingInsert: Record<string, unknown> | null = null;

    const builder: Record<string, unknown> = {};
    builder.from = (t: string) => {
      table = t;
      return builder;
    };
    builder.select = () => {
      if (op === null) op = "select-page";
      return builder;
    };
    builder.eq = (col: string, val: unknown) => {
      eqList.push([col, val]);
      return builder;
    };
    builder.delete = () => {
      op = "delete";
      return builder;
    };
    builder.insert = (row: Record<string, unknown>) => {
      op = "insert";
      pendingInsert = row;
      log.inserts.push(row);
      return builder;
    };
    builder.single = async () => {
      if (op === "select-page") {
        return { data: pageRow ?? null, error: null };
      }
      if (op === "insert") {
        if (insertError) return { data: null, error: insertError };
        const id = insertIds[nextInsert++] ?? `gen-${nextInsert}`;
        void pendingInsert; // included for clarity; row payload already logged
        return { data: { id }, error: null };
      }
      return { data: null, error: null };
    };
    // Awaiting a delete builder resolves with whatever; the helper logs and
    // moves on regardless.
    Object.defineProperty(builder, "then", {
      get() {
        if (op === "delete") {
          log.deletes.push({ table, eq: [...eqList] });
          return (fn: (v: unknown) => unknown) =>
            Promise.resolve({ data: null, error: null }).then(fn);
        }
        return undefined;
      },
      configurable: true,
    });
    return builder;
  };

  return {
    from: vi.fn(() => make()),
    _log: () => log,
  };
}

describe("syncWorkspaceBlocks", () => {
  it("returns 'Page not found' when the workspace_pages row is missing", async () => {
    const sb = makeSupabase({ pageRow: null });
    const out = await syncWorkspaceBlocks(sb as never, "missing", []);
    expect(out).toEqual({ ok: false, inserted: 0, error: "Page not found" });
  });

  it("clears the lane and skips inserts when content is empty", async () => {
    const sb = makeSupabase({
      pageRow: { org_id: "org-1", page_type: "page" },
    });
    const out = await syncWorkspaceBlocks(sb as never, "p1", []);
    expect(out).toEqual({ ok: true, inserted: 0 });
    // The delete still ran (full-replace contract) — scoped to page_id +
    // lane='main' so the 'after' lane stays untouched.
    const log = sb._log();
    expect(log.deletes).toHaveLength(1);
    expect(log.deletes[0].eq).toContainEqual(["page_id", "p1"]);
    expect(log.deletes[0].eq).toContainEqual(["lane", "main"]);
    expect(log.inserts).toHaveLength(0);
  });

  it("scopes the delete to row_id when the page is a database_row", async () => {
    const sb = makeSupabase({
      pageRow: { org_id: "org-1", page_type: "database_row" },
    });
    await syncWorkspaceBlocks(sb as never, "row-9", []);
    const log = sb._log();
    expect(log.deletes[0].eq).toContainEqual(["row_id", "row-9"]);
    expect(log.deletes[0].eq).not.toContainEqual(["page_id", "row-9"]);
  });

  it("threads the lane parameter into both the delete and the insert", async () => {
    const sb = makeSupabase({
      pageRow: { org_id: "org-1", page_type: "page" },
      insertIds: ["b1"],
    });
    await syncWorkspaceBlocks(
      sb as never,
      "p1",
      [{ type: "paragraph", content: [] }],
      "after",
    );
    const log = sb._log();
    expect(log.deletes[0].eq).toContainEqual(["lane", "after"]);
    expect(log.inserts[0].lane).toBe("after");
  });

  it("maps heading levels and stamps original_blocknote_type", async () => {
    const sb = makeSupabase({
      pageRow: { org_id: "org-1", page_type: "page" },
      insertIds: ["b1", "b2", "b3"],
    });
    await syncWorkspaceBlocks(sb as never, "p1", [
      { type: "heading", props: { level: 1 } },
      { type: "heading", props: { level: 2 } },
      { type: "heading" }, // no level → fallback to heading_1
    ]);
    const inserts = sb._log().inserts;
    expect(inserts[0].type).toBe("heading_1");
    expect(inserts[1].type).toBe("heading_2");
    expect(inserts[2].type).toBe("heading_1");
    // The original BlockNote type lives in props for the read path.
    expect(
      (inserts[0].properties as Record<string, unknown>).original_blocknote_type,
    ).toBe("heading");
  });

  it("maps known BlockNote types via BLOCK_TYPE_MAP and falls back to paragraph", async () => {
    const sb = makeSupabase({
      pageRow: { org_id: "org-1", page_type: "page" },
      insertIds: ["b1", "b2", "b3"],
    });
    await syncWorkspaceBlocks(sb as never, "p1", [
      { type: "bulletListItem" },
      { type: "checkListItem" },
      { type: "alienBlock" },
    ]);
    const inserts = sb._log().inserts;
    expect(inserts[0].type).toBe("bulleted_list_item");
    expect(inserts[1].type).toBe("to_do");
    expect(inserts[2].type).toBe("paragraph");
  });

  it("extracts syncedFromBlockId from props into its own column", async () => {
    const sb = makeSupabase({
      pageRow: { org_id: "org-1", page_type: "page" },
      insertIds: ["b1"],
    });
    await syncWorkspaceBlocks(sb as never, "p1", [
      {
        type: "paragraph",
        props: { syncedFromBlockId: "orig-1", level: 0 },
      },
    ]);
    const insert = sb._log().inserts[0];
    expect(insert.synced_from_block_id).toBe("orig-1");
    // Stripped from properties so the FK column stays the source of truth.
    expect(
      (insert.properties as Record<string, unknown>).syncedFromBlockId,
    ).toBeUndefined();
  });

  it("threads parent_block_id through nested children", async () => {
    const sb = makeSupabase({
      pageRow: { org_id: "org-1", page_type: "page" },
      insertIds: ["root", "kid", "grand"],
    });
    await syncWorkspaceBlocks(sb as never, "p1", [
      {
        type: "paragraph",
        children: [
          {
            type: "paragraph",
            children: [{ type: "paragraph" }],
          },
        ],
      },
    ]);
    const inserts = sb._log().inserts;
    expect(inserts[0].parent_block_id).toBeNull();
    expect(inserts[1].parent_block_id).toBe("root");
    expect(inserts[2].parent_block_id).toBe("kid");
  });

  it("collects insert errors but keeps going to maximise data preservation", async () => {
    const sb = makeSupabase({
      pageRow: { org_id: "org-1", page_type: "page" },
      insertError: { message: "exact column violation" },
    });
    const out = await syncWorkspaceBlocks(sb as never, "p1", [
      { type: "paragraph" },
      { type: "paragraph" },
    ]);
    expect(out.ok).toBe(false);
    expect(out.inserted).toBe(0);
    expect(out.error).toContain("exact column violation");
  });

  it("uses page_id (and null row_id) for non-row pages on insert", async () => {
    const sb = makeSupabase({
      pageRow: { org_id: "org-1", page_type: "page" },
      insertIds: ["b1"],
    });
    await syncWorkspaceBlocks(sb as never, "p1", [{ type: "paragraph" }]);
    const insert = sb._log().inserts[0];
    expect(insert.page_id).toBe("p1");
    expect(insert.row_id).toBeNull();
  });

  it("uses row_id (and null page_id) for database_row pages on insert", async () => {
    const sb = makeSupabase({
      pageRow: { org_id: "org-1", page_type: "database_row" },
      insertIds: ["b1"],
    });
    await syncWorkspaceBlocks(sb as never, "row-1", [{ type: "paragraph" }]);
    const insert = sb._log().inserts[0];
    expect(insert.row_id).toBe("row-1");
    expect(insert.page_id).toBeNull();
  });
});
