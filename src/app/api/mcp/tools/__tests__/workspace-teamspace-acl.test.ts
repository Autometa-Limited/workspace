import { describe, it, expect, vi, beforeEach } from "vitest";

// Same module stubs the sibling MCP workspace tests use, so importing
// ../workspace doesn't try to reach migration-flags / Liveblocks / realtime
// at import or call time. The read tools under test don't broadcast, but
// importing ../workspace pulls the whole module in, so keep the stubs.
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

vi.mock("@/lib/realtime/broadcast", () => ({
  broadcastPageUpdate: vi.fn().mockResolvedValue(undefined),
}));

// The teamspace ACL for single-page reads delegates to the canonical UI
// resolver getViewerAccessForPage. Mock it so each test controls the verdict.
vi.mock("@/lib/actions/workspace", () => ({
  getViewerAccessForPage: vi.fn(),
}));

import {
  listWorkspacePages,
  getWorkspacePage,
  listDatabaseRows,
} from "../workspace";
import { getViewerAccessForPage } from "@/lib/actions/workspace";
import type { UserContext } from "../types";

const mockedGetViewerAccess = vi.mocked(getViewerAccessForPage);

// ---------------------------------------------------------------------------
// Sequenced fake Supabase (copied from workspace-move-rows.test.ts).
//
// Each table gets a QUEUE of responses consumed in call order by whichever
// terminal the chain hits. listWorkspacePages fires the list query then three
// more queries (workspace_pages map, workspace_teamspaces, members) so the
// same table is read twice — a queue models that.
//
// Terminals:
//   .single() / .maybeSingle()  -> shift the next queued response
//   awaiting the builder (.then) -> shift the next queued response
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
      "range",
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

const memberCtx: UserContext = {
  personId: "alice",
  orgId: "o1",
  role: "member",
  teamIds: [],
};

