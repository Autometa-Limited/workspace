import { describe, it, expect, vi, beforeEach } from "vitest";

// Each wrapper is `cache(action)`; the React `cache` primitive memoises
// per-render but otherwise just calls the action with the same args.
// We assert exactly that — args propagate, return value propagates.

vi.mock("@/lib/actions/user", () => ({
  getCurrentUser: vi.fn(),
  getCurrentUserForOrg: vi.fn(),
}));
vi.mock("@/lib/actions/organizations", () => ({
  getOrgIdBySlug: vi.fn(),
  getOrganizationBySlug: vi.fn(),
  getEffectiveOrgId: vi.fn(),
  getOrganizations: vi.fn(),
}));
vi.mock("@/lib/actions/teams", () => ({
  getUserVisibleTeams: vi.fn(),
}));

import * as user from "@/lib/actions/user";
import * as orgs from "@/lib/actions/organizations";
import * as teams from "@/lib/actions/teams";
import {
  getCurrentUser,
  getCurrentUserForOrg,
  getOrgIdBySlug,
  getOrganizationBySlug,
  getEffectiveOrgId,
  getUserVisibleTeams,
  getOrganizations,
} from "../common";

beforeEach(() => {
  vi.resetAllMocks();
});

describe("data/common pass-through cache wrappers", () => {
  it("getCurrentUser delegates with no arguments", async () => {
    const u = { id: "u1", email: "a@b.com" };
    vi.mocked(user.getCurrentUser).mockResolvedValue(u as never);
    const out = await getCurrentUser();
    expect(user.getCurrentUser).toHaveBeenCalledWith();
    expect(out).toBe(u);
  });

  it("getCurrentUserForOrg passes the orgId through", async () => {
    const u = { id: "u1", org_id: "o1" };
    vi.mocked(user.getCurrentUserForOrg).mockResolvedValue(u as never);
    const out = await getCurrentUserForOrg("o1");
    expect(user.getCurrentUserForOrg).toHaveBeenCalledWith("o1");
    expect(out).toBe(u);
  });

  it("getOrgIdBySlug passes the slug through", async () => {
    vi.mocked(orgs.getOrgIdBySlug).mockResolvedValue("org-uuid" as never);
    const out = await getOrgIdBySlug("ai-labs");
    expect(orgs.getOrgIdBySlug).toHaveBeenCalledWith("ai-labs");
    expect(out).toBe("org-uuid");
  });

  it("getOrganizationBySlug passes the slug through", async () => {
    const o = { id: "o1", slug: "ai-labs", name: "AI Labs" };
    vi.mocked(orgs.getOrganizationBySlug).mockResolvedValue(o as never);
    const out = await getOrganizationBySlug("ai-labs");
    expect(orgs.getOrganizationBySlug).toHaveBeenCalledWith("ai-labs");
    expect(out).toBe(o);
  });

  it("getEffectiveOrgId delegates with no arguments", async () => {
    vi.mocked(orgs.getEffectiveOrgId).mockResolvedValue("o9" as never);
    const out = await getEffectiveOrgId();
    expect(orgs.getEffectiveOrgId).toHaveBeenCalledWith();
    expect(out).toBe("o9");
  });

  it("getUserVisibleTeams delegates with no arguments", async () => {
    const t = [{ id: "t1", name: "Eng" }];
    vi.mocked(teams.getUserVisibleTeams).mockResolvedValue(t as never);
    const out = await getUserVisibleTeams();
    expect(teams.getUserVisibleTeams).toHaveBeenCalledWith();
    expect(out).toBe(t);
  });

  it("getOrganizations delegates with no arguments", async () => {
    const list = [{ id: "o1" }, { id: "o2" }];
    vi.mocked(orgs.getOrganizations).mockResolvedValue(list as never);
    const out = await getOrganizations();
    expect(orgs.getOrganizations).toHaveBeenCalledWith();
    expect(out).toBe(list);
  });

  it("propagates rejections from the underlying action", async () => {
    vi.mocked(user.getCurrentUser).mockRejectedValueOnce(new Error("boom"));
    await expect(getCurrentUser()).rejects.toThrow("boom");
  });
});
