/**
 * Permission Helper Tests
 *
 * Tests for the permission utility functions.
 */

import { describe, it, expect } from "vitest";
import {
  isOrgOwner,
  canManageOrgResources,
  canManageTeam,
  isTeamMember,
  canManageAnyTeam,
  getManageableTeamIds,
  type PermissionUser,
} from "../permissions";

describe("Permission Helpers", () => {
  // Test users
  const orgOwner: PermissionUser = {
    id: "owner-1",
    role: "org_owner",
    team_ids: [],
  };

  const memberWithTeams: PermissionUser = {
    id: "member-1",
    role: "member",
    team_ids: ["team-1", "team-2"],
  };

  const memberNoTeams: PermissionUser = {
    id: "member-2",
    role: "member",
    team_ids: [],
  };

  describe("isOrgOwner", () => {
    it("should return true for org_owner role", () => {
      expect(isOrgOwner(orgOwner)).toBe(true);
    });

    it("should return false for member role", () => {
      expect(isOrgOwner(memberWithTeams)).toBe(false);
    });

    it("should return false for null user", () => {
      expect(isOrgOwner(null)).toBe(false);
    });

    it("should return false for undefined user", () => {
      expect(isOrgOwner(undefined as unknown as PermissionUser)).toBe(false);
    });
  });

  describe("canManageOrgResources", () => {
    it("should return true for org_owner", () => {
      expect(canManageOrgResources(orgOwner)).toBe(true);
    });

    it("should return false for members", () => {
      expect(canManageOrgResources(memberWithTeams)).toBe(false);
    });

    it("should return false for null user", () => {
      expect(canManageOrgResources(null)).toBe(false);
    });
  });

  describe("canManageTeam", () => {
    it("should return true for org_owner regardless of team membership", () => {
      expect(canManageTeam(orgOwner, "any-team")).toBe(true);
      expect(canManageTeam(orgOwner, "team-1")).toBe(true);
    });

    it("should return true for member in the team", () => {
      expect(canManageTeam(memberWithTeams, "team-1")).toBe(true);
      expect(canManageTeam(memberWithTeams, "team-2")).toBe(true);
    });

    it("should return false for member not in the team", () => {
      expect(canManageTeam(memberWithTeams, "team-3")).toBe(false);
    });

    it("should return false for member with no teams", () => {
      expect(canManageTeam(memberNoTeams, "team-1")).toBe(false);
    });

    it("should return false for null user", () => {
      expect(canManageTeam(null, "team-1")).toBe(false);
    });
  });

  describe("isTeamMember", () => {
    it("should return true if user is in the team", () => {
      expect(isTeamMember(memberWithTeams, "team-1")).toBe(true);
      expect(isTeamMember(memberWithTeams, "team-2")).toBe(true);
    });

    it("should return false if user is not in the team", () => {
      expect(isTeamMember(memberWithTeams, "team-3")).toBe(false);
    });

    it("should return false for org_owner not explicitly in team", () => {
      // org_owner with empty team_ids should return false for membership check
      expect(isTeamMember(orgOwner, "team-1")).toBe(false);
    });

    it("should return false for null user", () => {
      expect(isTeamMember(null, "team-1")).toBe(false);
    });
  });

  describe("canManageAnyTeam", () => {
    it("should return true for org_owner even with no team memberships", () => {
      expect(canManageAnyTeam(orgOwner)).toBe(true);
    });

    it("should return true for member with teams", () => {
      expect(canManageAnyTeam(memberWithTeams)).toBe(true);
    });

    it("should return false for member with no teams", () => {
      expect(canManageAnyTeam(memberNoTeams)).toBe(false);
    });

    it("should return false for null user", () => {
      expect(canManageAnyTeam(null)).toBe(false);
    });
  });

  describe("getManageableTeamIds", () => {
    it("should return null for org_owner (meaning all teams)", () => {
      expect(getManageableTeamIds(orgOwner)).toBe(null);
    });

    it("should return team_ids for member", () => {
      expect(getManageableTeamIds(memberWithTeams)).toEqual(["team-1", "team-2"]);
    });

    it("should return empty array for member with no teams", () => {
      expect(getManageableTeamIds(memberNoTeams)).toEqual([]);
    });

    it("should return empty array for null user", () => {
      expect(getManageableTeamIds(null)).toEqual([]);
    });
  });
});
