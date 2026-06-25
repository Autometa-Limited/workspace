import { describe, it, expect, vi, beforeEach } from "vitest";

// Same module stubs the sibling workspace.test.ts uses: migration flags have
// no Supabase URL in vitest, and Liveblocks room flushing has no server.
// move/row handlers don't hit either, but importing ../workspace pulls the
// whole module in, so keep the stubs to be safe.
vi.mock("@/lib/migration-flags", () => ({
  isFlagEnabled: vi.fn().mockResolvedValue(false),
  trackMigrationCall: vi.fn(
    async (
      _flag: string,
      _used: boolean,
      _label: string,
      fn: () => Promise<unknown>,
    ) => fn(),
  ),
}));

vi.mock("@/lib/workspace/liveblocks-rooms", () => ({
  deleteLiveblocksRoomsForPage: vi
    .fn()
    .mockResolvedValue({ deleted: [], skipped_active: [] }),
}));

import { moveWorkspacePage, createDatabaseRow, updateRowValue } from "../workspace";
import type { UserContext } from "../types";

// ---------------------------------------------------------------------------
// Sequenced fake Supabase.
//
// The move/row handlers fire several queries against the SAME table with
// different expected responses (e.g. moveWorkspacePage reads workspace_pages
// for the parent, then again while walking up the ancestor chain, then issues
// an update). A single per-table response (the sibling test's makeSupabase)
// can't model that, so each table gets a QUEUE of responses consumed in call
// order by whichever terminal the chain hits (single / maybeSingle / await).
//
// Terminals:
//   .single() / .maybeSingle()  -> shift the next queued response
//   awaiting the builder (.then) -> shift the next queued response
// insert/update/delete payloads are recorded into `captured`.
// rpc is a vi.fn the caller programmes per test.
// ---------------------------------------------------------------------------
type Resp = { data: unknown; error?: unknown; count?: number };
type Captured = { table: string; op: string; payload: unknown };

function makeSeqSupabase(
  byTable: Record<string, Resp[]>,
  opts?: { captured?: Captured[]; rpc?: ReturnType<typeof vi.fn> },
) {
  const captured = opts?.captured;
  const queues: Record<string, Resp[]> = {};
  for (const [t, rs] of Object.entries(byTable)) queues[t] = [...rs];

  function nextResp(table: string): Resp {
    const q = queues[table];
    if (q && q.length) return q.shift() as Resp;
    return { data: null };
  }

  function builder(table: string) {
    const chain: Record<string, unknown> = {};
    for (const m of [
      "select",
      "eq",
      "is",
      "neq",
      "ilike",
      "order",
      "limit",
    ]) {
      chain[m] = () => chain;
    }
    chain.insert = (payload: unknown) => {
      captured?.push({ table, op: "insert", payload });
      return chain;
    };
    chain.upsert = (payload: unknown) => {
      captured?.push({ table, op: "upsert", payload });
      return chain;
    };
    chain.update = (payload: unknown) => {
      captured?.push({ table, op: "update", payload });
      return chain;
    };
    chain.delete = () => {
      captured?.push({ table, op: "delete", payload: null });
      return chain;
    };
    chain.single = async () => nextResp(table);
    chain.maybeSingle = async () => nextResp(table);
    chain.then = (resolve: (v: Resp) => unknown) => resolve(nextResp(table));
    return chain;
  }

  return {
    from: (t: string) => builder(t),
    rpc: opts?.rpc ?? vi.fn().mockResolvedValue({ data: null, error: null }),
  };
}

