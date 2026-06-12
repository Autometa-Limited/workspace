import { describe, it, expect, vi, beforeEach } from "vitest";

// unstable_cache fails outside a Next.js incremental-cache context — same
// stub the existing workspace.test.ts uses. Pass-through means we test
// the wrapper's delegation, not the cache itself.
vi.mock("next/cache", () => ({
  unstable_cache: <T extends (...args: unknown[]) => unknown>(fn: T) => fn,
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
  updateTag: vi.fn(),
}));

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
  // Existing wrappers covered in workspace.test.ts
  getWorkspaceTree: vi.fn(),
  getTeamspaces: vi.fn(),
  getFavoritePages: vi.fn(),
  getWorkspacePage: vi.fn(),
  getWorkspaceNavTree: vi.fn(),
  getPageAncestors: vi.fn(),
  // New wrappers covered here
  getDatabaseProperties: vi.fn(),
  getDatabaseViews: vi.fn(),
  getDatabaseTemplates: vi.fn(),
  getWorkspaceChildren: vi.fn(),
  getRowSubpages: vi.fn(),
  getPageBacklinks: vi.fn(),
}));

// getPageCommentCount lives in actions/comments, not actions/workspace.
vi.mock("@/lib/actions/comments", () => ({
  getPageCommentCount: vi.fn(),
}));

import * as actions from "@/lib/actions/workspace";
import * as comments from "@/lib/actions/comments";
import * as common from "@/lib/data/common";
import { createAdminClient } from "@/lib/supabase/server";
import {
  getOrgPeople,
  getDatabaseProperties,
  getDatabaseViews,
  getDatabaseTemplates,
  getWorkspaceChildren,
  getRowSubpages,
  getPageCommentCount,
  getPageBacklinks,
  getTeamspaces,
} from "../workspace";

beforeEach(() => {
  vi.resetAllMocks();
});

describe("getOrgPeople (org-level mention list)", () => {
  it("queries people in the org filtered to active rows", async () => {
    const fakeQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockResolvedValue({
        data: [{ id: "p1", name: "Alice", email: "a@x.com", role: "member" }],
        error: null,
      }),
    };
    vi.mocked(createAdminClient).mockResolvedValue({
      from: vi.fn(() => fakeQuery),
    } as never);

    const out = await getOrgPeople("org-1");

    expect(out).toEqual([
      { id: "p1", name: "Alice", email: "a@x.com", role: "member" },
    ]);
    expect(fakeQuery.eq).toHaveBeenCalledWith("org_id", "org-1");
    expect(fakeQuery.eq).toHaveBeenCalledWith("is_active", true);
  });

  it("returns [] when supabase errors", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const fakeQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockResolvedValue({
        data: null,
        error: { message: "boom" },
      }),
    };
    vi.mocked(createAdminClient).mockResolvedValue({
      from: vi.fn(() => fakeQuery),
    } as never);

    expect(await getOrgPeople("org-1")).toEqual([]);
    expect(err).toHaveBeenCalled();
    err.mockRestore();
  });
});

describe("schema wrappers (delegate to actions)", () => {
  it("getDatabaseProperties forwards databaseId", async () => {
    const props = [{ id: "prop-1", name: "Title" }];
    vi.mocked(actions.getDatabaseProperties).mockResolvedValue(props as never);
    const out = await getDatabaseProperties("db-1");
    expect(actions.getDatabaseProperties).toHaveBeenCalledWith("db-1");
    expect(out).toBe(props);
  });

  it("getDatabaseViews forwards databaseId", async () => {
    const views = [{ id: "v1", name: "Table" }];
    vi.mocked(actions.getDatabaseViews).mockResolvedValue(views as never);
    const out = await getDatabaseViews("db-1");
    expect(actions.getDatabaseViews).toHaveBeenCalledWith("db-1");
    expect(out).toBe(views);
  });
});

describe("getDatabaseTemplates", () => {
  it("returns [] when the user lacks a person record in the supplied org", async () => {
    vi.mocked(common.getCurrentUserForOrg).mockResolvedValue(null);
    const out = await getDatabaseTemplates("db-1", "org-other");
    expect(out).toEqual([]);
  });

  it("queries workspace_templates when authorised", async () => {
    vi.mocked(common.getCurrentUserForOrg).mockResolvedValue({
      id: "u1",
    } as never);
    // The query chains .select().eq().eq().order().order() and the LAST
    // `.order` resolves the promise. Build a thenable on the chain so
    // either await position works.
    const result = {
      data: [
        {
          id: "t1",
          name: "Daily",
          icon: "📝",
          is_default: true,
          child_pages: [{ id: "c1" }, { id: "c2" }],
        },
      ],
      error: null,
    };
    const chain: Record<string, unknown> = {};
    chain.select = vi.fn(() => chain);
    chain.eq = vi.fn(() => chain);
    chain.order = vi.fn(() => chain);
    Object.defineProperty(chain, "then", {
      get() {
        return (fn: (v: unknown) => unknown) =>
          Promise.resolve(result).then(fn);
      },
      configurable: true,
    });
    vi.mocked(createAdminClient).mockResolvedValue({
      from: vi.fn(() => chain),
    } as never);

    const out = await getDatabaseTemplates("db-1", "org-1");

    expect(out).toEqual([
      {
        id: "t1",
        name: "Daily",
        icon: "📝",
        is_default: true,
        child_pages_count: 2,
      },
    ]);
  });

  it("falls through to the legacy action when no orgId is provided", async () => {
    vi.mocked(actions.getDatabaseTemplates).mockResolvedValue([
      { id: "t-legacy", name: "X" },
    ] as never);
    const out = await getDatabaseTemplates("db-1");
    expect(actions.getDatabaseTemplates).toHaveBeenCalledWith("db-1");
    expect(out).toEqual([{ id: "t-legacy", name: "X" }]);
  });
});

