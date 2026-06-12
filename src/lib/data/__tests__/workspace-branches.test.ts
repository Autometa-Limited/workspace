import { describe, it, expect, vi, beforeEach } from "vitest";

// Branch-coverage push for src/lib/data/workspace.ts. The two extended
// tests already cover happy paths + error paths for the simpler
// wrappers. This file fills the visibility branches getTeamspaces takes
// that the previous tests didn't reach (members, unknown visibility,
// getCurrentUser throwing) plus the happy path of getPageBacklinks
// which requires more elaborate supabase plumbing.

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
  getWorkspaceTree: vi.fn(),
  getTeamspaces: vi.fn(),
  getFavoritePages: vi.fn(),
  getWorkspacePage: vi.fn(),
  getWorkspaceNavTree: vi.fn(),
  getPageAncestors: vi.fn(),
  getDatabaseProperties: vi.fn(),
  getDatabaseViews: vi.fn(),
  getDatabaseTemplates: vi.fn(),
  getWorkspaceChildren: vi.fn(),
  getRowSubpages: vi.fn(),
  getPageBacklinks: vi.fn(),
}));

vi.mock("@/lib/actions/comments", () => ({
  getPageCommentCount: vi.fn(),
}));

import * as common from "@/lib/data/common";
import { createAdminClient } from "@/lib/supabase/server";
import { getTeamspaces, getPageBacklinks } from "../workspace";

beforeEach(() => {
  vi.resetAllMocks();
});

// Each test sets up a teamspaces row (the cachedRawTeamspaces query)
// and an optional members row (cachedUserMemberships query). The
// admin client returns DIFFERENT query objects per table so the two
// queries don't share state.
function setUpTeamspacesQuery(
  teamspaceRows: unknown[],
  membersRows: Array<{ teamspace_id: string }> = [],
) {
  const tsQuery = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    order: vi.fn().mockResolvedValue({ data: teamspaceRows, error: null }),
  };
  const memberQuery = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockResolvedValue({ data: membersRows, error: null }),
  };
  vi.mocked(createAdminClient).mockResolvedValue({
    from: vi.fn((tbl: string) =>
      tbl === "workspace_teamspaces" ? tsQuery : memberQuery,
    ),
  } as never);
}

describe("getTeamspaces — additional visibility branches", () => {
  it("members visibility: shows the teamspace only when the user is in workspace_teamspace_members", async () => {
    setUpTeamspacesQuery(
      [
        { id: "ts-in", visibility: "members" },
        { id: "ts-out", visibility: "members" },
      ],
      [{ teamspace_id: "ts-in" }],
    );
    vi.mocked(common.getCurrentUser).mockResolvedValue({
      id: "u1",
      role: "member",
      team_ids: [],
    } as never);

    const out = await getTeamspaces("org-1");
    expect(out.map((t: { id: string }) => t.id)).toEqual(["ts-in"]);
  });

  it("filters out teamspaces with an unknown visibility value (defensive return false)", async () => {
    setUpTeamspacesQuery(
      [
        { id: "weird", visibility: "future-mode" },
        { id: "pub", visibility: "public" },
      ],
      [],
    );
    vi.mocked(common.getCurrentUser).mockResolvedValue({
      id: "u1",
      role: "member",
      team_ids: [],
    } as never);

    const out = await getTeamspaces("org-1");
    // Only the public one survives — the unknown enum value is dropped
    // rather than leaked through.
    expect(out.map((t: { id: string }) => t.id)).toEqual(["pub"]);
  });

  it("falls through to the unfiltered list when getCurrentUser throws", async () => {
    // Cookie-less context: getCurrentUser raising shouldn't 500 the
    // teamspaces fetch — the wrapper catches and serves the raw list.
    setUpTeamspacesQuery(
      [{ id: "all-1" }, { id: "all-2" }],
      [],
    );
    vi.mocked(common.getCurrentUser).mockRejectedValue(
      new Error("no session"),
    );

    const out = await getTeamspaces("org-1");
    expect(out).toHaveLength(2);
  });

  it("team visibility with a missing team_id is rejected even for matching team membership", async () => {
    setUpTeamspacesQuery(
      [
        { id: "ts-team", visibility: "team", team_id: null },
        { id: "ts-pub", visibility: "public" },
      ],
      [],
    );
    vi.mocked(common.getCurrentUser).mockResolvedValue({
      id: "u1",
      role: "member",
      team_ids: ["any"],
    } as never);

    const out = await getTeamspaces("org-1");
    // The team-mode row has a null team_id so it's dropped — only public
    // survives. Defensive against malformed seed data.
    expect(out.map((t: { id: string }) => t.id)).toEqual(["ts-pub"]);
  });

  it("uses an empty team_ids array when the user record has none", async () => {
    setUpTeamspacesQuery(
      [{ id: "ts-team", visibility: "team", team_id: "team-x" }],
      [],
    );
    vi.mocked(common.getCurrentUser).mockResolvedValue({
      id: "u1",
      role: "member",
      // team_ids missing — the wrapper coerces to empty Set without
      // crashing, and the team teamspace is filtered out.
    } as never);

    const out = await getTeamspaces("org-1");
    expect(out).toEqual([]);
  });
});

