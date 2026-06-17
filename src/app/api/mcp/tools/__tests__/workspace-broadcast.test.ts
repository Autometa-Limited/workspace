import { describe, it, expect, vi, beforeEach } from "vitest";

// The 4 MCP workspace mutation handlers under test fire a realtime broadcast
// after a successful write. Mock the broadcast module so we can assert it's
// called (with which page id) without a real Supabase Realtime channel.
vi.mock("@/lib/realtime/broadcast", () => ({
  broadcastPageUpdate: vi.fn().mockResolvedValue(undefined),
  pageUpdatesTopic: (id: string) => "page-updates:" + id,
}));

// Same module stubs the sibling workspace tests use: migration flags have no
// Supabase URL in vitest, and Liveblocks room flushing has no server. The
// handlers under test don't all hit these, but importing ../workspace pulls
// the whole module in, so keep the stubs to be safe.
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

import {
  updateWorkspacePage,
  createDatabaseRow,
  updateRowValue,
  deleteDatabaseRow,
} from "../workspace";
import { broadcastPageUpdate } from "@/lib/realtime/broadcast";
import type { UserContext } from "../types";

const mockBroadcast = vi.mocked(broadcastPageUpdate);

// ---------------------------------------------------------------------------
// Sequenced fake Supabase (copied from workspace-move-rows.test.ts).
//
// Each table gets a QUEUE of responses consumed in call order by whichever
// terminal the chain hits (single / maybeSingle / await). insert/update/delete
// payloads are recorded into `captured`; rpc is a vi.fn the caller programmes.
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
// 1. updateWorkspacePage → broadcastPageUpdate(args.id)
// ===========================================================================
describe("updateWorkspacePage realtime broadcast", () => {
  it("broadcasts the page id after a successful title update", async () => {
    // Title-only update: no content → no Liveblocks flush. The single query is
    // workspace_pages.update(...).eq(id).eq(org_id).select().single().
    const supabase = makeSeqSupabase({
      workspace_pages: [{ data: { id: "page-1", title: "Renamed" } }],
    });

    const res = await updateWorkspacePage(
      { id: "page-1", title: "Renamed" },
      ctx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();

    expect(mockBroadcast).toHaveBeenCalledWith("page-1");
    expect(mockBroadcast).toHaveBeenCalledTimes(1);
  });
});

// ===========================================================================
// 2. createDatabaseRow → broadcastPageUpdate(args.database_id)
// ===========================================================================
describe("createDatabaseRow realtime broadcast", () => {
  it("broadcasts the parent database id after inserting a row", async () => {
    const supabase = makeSeqSupabase({
      workspace_pages: [
        // parent lookup (.single)
        { data: { teamspace_id: "ts-1", org_id: "org-1" } },
        // max-position probe (awaited array)
        { data: [{ position: 2 }] },
        // insert().select().single()
        { data: { id: "row-1", title: "New Row" } },
      ],
    });

    const res = await createDatabaseRow(
      { database_id: "db-page-1", title: "New Row" },
      ctx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();

    expect(mockBroadcast).toHaveBeenCalledWith("db-page-1");
    expect(mockBroadcast).toHaveBeenCalledTimes(1);
  });
});

// ===========================================================================
// 3. updateRowValue → broadcastRowAndParent → row id AND parent id
// ===========================================================================
describe("updateRowValue realtime broadcast", () => {
  it("broadcasts the row id and, via the parent lookup, the parent database id", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: null });
    const supabase = makeSeqSupabase(
      {
        database_rows: [
          // isRowInOrg lookup (org gate passes)
          { data: { org_id: "org-1" } },
          // last_edited_by stamp result
          { data: null, error: null },
        ],
        workspace_pages: [
          // broadcastRowAndParent: parent_id lookup for the row
          { data: { parent_id: "db-page-1" } },
        ],
      },
      { rpc },
    );

    const res = await updateRowValue(
      { row_id: "row-1", property_id: "prop-1", value: "hello" },
      ctx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();
    expect(res.data).toMatchObject({ updated: true });

    // Both the row itself and its parent database get a realtime push.
    expect(mockBroadcast).toHaveBeenCalledWith("row-1");
    expect(mockBroadcast).toHaveBeenCalledWith("db-page-1");
    expect(mockBroadcast).toHaveBeenCalledTimes(2);
  });
});

// ===========================================================================
// 4. deleteDatabaseRow → broadcastRowAndParent BEFORE the delete
// ===========================================================================
describe("deleteDatabaseRow realtime broadcast", () => {
  it("broadcasts the row + parent before the row is deleted", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: null });
    const supabase = makeSeqSupabase(
      {
        database_rows: [
          // isRowInOrg lookup (org gate passes)
          { data: { org_id: "org-1" } },
          // mirror delete result (database_rows.delete())
          { data: null, error: null },
        ],
        workspace_pages: [
          // broadcastRowAndParent: parent_id lookup for the row
          { data: { parent_id: "db-page-1" } },
          // final workspace_pages.delete() result
          { data: null, error: null },
        ],
      },
      { rpc },
    );
    // org_owner ctx → canMutatePageByAuthor short-circuits true (no query).

    const res = await deleteDatabaseRow(
      { row_id: "row-1" },
      ctx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();
    expect(res.data).toMatchObject({ deleted: true });

    // The broadcast fires (before the delete) for both the row and parent.
    expect(mockBroadcast).toHaveBeenCalledWith("row-1");
    expect(mockBroadcast).toHaveBeenCalledWith("db-page-1");
    expect(mockBroadcast).toHaveBeenCalledTimes(2);
  });
});