const ctx: UserContext = {
  personId: "person-1",
  orgId: "org-1",
  role: "org_owner",
  teamIds: ["team-1"],
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

// ===========================================================================
// FIX 1 — moveWorkspacePage
// ===========================================================================
describe("moveWorkspacePage", () => {
  it("inherits the new parent's teamspace_id and sets parent_id, scoped by org", async () => {
    const captured: Captured[] = [];
    const supabase = makeSeqSupabase(
      {
        workspace_pages: [
          // parent lookup
          { data: { teamspace_id: "ts-9", org_id: "org-1", parent_id: null } },
          // final update result
          { data: null, error: null },
        ],
      },
      { captured },
    );

    const res = await moveWorkspacePage(
      { id: "page-1", new_parent_id: "parent-2" },
      ctx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();

    const update = captured.find((c) => c.op === "update");
    expect(update?.table).toBe("workspace_pages");
    expect(update?.payload).toMatchObject({
      parent_id: "parent-2",
      teamspace_id: "ts-9",
    });
  });

  it("rejects a new parent in a different org and performs no update", async () => {
    const captured: Captured[] = [];
    const supabase = makeSeqSupabase(
      {
        workspace_pages: [
          { data: { teamspace_id: "ts-x", org_id: "org-2", parent_id: null } },
        ],
      },
      { captured },
    );

    const res = await moveWorkspacePage(
      { id: "page-1", new_parent_id: "parent-2" },
      ctx,
      supabase as never,
    );
    expect(res.error).toMatch(/not found in your org/i);
    expect(captured.find((c) => c.op === "update")).toBeUndefined();
  });

  it("rejects moving a page under itself with no lookup/update", async () => {
    const captured: Captured[] = [];
    const supabase = makeSeqSupabase({}, { captured });

    const res = await moveWorkspacePage(
      { id: "page-1", new_parent_id: "page-1" },
      ctx,
      supabase as never,
    );
    expect(res.error).toMatch(/under itself/i);
    expect(captured.length).toBe(0);
  });

  it("rejects a cycle when walking up the new parent reaches the moved page", async () => {
    const captured: Captured[] = [];
    // Parent's parent_id chain eventually points back at the moved page.
    // parent lookup -> parent_id: "mid"; walk-up of "mid" -> parent_id: "page-1".
    const supabase = makeSeqSupabase(
      {
        workspace_pages: [
          // parent lookup (new_parent_id = "parent-2")
          { data: { teamspace_id: "ts-9", org_id: "org-1", parent_id: "mid" } },
          // walk-up query for cursor "mid"
          { data: { parent_id: "page-1" } },
        ],
      },
      { captured },
    );

    const res = await moveWorkspacePage(
      { id: "page-1", new_parent_id: "parent-2" },
      ctx,
      supabase as never,
    );
    expect(res.error).toMatch(/descendant/i);
    expect(captured.find((c) => c.op === "update")).toBeUndefined();
  });

  it("moves to top level and sets the explicitly provided teamspace_id", async () => {
    const captured: Captured[] = [];
    const supabase = makeSeqSupabase(
      { workspace_pages: [{ data: null, error: null }] },
      { captured },
    );

    const res = await moveWorkspacePage(
      { id: "page-1", new_parent_id: null, teamspace_id: "ts-top" },
      ctx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();

    const update = captured.find((c) => c.op === "update");
    expect(update?.payload).toMatchObject({
      parent_id: null,
      teamspace_id: "ts-top",
    });
  });

  it("moves to top level and clears the teamspace when the provided value is empty", async () => {
    const captured: Captured[] = [];
    const supabase = makeSeqSupabase(
      { workspace_pages: [{ data: null, error: null }] },
      { captured },
    );

    const res = await moveWorkspacePage(
      { id: "page-1", new_parent_id: null, teamspace_id: "" },
      ctx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();

    const update = captured.find((c) => c.op === "update") as Captured;
    expect((update.payload as Record<string, unknown>).parent_id).toBeNull();
    expect((update.payload as Record<string, unknown>).teamspace_id).toBeNull();
  });
});

// ===========================================================================
// FIX 2 — createDatabaseRow
// ===========================================================================
describe("createDatabaseRow", () => {
  it("inserts created_by = ctx.personId", async () => {
    const captured: Captured[] = [];
    const supabase = makeSeqSupabase(
      {
        workspace_pages: [
          // parent lookup (.single)
          { data: { teamspace_id: "ts-1", org_id: "org-1" } },
          // max-position probe (awaited array)
          { data: [{ position: 4 }] },
          // insert().select().single()
          { data: { id: "row-1", title: "New Row" } },
        ],
      },
      { captured },
    );

    const res = await createDatabaseRow(
      { database_id: "db-page-1", title: "New Row" },
      ctx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();

    const insert = captured.find((c) => c.op === "insert");
    expect(insert?.table).toBe("workspace_pages");
    expect(insert?.payload).toMatchObject({
      created_by: "person-1",
      page_type: "database_row",
      parent_id: "db-page-1",
      position: 5,
    });
  });

  it("surfaces value_errors when an initial-value RPC fails", async () => {
    const captured: Captured[] = [];
    const rpc = vi
      .fn()
      .mockResolvedValue({ data: null, error: { message: "bad value" } });
    const supabase = makeSeqSupabase(
      {
        workspace_pages: [
          { data: { teamspace_id: null, org_id: "org-1" } },
          { data: [] },
          { data: { id: "row-1", title: "New Row" } },
        ],
      },
      { captured, rpc },
    );

    const res = await createDatabaseRow(
      {
        database_id: "db-page-1",
        title: "New Row",
        values: [{ property_id: "prop-1", value: "x" }],
      },
      ctx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();
    const data = res.data as { value_errors?: string[] };
    expect(Array.isArray(data.value_errors)).toBe(true);
    expect(data.value_errors?.[0]).toMatch(/prop-1: bad value/);
    expect(rpc).toHaveBeenCalledWith("patch_database_row_property", {
      p_row_id: "row-1",
      p_property_id: "prop-1",
      p_value: "x",
    });
  });

  it("with a fresh client_token: claims it, creates the row, binds row_id", async () => {
    const captured: Captured[] = [];
    const supabase = makeSeqSupabase(
      {
        workspace_pages: [
          { data: { teamspace_id: "ts-1", org_id: "org-1" } }, // parent lookup
          { data: [] }, // max-position probe
          { data: { id: "row-1", title: "New Row" } }, // insert result
        ],
        mcp_idempotency_keys: [
          { data: [{ database_id: "db-page-1" }] }, // upsert → claimed (non-empty)
          { data: null }, // bind row_id update result
        ],
      },
      { captured },
    );

    const res = await createDatabaseRow(
      { database_id: "db-page-1", title: "New Row", client_token: "tok-abc" },
      ctx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();
    expect((res.data as { id: string }).id).toBe("row-1");

    // Token claimed via upsert, then bound to the created row.
    const upsert = captured.find(
      (c) => c.op === "upsert" && c.table === "mcp_idempotency_keys",
    );
    expect(upsert?.payload).toMatchObject({
      database_id: "db-page-1",
      client_token: "tok-abc",
      org_id: "org-1",
    });
    const bind = captured.find(
      (c) => c.op === "update" && c.table === "mcp_idempotency_keys",
    );
    expect(bind?.payload).toMatchObject({ row_id: "row-1" });
    // The row was actually inserted.
    expect(
      captured.some((c) => c.op === "insert" && c.table === "workspace_pages"),
    ).toBe(true);
  });

  it("with a used client_token: replays the prior row and does NOT insert", async () => {
    const captured: Captured[] = [];
    const supabase = makeSeqSupabase(
      {
        workspace_pages: [
          { data: { teamspace_id: "ts-1", org_id: "org-1" } }, // parent lookup
        ],
        mcp_idempotency_keys: [
          { data: [] }, // upsert → conflict (empty)
          { data: { row_id: "row-prior" } }, // resolve prior row_id
        ],
        database_rows: [
          { data: { id: "row-prior", title: "Prior", properties: { p1: 1 } } },
        ],
      },
      { captured },
    );

    const res = await createDatabaseRow(
      { database_id: "db-page-1", title: "Dup Attempt", client_token: "tok-abc" },
      ctx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();
    expect((res.data as { id: string }).id).toBe("row-prior");
    expect((res.data as { idempotent_replay?: boolean }).idempotent_replay).toBe(
      true,
    );
    // No duplicate row created.
    expect(
      captured.some((c) => c.op === "insert" && c.table === "workspace_pages"),
    ).toBe(false);
  });
});

// ===========================================================================
// FIX 3 — updateRowValue
// ===========================================================================
describe("updateRowValue", () => {
  it("stamps last_edited_by = ctx.personId on database_rows, scoped by id + org", async () => {
    const captured: Captured[] = [];
    // isRowInOrg hits database_rows.select(org_id).eq(id).maybeSingle() first;
    // returning a matching org_id passes the gate. Then the post-RPC stamp
    // issues database_rows.update(...).eq(id).eq(org_id).
    const rpc = vi.fn().mockResolvedValue({ data: null, error: null });
    const supabase = makeSeqSupabase(
      {
        database_rows: [
          // isRowInOrg lookup
          { data: { org_id: "org-1" } },
          // update result
          { data: null, error: null },
        ],
      },
      { captured, rpc },
    );

    const res = await updateRowValue(
      { row_id: "row-1", property_id: "prop-1", value: "hello" },
      ctx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();
    expect(res.data).toMatchObject({ updated: true });

    expect(rpc).toHaveBeenCalledWith("patch_database_row_property", {
      p_row_id: "row-1",
      p_property_id: "prop-1",
      p_value: "hello",
    });

    const update = captured.find((c) => c.op === "update");
    expect(update?.table).toBe("database_rows");
    expect(update?.payload).toMatchObject({ last_edited_by: "person-1" });
  });
});
