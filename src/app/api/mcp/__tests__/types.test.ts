import { describe, it, expect } from "vitest";
import { mcpToCore, isOrgOwner, canManageTeam } from "@/app/api/mcp/types";
import type { UserContext } from "@/app/api/mcp/types";

const base: UserContext = {
  personId: "p1",
  orgId: "o1",
  role: "member",
  teamIds: ["t1", "t2"],
};

describe("mcpToCore", () => {
  it("maps the four identity fields", () => {
    expect(mcpToCore(base)).toEqual({
      orgId: "o1",
      personId: "p1",
      role: "member",
      teamIds: ["t1", "t2"],
    });
  });
});

describe("isOrgOwner", () => {
  it("true only for org_owner", () => {
    expect(isOrgOwner({ ...base, role: "org_owner" })).toBe(true);
    expect(isOrgOwner(base)).toBe(false);
  });
});

describe("canManageTeam", () => {
  it("owner manages any team", () => {
    expect(canManageTeam({ ...base, role: "org_owner" }, "tX")).toBe(true);
  });
  it("member manages only teams they belong to", () => {
    expect(canManageTeam(base, "t1")).toBe(true);
    expect(canManageTeam(base, "tX")).toBe(false);
  });
});
