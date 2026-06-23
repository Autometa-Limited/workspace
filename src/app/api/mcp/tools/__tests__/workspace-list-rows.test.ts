import { describe, it, expect, vi, beforeEach } from "vitest";

// Same module stubs the sibling workspace tests use: migration flags have no
// Supabase URL in vitest, and Liveblocks room flushing has no server. The
// list handler hits neither, but importing ../workspace pulls the whole module
// in, so keep the stubs.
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

import { listDatabaseRows } from "../workspace";
import type { UserContext } from "../types";

// Sequenced fake Supabase (same shape as workspace-move-rows.test.ts). Each
// table gets a queue of responses consumed in call order by whichever terminal
// the chain hits. listDatabaseRows fires:
//   workspace_databases .select.eq.maybeSingle  -> mirror lookup
//   database_rows .select.eq.eq.order.range (awaited) -> the page
// `range` is recorded so we can assert the offset/limit+1 window.
type Resp = { data: unknown; error?: unknown };

function makeSupabase(
  byTable: Record<string, Resp[]>,
  rangeCalls: Array<{ from: number; to: number }>,
) {
  const queues: Record<string, Resp[]> = {};
  for (const [t, rs] of Object.entries(byTable)) queues[t] = [...rs];

  function nextResp(table: string): Resp {
    const q = queues[table];
    if (q && q.length) return q.shift() as Resp;
    return { data: null };
  }

  function builder(table: string) {
    const chain: Record<string, unknown> = {};
    for (const m of ["select", "eq", "is", "neq", "ilike", "order", "limit"]) {
      chain[m] = () => chain;
    }
    chain.range = (from: number, to: number) => {
      if (table === "database_rows") rangeCalls.push({ from, to });
      return chain;
    };
    chain.single = async () => nextResp(table);
    chain.maybeSingle = async () => nextResp(table);
    chain.then = (resolve: (v: Resp) => unknown) => resolve(nextResp(table));
    return chain;
  }

  return { from: (t: string) => builder(t) };
}

const ctx: UserContext = {
  personId: "person-1",
  orgId: "org-1",
  role: "org_owner", // ctxCanViewPage short-circuits, no extra queries
  teamIds: ["team-1"],
};

function makeRows(n: number) {
  return Array.from({ length: n }, (_, i) => ({
    id: `row-${i}`,
    title: `Row ${i}`,
    icon: null,
    position: i,
    properties: { p1: i },
    created_at: "2026-01-01",
    updated_at: "2026-01-01",
  }));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("listDatabaseRows pagination", () => {
  it("defaults to limit 100 / offset 0 and fetches one extra row to detect more", async () => {
    const rangeCalls: Array<{ from: number; to: number }> = [];
    const supabase = makeSupabase(
      {
        workspace_databases: [{ data: { id: "wsdb-1", org_id: "org-1" } }],
        // DB returns 101 rows (limit+1) → there IS a next page
        database_rows: [{ data: makeRows(101) }],
      },
      rangeCalls,
    );

    const res = await listDatabaseRows({ database_id: "db-1" }, ctx, supabase as never);

    expect(res.error).toBeUndefined();
    expect(res.limit).toBe(100);
    expect(res.offset).toBe(0);
    expect(res.has_more).toBe(true);
    // The extra detection row is sliced off — caller sees exactly `limit` rows.
    expect((res.data as unknown[]).length).toBe(100);
    // range is inclusive and asks for limit+1 (0..100).
    expect(rangeCalls).toEqual([{ from: 0, to: 100 }]);
  });

  it("reports has_more=false when fewer than limit+1 rows come back", async () => {
    const rangeCalls: Array<{ from: number; to: number }> = [];
    const supabase = makeSupabase(
      {
        workspace_databases: [{ data: { id: "wsdb-1", org_id: "org-1" } }],
        database_rows: [{ data: makeRows(40) }],
      },
      rangeCalls,
    );

    const res = await listDatabaseRows({ database_id: "db-1" }, ctx, supabase as never);
    expect(res.has_more).toBe(false);
    expect((res.data as unknown[]).length).toBe(40);
  });

  it("honours an explicit limit and offset", async () => {
    const rangeCalls: Array<{ from: number; to: number }> = [];
    const supabase = makeSupabase(
      {
        workspace_databases: [{ data: { id: "wsdb-1", org_id: "org-1" } }],
        database_rows: [{ data: makeRows(11) }],
      },
      rangeCalls,
    );

    const res = await listDatabaseRows(
      { database_id: "db-1", limit: 10, offset: 200 },
      ctx,
      supabase as never,
    );
    expect(res.limit).toBe(10);
    expect(res.offset).toBe(200);
    expect(res.has_more).toBe(true);
    expect((res.data as unknown[]).length).toBe(10);
    expect(rangeCalls).toEqual([{ from: 200, to: 210 }]);
  });

  it("clamps limit to the 500 max and floors a negative offset to 0", async () => {
    const rangeCalls: Array<{ from: number; to: number }> = [];
    const supabase = makeSupabase(
      {
        workspace_databases: [{ data: { id: "wsdb-1", org_id: "org-1" } }],
        database_rows: [{ data: makeRows(5) }],
      },
      rangeCalls,
    );

    const res = await listDatabaseRows(
      { database_id: "db-1", limit: 99999, offset: -5 },
      ctx,
      supabase as never,
    );
    expect(res.limit).toBe(500);
    expect(res.offset).toBe(0);
    expect(rangeCalls).toEqual([{ from: 0, to: 500 }]);
  });
});