const ownerCtx: UserContext = {
  personId: "owner",
  orgId: "o1",
  role: "org_owner",
  teamIds: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

// The list query selects a richer projection; the filter's page-map query
// returns only id/parent_id/teamspace_id/created_by. Both come from
// workspace_pages, in that order.
const LIST_PAGES = [
  { id: "P_pub", title: "Public", teamspace_id: "TS_pub", parent_id: null },
  { id: "P_x", title: "Members only", teamspace_id: "TS_x", parent_id: null },
  { id: "P_own", title: "My private", teamspace_id: null, parent_id: null },
];

const MAP_PAGES = [
  { id: "P_pub", parent_id: null, teamspace_id: "TS_pub", created_by: "bob" },
  { id: "P_x", parent_id: null, teamspace_id: "TS_x", created_by: "bob" },
  { id: "P_own", parent_id: null, teamspace_id: null, created_by: "alice" },
];

const TEAMSPACES = [
  { id: "TS_pub", visibility: "public", team_id: null, created_by: "bob" },
  { id: "TS_x", visibility: "members", team_id: null, created_by: "bob" },
];

const ids = (data: unknown) =>
  ((data as { id: string }[]) ?? []).map((p) => p.id);

// ===========================================================================
// 1-3 — listWorkspacePages teamspace filtering
// ===========================================================================
describe("listWorkspacePages — teamspace ACL", () => {
  it("filters out a members-teamspace page the member doesn't belong to", async () => {
    const supabase = makeSeqSupabase({
      // (1) the list query, then (2) the filter's page-map query.
      workspace_pages: [{ data: LIST_PAGES }, { data: MAP_PAGES }],
      workspace_teamspaces: [{ data: TEAMSPACES }],
      // alice is a member of no teamspace
      workspace_teamspace_members: [{ data: [] }],
    });

    const res = await listWorkspacePages({}, memberCtx, supabase as never);
    expect(res.error).toBeUndefined();
    const got = ids(res.data);
    expect(got).toContain("P_pub"); // public teamspace
    expect(got).toContain("P_own"); // no teamspace, created_by alice
    expect(got).not.toContain("P_x"); // members teamspace, not a member
    expect(got).toHaveLength(2);
  });

  it("includes the members-teamspace page when the member IS a member", async () => {
    const supabase = makeSeqSupabase({
      workspace_pages: [{ data: LIST_PAGES }, { data: MAP_PAGES }],
      workspace_teamspaces: [{ data: TEAMSPACES }],
      workspace_teamspace_members: [{ data: [{ teamspace_id: "TS_x" }] }],
    });

    const res = await listWorkspacePages({}, memberCtx, supabase as never);
    expect(res.error).toBeUndefined();
    const got = ids(res.data);
    expect(got).toContain("P_pub");
    expect(got).toContain("P_own");
    expect(got).toContain("P_x"); // now visible — alice is a member of TS_x
    expect(got).toHaveLength(3);
  });

  it("org_owner sees all pages unchanged and skips the teamspace/membership queries", async () => {
    // No teamspace/membership responses queued: the owner short-circuit must
    // not touch them. If it did, those queues default to {data:null} and the
    // page-map walk would wrongly drop pages.
    const supabase = makeSeqSupabase({
      workspace_pages: [{ data: LIST_PAGES }],
    });

    const res = await listWorkspacePages({}, ownerCtx, supabase as never);
    expect(res.error).toBeUndefined();
    const got = ids(res.data);
    expect(got).toEqual(["P_pub", "P_x", "P_own"]);
    expect(got).toHaveLength(3);
  });
});

// ===========================================================================
// 4-6 — getWorkspacePage teamspace ACL via getViewerAccessForPage
// ===========================================================================
describe("getWorkspacePage — teamspace ACL", () => {
  it("denies a member when getViewerAccessForPage resolves 'none'", async () => {
    mockedGetViewerAccess.mockResolvedValue("none");
    const supabase = makeSeqSupabase({
      // the page lookup (.single)
      workspace_pages: [{ data: { id: "P_x", title: "Members only" } }],
    });

    const res = await getWorkspacePage(
      { id: "P_x" },
      memberCtx,
      supabase as never,
    );
    expect(res.data).toBeUndefined();
    expect(res.error).toMatch(/not authorized/i);
    expect(mockedGetViewerAccess).toHaveBeenCalledTimes(1);
  });

  it("returns the page when getViewerAccessForPage resolves an access level", async () => {
    mockedGetViewerAccess.mockResolvedValue("edit");
    const supabase = makeSeqSupabase({
      workspace_pages: [
        // page lookup (.single)
        { data: { id: "P_x", title: "Members only" } },
        // children lookup (awaited)
        { data: [] },
      ],
    });

    const res = await getWorkspacePage(
      { id: "P_x" },
      memberCtx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();
    expect((res.data as { id: string }).id).toBe("P_x");
  });

  it("org_owner gets the page without calling getViewerAccessForPage", async () => {
    const supabase = makeSeqSupabase({
      workspace_pages: [
        { data: { id: "P_x", title: "Members only" } },
        { data: [] },
      ],
    });

    const res = await getWorkspacePage(
      { id: "P_x" },
      ownerCtx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();
    expect((res.data as { id: string }).id).toBe("P_x");
    expect(mockedGetViewerAccess).not.toHaveBeenCalled();
  });
});

// ===========================================================================
// 7 — listDatabaseRows teamspace ACL (after the org gate passes)
// ===========================================================================
describe("listDatabaseRows — teamspace ACL", () => {
  it("returns an empty list (no leak) when the member can't view the database", async () => {
    mockedGetViewerAccess.mockResolvedValue("none");
    const supabase = makeSeqSupabase({
      // wsdb lookup — org matches so it passes the org gate first
      workspace_databases: [{ data: { id: "wsdb-1", org_id: "o1" } }],
      // these rows must NOT leak
      database_rows: [
        {
          data: [
            { id: "r1", title: "secret", properties: {}, position: 0 },
          ],
        },
      ],
    });

    const res = await listDatabaseRows(
      { database_id: "db-page-1" },
      memberCtx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();
    expect(res.data).toEqual([]);
    expect(mockedGetViewerAccess).toHaveBeenCalledTimes(1);
  });

  it("returns the rows when the member can view the database", async () => {
    mockedGetViewerAccess.mockResolvedValue("edit");
    const supabase = makeSeqSupabase({
      workspace_databases: [{ data: { id: "wsdb-1", org_id: "o1" } }],
      database_rows: [
        {
          data: [
            {
              id: "r1",
              title: "row one",
              icon: null,
              position: 0,
              properties: { p1: "v1" },
              created_at: "t",
              updated_at: "t",
            },
          ],
        },
      ],
    });

    const res = await listDatabaseRows(
      { database_id: "db-page-1" },
      memberCtx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();
    const rows = res.data as { id: string; values: unknown }[];
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe("r1");
    expect(rows[0].values).toEqual({ p1: "v1" });
  });
});