describe("getPageBacklinks — happy path coverage", () => {
  it("returns referencing pages, deduped, excluding the target page itself", async () => {
    vi.mocked(common.getCurrentUser).mockResolvedValue({
      id: "u1",
      org_id: "o1",
    } as never);

    // First chain: block_references query (3 .eq calls then await).
    const refsResult = {
      data: [
        // Self-reference — should be filtered (workspace_blocks.page_id === target)
        {
          source_block_id: "b-self",
          workspace_blocks: { page_id: "target-page" },
        },
        // Two refs from the same source page → dedup
        {
          source_block_id: "b-1",
          workspace_blocks: { page_id: "src-1" },
        },
        {
          source_block_id: "b-1b",
          workspace_blocks: { page_id: "src-1" },
        },
        {
          source_block_id: "b-2",
          workspace_blocks: { page_id: "src-2" },
        },
        // Null page_id (orphan block) → filtered
        {
          source_block_id: "b-3",
          workspace_blocks: { page_id: null },
        },
      ],
      error: null,
    };
    const refsChain: Record<string, unknown> = {};
    refsChain.select = vi.fn(() => refsChain);
    refsChain.eq = vi.fn(() => refsChain);
    Object.defineProperty(refsChain, "then", {
      get() {
        return (fn: (v: unknown) => unknown) =>
          Promise.resolve(refsResult).then(fn);
      },
      configurable: true,
    });

    // Second chain: workspace_pages lookup of the unique source ids.
    const pagesResult = {
      data: [
        { id: "src-1", title: "First" },
        { id: "src-2", title: "Second" },
      ],
      error: null,
    };
    const pagesChain: Record<string, unknown> = {};
    pagesChain.select = vi.fn(() => pagesChain);
    pagesChain.in = vi.fn(() => pagesChain);
    pagesChain.eq = vi.fn(() => pagesChain);
    Object.defineProperty(pagesChain, "then", {
      get() {
        return (fn: (v: unknown) => unknown) =>
          Promise.resolve(pagesResult).then(fn);
      },
      configurable: true,
    });

    const fromCalls: string[] = [];
    vi.mocked(createAdminClient).mockResolvedValue({
      from: vi.fn((tbl: string) => {
        fromCalls.push(tbl);
        if (tbl === "block_references") return refsChain;
        return pagesChain;
      }),
    } as never);

    const out = await getPageBacklinks("target-page");

    expect(fromCalls).toContain("block_references");
    expect(fromCalls).toContain("workspace_pages");
    expect((out as Array<{ id: string }>).map((p) => p.id)).toEqual([
      "src-1",
      "src-2",
    ]);
  });

  it("returns [] when there are no source ids (every ref is self / orphan)", async () => {
    vi.mocked(common.getCurrentUser).mockResolvedValue({
      id: "u1",
      org_id: "o1",
    } as never);

    const refsResult = {
      data: [
        { source_block_id: "b1", workspace_blocks: { page_id: "target-page" } },
        { source_block_id: "b2", workspace_blocks: { page_id: null } },
      ],
      error: null,
    };
    const refsChain: Record<string, unknown> = {};
    refsChain.select = vi.fn(() => refsChain);
    refsChain.eq = vi.fn(() => refsChain);
    Object.defineProperty(refsChain, "then", {
      get() {
        return (fn: (v: unknown) => unknown) =>
          Promise.resolve(refsResult).then(fn);
      },
      configurable: true,
    });
    const pagesFrom = vi.fn();
    vi.mocked(createAdminClient).mockResolvedValue({
      from: vi.fn((tbl: string) => {
        if (tbl === "block_references") return refsChain;
        // Should never be called — early return short-circuits.
        pagesFrom();
        return refsChain;
      }),
    } as never);

    const out = await getPageBacklinks("target-page");
    expect(out).toEqual([]);
    expect(pagesFrom).not.toHaveBeenCalled();
  });

  it("returns [] when the workspace_pages follow-up errors", async () => {
    vi.mocked(common.getCurrentUser).mockResolvedValue({
      id: "u1",
      org_id: "o1",
    } as never);

    const refsResult = {
      data: [
        { source_block_id: "b1", workspace_blocks: { page_id: "src-1" } },
      ],
      error: null,
    };
    const refsChain: Record<string, unknown> = {};
    refsChain.select = vi.fn(() => refsChain);
    refsChain.eq = vi.fn(() => refsChain);
    Object.defineProperty(refsChain, "then", {
      get() {
        return (fn: (v: unknown) => unknown) =>
          Promise.resolve(refsResult).then(fn);
      },
      configurable: true,
    });

    const pagesResult = { data: null, error: { message: "rls" } };
    const pagesChain: Record<string, unknown> = {};
    pagesChain.select = vi.fn(() => pagesChain);
    pagesChain.in = vi.fn(() => pagesChain);
    pagesChain.eq = vi.fn(() => pagesChain);
    Object.defineProperty(pagesChain, "then", {
      get() {
        return (fn: (v: unknown) => unknown) =>
          Promise.resolve(pagesResult).then(fn);
      },
      configurable: true,
    });

    vi.mocked(createAdminClient).mockResolvedValue({
      from: vi.fn((tbl: string) =>
        tbl === "block_references" ? refsChain : pagesChain,
      ),
    } as never);

    expect(await getPageBacklinks("target-page")).toEqual([]);
  });
});
