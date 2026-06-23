import { describe, it, expect, vi, beforeEach } from "vitest";

// Module stubs (migration flags + Liveblocks) — same as the sibling tests.
// We drive the WORKSPACE_READ_SEARCH flag per test via the mock below.
const flagState = { search: true };
vi.mock("@/lib/migration-flags", () => ({
  isFlagEnabled: vi.fn(async (flag: string) =>
    flag === "WORKSPACE_READ_SEARCH" ? flagState.search : false,
  ),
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

import { searchWorkspace } from "../workspace";
import type { UserContext } from "../types";

// Fake Supabase: per-table responses + an rpc fn. The ACL filter
// (filterPagesByTeamspaceAccess) fires three reads — workspace_pages,
// workspace_teamspaces, workspace_teamspace_members — so we answer those.
type Resp = { data: unknown; error?: unknown };

function makeSupabase(
  byTable: Record<string, Resp>,
  rpc: () => Promise<Resp>,
) {
  function builder(table: string) {
    const resp = byTable[table] ?? { data: [] };
    const chain: Record<string, unknown> = {};
    for (const m of ["select", "eq", "is", "neq", "ilike", "order", "limit"]) {
      chain[m] = () => chain;
    }
    chain.then = (resolve: (v: Resp) => unknown) => resolve(resp);
    chain.maybeSingle = async () => resp;
    chain.single = async () => resp;
    return chain;
  }
  return { from: (t: string) => builder(t), rpc };
}

// A member of team-1, member of no teamspaces by row.
const member: UserContext = {
  personId: "person-member",
  orgId: "org-1",
  role: "member",
  teamIds: ["team-1"],
};

const owner: UserContext = {
  personId: "person-owner",
  orgId: "org-1",
  role: "org_owner",
  teamIds: [],
};

// Two search hits: one in a PUBLIC teamspace (visible), one in a PRIVATE
// teamspace owned by someone else (must be filtered out for the member).
const RPC_RESULTS = [
  {
    result_type: "page",
    page_id: "page-public",
    page_title: "Roadmap",
    page_type: "page",
    page_icon: null,
    snippet: "",
  },
  {
    result_type: "page",
    page_id: "page-private",
    page_title: "Salaries",
    page_type: "page",
    page_icon: null,
    snippet: "",
  },
];

// Org-wide page map + teamspaces the ACL filter reads.
const ACL_TABLES: Record<string, Resp> = {
  workspace_pages: {
    data: [
      {
        id: "page-public",
        parent_id: null,
        teamspace_id: "ts-public",
        created_by: "person-owner",
      },
      {
        id: "page-private",
        parent_id: null,
        teamspace_id: "ts-private",
        created_by: "person-owner",
      },
    ],
  },
  workspace_teamspaces: {
    data: [
      { id: "ts-public", visibility: "public", team_id: null, created_by: "person-owner" },
      { id: "ts-private", visibility: "private", team_id: null, created_by: "person-owner" },
    ],
  },
  workspace_teamspace_members: { data: [] }, // member belongs to no teamspaces
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  flagState.search = true;
});

describe("searchWorkspace teamspace ACL", () => {
  it("hides results from a private teamspace the member cannot access", async () => {
    const supabase = makeSupabase(ACL_TABLES, async () => ({ data: RPC_RESULTS }));

    const res = await searchWorkspace({ query: "a" }, member, supabase as never);
    const ids = (res.data as Array<{ page_id: string }>).map((r) => r.page_id);

    expect(ids).toContain("page-public");
    expect(ids).not.toContain("page-private"); // the leak that used to pass through
  });

  it("returns everything to an org_owner (admin override, no filter queries)", async () => {
    const supabase = makeSupabase(ACL_TABLES, async () => ({ data: RPC_RESULTS }));

    const res = await searchWorkspace({ query: "a" }, owner, supabase as never);
    const ids = (res.data as Array<{ page_id: string }>).map((r) => r.page_id);

    expect(ids).toContain("page-public");
    expect(ids).toContain("page-private");
  });

  it("also filters the legacy (flag-off) search path by id", async () => {
    flagState.search = false;
    const legacyRows: Resp = {
      data: [
        { id: "page-public", title: "Roadmap", page_type: "page", parent_id: null, teamspace_id: "ts-public", icon: null },
        { id: "page-private", title: "Salaries", page_type: "page", parent_id: null, teamspace_id: "ts-private", icon: null },
      ],
    };
    // Legacy path reads workspace_pages for the ILIKE hits, then the ACL filter
    // reads workspace_pages AGAIN (org-wide). Our fake returns the same table
    // response both times — both are page rows with id, so it's consistent.
    const supabase = makeSupabase(
      { ...ACL_TABLES, workspace_pages: legacyRows },
      async () => ({ data: [] }),
    );

    const res = await searchWorkspace({ query: "a" }, member, supabase as never);
    const ids = (res.data as Array<{ id: string }>).map((r) => r.id);
    expect(ids).toContain("page-public");
    expect(ids).not.toContain("page-private");
  });
});
