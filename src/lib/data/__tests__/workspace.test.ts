import { describe, it, expect, vi, beforeEach } from "vitest";

// unstable_cache requires a Next.js incremental-cache context that doesn't
// exist in vitest. Stub it as a passthrough — the wrapper just calls the
// underlying action — and the test asserts delegation, not caching.
vi.mock("next/cache", () => ({
  unstable_cache: <T extends (...args: unknown[]) => unknown>(fn: T) => fn,
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
  updateTag: vi.fn(),
}));

// getTeamspaces was rewritten to talk to supabase directly (visibility
// filter moved into the data layer). The pass-through "delegates to the
// underlying action" assertion no longer holds — fall-open behaviour is
// what the test now asserts. Stub the admin client + current user so the
// wrapper can run without a real Supabase URL.
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: vi.fn(),
  createClient: vi.fn(),
}));
vi.mock("@/lib/data/common", () => ({
  getCurrentUser: vi.fn(),
  getCurrentUserForOrg: vi.fn(),
  getOrgIdBySlug: vi.fn(),
  getOrganizationBySlug: vi.fn(),
}));

vi.mock("@/lib/actions/workspace", () => ({
  getWorkspaceTree: vi.fn(),
  getTeamspaces: vi.fn(),
  getFavoritePages: vi.fn(),
  getWorkspacePage: vi.fn(),
  getWorkspaceNavTree: vi.fn(),
  getPageAncestors: vi.fn(),
  getDatabaseRows: vi.fn(),
  getDatabaseTemplates: vi.fn(),
}));

import { createAdminClient } from "@/lib/supabase/server";
import { getCurrentUser, getCurrentUserForOrg } from "@/lib/data/common";

import * as actions from "@/lib/actions/workspace";
import {
  getWorkspaceTree,
  getTeamspaces,
  getFavoritePages,
  getWorkspacePage,
  getWorkspaceNavTree,
  getPageAncestors,
  getDatabaseRows,
  getDatabaseTemplates,
  getOrgPeople,
} from "../workspace";

