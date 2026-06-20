import { describe, it, expect } from "vitest";
import {
  isOrgOwner,
  canManageOrgResources,
  canManageTeam,
  isTeamMember,
  canManageAnyTeam,
  getManageableTeamIds,
} from "@/lib/permissions";

const owner = { id: "o", role: "org_owner", team_ids: [] };
const member = { id: "m", role: "member", team_ids: ["t1"] };
const loner = { id: "l", role: "member", team_ids: [] };

describe("permissions", () => {
  it("isOrgOwner / canManageOrgResources", () => {
    expect(isOrgOwner(owner)).toBe(true);
    expect(isOrgOwner(member)).toBe(false);
    expect(isOrgOwner(null)).toBe(false);
    expect(canManageOrgResources(owner)).toBe(true);
    expect(canManageOrgResources(member)).toBe(false);
  });

  it("canManageTeam: owner anything, member only own, null never", () => {
    expect(canManageTeam(owner, "tX")).toBe(true);
    expect(canManageTeam(member, "t1")).toBe(true);
    expect(canManageTeam(member, "tX")).toBe(false);
    expect(canManageTeam(null, "t1")).toBe(false);
  });

  it("isTeamMember", () => {
    expect(isTeamMember(member, "t1")).toBe(true);
    expect(isTeamMember(member, "t2")).toBe(false);
    expect(isTeamMember(null, "t1")).toBe(false);
  });

  it("canManageAnyTeam", () => {
    expect(canManageAnyTeam(owner)).toBe(true);
    expect(canManageAnyTeam(member)).toBe(true);
    expect(canManageAnyTeam(loner)).toBe(false);
    expect(canManageAnyTeam(null)).toBe(false);
  });

  it("getManageableTeamIds: null=all for owner, list for member, [] for none", () => {
    expect(getManageableTeamIds(owner)).toBeNull();
    expect(getManageableTeamIds(member)).toEqual(["t1"]);
    expect(getManageableTeamIds(null)).toEqual([]);
  });
});