describe("page-level wrappers (delegate to actions)", () => {
  it("getWorkspaceChildren forwards parentId", async () => {
    const kids = [{ id: "child-1", title: "X" }];
    vi.mocked(actions.getWorkspaceChildren).mockResolvedValue(kids as never);
    const out = await getWorkspaceChildren("parent-1");
    expect(actions.getWorkspaceChildren).toHaveBeenCalledWith("parent-1");
    expect(out).toBe(kids);
  });

  it("getRowSubpages forwards rowId", async () => {
    const subs = [{ id: "sub-1" }];
    vi.mocked(actions.getRowSubpages).mockResolvedValue(subs as never);
    const out = await getRowSubpages("row-9");
    expect(actions.getRowSubpages).toHaveBeenCalledWith("row-9");
    expect(out).toBe(subs);
  });

  it("getPageCommentCount forwards pageId and returns the number", async () => {
    vi.mocked(comments.getPageCommentCount).mockResolvedValue(7 as never);
    const out = await getPageCommentCount("p1");
    expect(comments.getPageCommentCount).toHaveBeenCalledWith("p1");
    expect(out).toBe(7);
  });
});

describe("getPageBacklinks", () => {
  it("returns [] when there is no authenticated user", async () => {
    vi.mocked(common.getCurrentUser).mockResolvedValue(null);
    expect(await getPageBacklinks("p1")).toEqual([]);
  });

  it("returns [] when block_references query errors", async () => {
    vi.mocked(common.getCurrentUser).mockResolvedValue({
      id: "u1",
      org_id: "o1",
    } as never);
    // The wrapper chains `.eq` three times then awaits the result. Make
    // the chain thenable so each await position resolves to an error.
    const refsResult = { data: null, error: { message: "boom" } };
    const chain: Record<string, unknown> = {};
    chain.select = vi.fn(() => chain);
    chain.eq = vi.fn(() => chain);
    Object.defineProperty(chain, "then", {
      get() {
        return (fn: (v: unknown) => unknown) =>
          Promise.resolve(refsResult).then(fn);
      },
      configurable: true,
    });
    vi.mocked(createAdminClient).mockResolvedValue({
      from: vi.fn(() => chain),
    } as never);
    expect(await getPageBacklinks("p1")).toEqual([]);
  });
});

describe("getTeamspaces visibility filter", () => {
  function setUp(rows: unknown[], user: unknown) {
    const fakeQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockResolvedValue({ data: rows, error: null }),
    };
    const fakeMembers = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockResolvedValue({ data: [], error: null }),
    };
    vi.mocked(createAdminClient).mockResolvedValue({
      from: vi.fn((tbl: string) =>
        tbl === "workspace_teamspaces" ? fakeQuery : fakeMembers,
      ),
    } as never);
    vi.mocked(common.getCurrentUser).mockResolvedValue(user as never);
    return { fakeMembers };
  }

  it("org_owner sees every teamspace regardless of visibility", async () => {
    setUp(
      [
        { id: "ts1", visibility: "private", created_by: "someone-else" },
        { id: "ts2", visibility: "team", team_id: "team-x" },
        { id: "ts3", visibility: "members" },
        { id: "ts4", visibility: "public" },
      ],
      { id: "owner", role: "org_owner", team_ids: [] },
    );
    const out = await getTeamspaces("org-1");
    expect(out).toHaveLength(4);
  });

  it("non-owner: public teamspaces always; team teamspaces only when team_id matches", async () => {
    setUp(
      [
        { id: "pub", visibility: "public" },
        { id: "team-yes", visibility: "team", team_id: "team-a" },
        { id: "team-no", visibility: "team", team_id: "team-b" },
      ],
      { id: "u1", role: "member", team_ids: ["team-a"] },
    );
    const out = await getTeamspaces("org-1");
    expect(out.map((t: { id: string }) => t.id)).toEqual(["pub", "team-yes"]);
  });

  it("private teamspaces are visible to creator only", async () => {
    setUp(
      [
        { id: "mine", visibility: "private", created_by: "u1" },
        { id: "theirs", visibility: "private", created_by: "other" },
      ],
      { id: "u1", role: "member", team_ids: [] },
    );
    const out = await getTeamspaces("org-1");
    expect(out.map((t: { id: string }) => t.id)).toEqual(["mine"]);
  });
});