describe("lib/data/workspace cache wrappers", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("getWorkspaceTree delegates to the underlying action with the same args", async () => {
    const tree = [{ id: "p1", title: "Root" }];
    vi.mocked(actions.getWorkspaceTree).mockResolvedValue(tree as never);

    const result = await getWorkspaceTree("org-1");

    expect(actions.getWorkspaceTree).toHaveBeenCalledWith("org-1");
    expect(result).toBe(tree);
  });

  it("getTeamspaces fails open (returns the raw list) when no user is in scope", async () => {
    // The wrapper queries workspace_teamspaces directly, then applies the
    // visibility filter against the current user. Cookie-less callers (e.g.
    // a system context) get the unfiltered list back — same fail-open
    // behaviour the original action had.
    const teamspaces = [{ id: "t1", name: "Engineering", visibility: "team" }];
    const fakeQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockResolvedValue({ data: teamspaces, error: null }),
    };
    vi.mocked(createAdminClient).mockResolvedValue({
      from: vi.fn(() => fakeQuery),
    } as never);
    vi.mocked(getCurrentUser).mockResolvedValue(null);

    const result = await getTeamspaces("org-1");

    expect(result).toEqual(teamspaces);
  });

  it("getFavoritePages delegates with no arguments", async () => {
    const favs = [{ id: "p1" }];
    vi.mocked(actions.getFavoritePages).mockResolvedValue(favs as never);

    const result = await getFavoritePages();

    expect(actions.getFavoritePages).toHaveBeenCalledWith();
    expect(result).toBe(favs);
  });

  it("getWorkspacePage delegates with pageId + orgId", async () => {
    const page = { id: "p1", title: "Hello" };
    vi.mocked(actions.getWorkspacePage).mockResolvedValue(page as never);

    const result = await getWorkspacePage("p1", "org-1");

    expect(actions.getWorkspacePage).toHaveBeenCalledWith("p1", "org-1");
    expect(result).toBe(page);
  });

  it("getWorkspaceNavTree delegates with orgId", async () => {
    const nav = [{ id: "ts-1", pages: [] }];
    vi.mocked(actions.getWorkspaceNavTree).mockResolvedValue(nav as never);

    const result = await getWorkspaceNavTree("org-1");

    expect(actions.getWorkspaceNavTree).toHaveBeenCalledWith("org-1");
    expect(result).toBe(nav);
  });

  it("getPageAncestors delegates with pageId + orgId", async () => {
    const ancestors = [
      {
        id: "root",
        title: "Root",
        icon: null,
        parent_id: null,
        teamspace_id: "ts-1",
        depth: 1,
      },
      {
        id: "leaf",
        title: "Leaf",
        icon: null,
        parent_id: "root",
        teamspace_id: null,
        depth: 0,
      },
    ];
    vi.mocked(actions.getPageAncestors).mockResolvedValue(ancestors as never);

    const result = await getPageAncestors("leaf", "org-1");

    expect(actions.getPageAncestors).toHaveBeenCalledWith("leaf", "org-1");
    expect(result).toBe(ancestors);
  });

  it("propagates errors from the underlying action", async () => {
    vi.mocked(actions.getWorkspacePage).mockRejectedValueOnce(
      new Error("boom"),
    );

    await expect(getWorkspacePage("page-error", "org-error")).rejects.toThrow(
      "boom",
    );
  });

  it("getTeamspaces returns [] when the raw teamspaces query errors", async () => {
    const fakeQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockResolvedValue({ data: null, error: { message: "db down" } }),
    };
    vi.mocked(createAdminClient).mockResolvedValue({
      from: vi.fn(() => fakeQuery),
    } as never);
    vi.mocked(getCurrentUser).mockResolvedValue(null);

    expect(await getTeamspaces("org-1")).toEqual([]);
  });

  // A self-thenable query builder: select/eq/order all return the same object,
  // which resolves to the table's rows when awaited — handles both the
  // teamspaces (.eq.order) and memberships (.eq) chains.
  function tableClient(byTable: Record<string, unknown[]>) {
    return {
      from: (table: string) => {
        const rows = byTable[table] ?? [];
        const q: Record<string, unknown> = {};
        for (const m of ["select", "eq", "order"]) q[m] = () => q;
        (q as { then: unknown }).then = (res: (v: unknown) => void) =>
          res({ data: rows, error: null });
        return q;
      },
    } as never;
  }

  it("getTeamspaces applies the per-visibility filter for a non-owner", async () => {
    const teamspaces = [
      { id: "pub", visibility: "public" },
      { id: "priv-own", visibility: "private", created_by: "u1" },
      { id: "priv-other", visibility: "private", created_by: "u2" },
      { id: "team-in", visibility: "team", team_id: "tA" },
      { id: "team-out", visibility: "team", team_id: "tB" },
      { id: "team-null", visibility: "team", team_id: null },
      { id: "m-in", visibility: "members" },
      { id: "m-out", visibility: "members" },
      { id: "bogus", visibility: "weird" },
    ];
    vi.mocked(createAdminClient).mockResolvedValue(
      tableClient({
        workspace_teamspaces: teamspaces,
        workspace_teamspace_members: [{ teamspace_id: "m-in" }],
      }),
    );
    vi.mocked(getCurrentUser).mockResolvedValue({
      id: "u1",
      role: "member",
      team_ids: ["tA"],
    } as never);

    const result = await getTeamspaces("org-1");
    expect(result.map((t) => t.id)).toEqual([
      "pub",
      "priv-own",
      "team-in",
      "m-in",
    ]);
  });

  it("getTeamspaces returns everything for an org_owner", async () => {
    const teamspaces = [
      { id: "a", visibility: "private", created_by: "someone-else" },
      { id: "b", visibility: "members" },
    ];
    vi.mocked(createAdminClient).mockResolvedValue(
      tableClient({
        workspace_teamspaces: teamspaces,
        workspace_teamspace_members: [],
      }),
    );
    vi.mocked(getCurrentUser).mockResolvedValue({
      id: "owner",
      role: "org_owner",
      team_ids: [],
    } as never);

    const result = await getTeamspaces("org-1");
    expect(result.map((t) => t.id)).toEqual(["a", "b"]);
  });

  it("getTeamspaces fails open (returns all) when getCurrentUser throws", async () => {
    const teamspaces = [{ id: "x", visibility: "private", created_by: "z" }];
    vi.mocked(createAdminClient).mockResolvedValue(
      tableClient({ workspace_teamspaces: teamspaces }),
    );
    vi.mocked(getCurrentUser).mockRejectedValue(new Error("no cookies"));

    const result = await getTeamspaces("org-1");
    expect(result.map((t) => t.id)).toEqual(["x"]);
  });

  // Thenable that resolves every chained query to the same {data,error}.
  function resultClient(data: unknown, error: unknown = null) {
    const q: Record<string, unknown> = {};
    for (const m of ["select", "eq", "in", "order"]) q[m] = () => q;
    (q as { then: unknown }).then = (res: (v: unknown) => void) =>
      res({ data, error });
    return { from: () => q } as never;
  }

  it("getTeamspaces returns [] when the raw query yields null data", async () => {
    vi.mocked(createAdminClient).mockResolvedValue(resultClient(null));
    vi.mocked(getCurrentUser).mockResolvedValue(null);
    expect(await getTeamspaces("org-1")).toEqual([]);
  });

  it("getTeamspaces tolerates a memberships query error (treats as no memberships)", async () => {
    vi.mocked(createAdminClient).mockImplementation(
      async () =>
        ({
          from: (table: string) => {
            const q: Record<string, unknown> = {};
            for (const m of ["select", "eq", "order"]) q[m] = () => q;
            (q as { then: unknown }).then = (res: (v: unknown) => void) =>
              res(
                table === "workspace_teamspace_members"
                  ? { data: null, error: { message: "x" } }
                  : { data: [{ id: "m-x", visibility: "members" }], error: null },
              );
            return q;
          },
        }) as never,
    );
    vi.mocked(getCurrentUser).mockResolvedValue({
      id: "u1",
      role: "member",
      team_ids: [],
    } as never);
    // members-mode teamspace with a failed membership lookup → filtered out
    expect(await getTeamspaces("org-1")).toEqual([]);
  });

  it("getDatabaseTemplates returns [] when the query errors", async () => {
    vi.mocked(getCurrentUserForOrg).mockResolvedValue({ id: "u1" } as never);
    vi.mocked(createAdminClient).mockResolvedValue(
      resultClient(null, { message: "db down" }),
    );
    expect(await getDatabaseTemplates("db-1", "org-1")).toEqual([]);
  });

  it("getOrgPeople returns the people list, [] on null data", async () => {
    vi.mocked(createAdminClient).mockResolvedValue(
      resultClient([{ id: "pp1", name: "Sam" }]),
    );
    expect((await getOrgPeople("org-1")).map((p) => p.id)).toEqual(["pp1"]);

    vi.mocked(createAdminClient).mockResolvedValue(resultClient(null));
    expect(await getOrgPeople("org-1")).toEqual([]);
  });

  it("getDatabaseRows delegates to the underlying action", async () => {
    const data = { rows: [{ id: "r1" }], values: {} };
    vi.mocked(actions.getDatabaseRows).mockResolvedValue(data as never);

    const result = await getDatabaseRows("db-1");

    expect(actions.getDatabaseRows).toHaveBeenCalledWith("db-1");
    expect(result).toBe(data);
  });

  it("getDatabaseTemplates (with orgId) runs the cached raw query + counts child pages", async () => {
    vi.mocked(getCurrentUserForOrg).mockResolvedValue({ id: "u1" } as never);
    const rows = [
      { id: "t1", name: "Default", icon: null, is_default: true, child_pages: ["a", "b"] },
      { id: "t2", name: "Blank", icon: "x", is_default: false, child_pages: null },
    ];
    const fakeQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
    };
    // last .order() resolves the query
    fakeQuery.order
      .mockReturnValueOnce(fakeQuery)
      .mockResolvedValueOnce({ data: rows, error: null });
    vi.mocked(createAdminClient).mockResolvedValue({
      from: vi.fn(() => fakeQuery),
    } as never);

    const result = await getDatabaseTemplates("db-1", "org-1");

    expect(result).toEqual([
      { id: "t1", name: "Default", icon: null, is_default: true, child_pages_count: 2 },
      { id: "t2", name: "Blank", icon: "x", is_default: false, child_pages_count: 0 },
    ]);
  });
});
