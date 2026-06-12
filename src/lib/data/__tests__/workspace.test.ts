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
}));

import { createAdminClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/data/common";

import * as actions from "@/lib/actions/workspace";
import {
  getWorkspaceTree,
  getTeamspaces,
  getFavoritePages,
  getWorkspacePage,
  getWorkspaceNavTree,
  getPageAncestors,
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
});
