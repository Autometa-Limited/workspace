import { describe, it, expect, vi, beforeEach } from "vitest";

const getCurrentUser = vi.fn();
vi.mock("@/lib/data/common", () => ({ getCurrentUser: () => getCurrentUser() }));

import { getServerContext, isOwner } from "@/lib/workspace/server-context";

beforeEach(() => getCurrentUser.mockReset());

describe("getServerContext", () => {
  it("returns null when not authenticated", async () => {
    getCurrentUser.mockResolvedValue(null);
    expect(await getServerContext()).toBeNull();
  });
  it("maps the current user into a CoreContext", async () => {
    getCurrentUser.mockResolvedValue({
      id: "p1",
      org_id: "o1",
      role: "member",
      team_ids: ["t1", "t2"],
    });
    expect(await getServerContext()).toEqual({
      orgId: "o1",
      personId: "p1",
      role: "member",
      teamIds: ["t1", "t2"],
    });
  });
});

describe("isOwner", () => {
  it("true only for org_owner", () => {
    expect(isOwner({ orgId: "o", personId: "p", role: "org_owner", teamIds: [] })).toBe(true);
    expect(isOwner({ orgId: "o", personId: "p", role: "member", teamIds: [] })).toBe(false);
  });
});
