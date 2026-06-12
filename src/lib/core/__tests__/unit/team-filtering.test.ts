/**
 * Team Filtering Helpers Unit Tests
 *
 * Tests for permission and team-based filtering logic.
 * These are security-critical functions that control data access.
 */

import { describe, it, expect, vi } from "vitest";
import {
  isOwner,
  canAccessTeam,
  canManageOrg,
  getAccessibleTeamIds,
  filterByTeamAccess,
  getTeamFilter,
  applyTeamFilter,
} from "../../helpers/team-filtering";
import {
  ownerCtx,
  memberCtx,
  memberMultiTeamCtx,
  memberNoTeamCtx,
  createCtx,
} from "../fixtures/contexts";

describe("Team Filtering Helpers", () => {
  describe("isOwner()", () => {
    it("should return true for org_owner role", () => {
      expect(isOwner(ownerCtx)).toBe(true);
    });

    it("should return false for member role", () => {
      expect(isOwner(memberCtx)).toBe(false);
    });

    it("should return false for director role", () => {
      const ctx = createCtx({ role: "director" });
      expect(isOwner(ctx)).toBe(false);
    });

    it("should return false for team_lead role", () => {
      const ctx = createCtx({ role: "team_lead" });
      expect(isOwner(ctx)).toBe(false);
    });

    it("should return false for empty role", () => {
      const ctx = createCtx({ role: "" });
      expect(isOwner(ctx)).toBe(false);
    });

    it("should be case-sensitive", () => {
      const ctx = createCtx({ role: "Org_Owner" });
      expect(isOwner(ctx)).toBe(false);
    });
  });

  describe("canAccessTeam()", () => {
    it("should return true for org_owner regardless of teamId", () => {
      expect(canAccessTeam(ownerCtx, "any-team-id")).toBe(true);
      expect(canAccessTeam(ownerCtx, "non-existent-team")).toBe(true);
      expect(canAccessTeam(ownerCtx, "")).toBe(true);
    });

    it("should return true for member in their team", () => {
      expect(canAccessTeam(memberCtx, "team-1")).toBe(true);
    });

    it("should return false for member not in team", () => {
      expect(canAccessTeam(memberCtx, "team-2")).toBe(false);
      expect(canAccessTeam(memberCtx, "team-99")).toBe(false);
    });

    it("should handle member with multiple teams", () => {
      expect(canAccessTeam(memberMultiTeamCtx, "team-1")).toBe(true);
      expect(canAccessTeam(memberMultiTeamCtx, "team-2")).toBe(true);
      expect(canAccessTeam(memberMultiTeamCtx, "team-3")).toBe(false);
    });

    it("should return false for member with no teams", () => {
      expect(canAccessTeam(memberNoTeamCtx, "team-1")).toBe(false);
      expect(canAccessTeam(memberNoTeamCtx, "any-team")).toBe(false);
    });

    it("should handle empty teamId", () => {
      expect(canAccessTeam(memberCtx, "")).toBe(false);
    });
  });

  describe("canManageOrg()", () => {
    it("should return true for org_owner", () => {
      expect(canManageOrg(ownerCtx)).toBe(true);
    });

    it("should return false for member", () => {
      expect(canManageOrg(memberCtx)).toBe(false);
    });

    it("should return false for member with multiple teams", () => {
      expect(canManageOrg(memberMultiTeamCtx)).toBe(false);
    });
  });

  describe("getAccessibleTeamIds()", () => {
    it("should return null for org_owner (meaning all teams)", () => {
      const result = getAccessibleTeamIds(ownerCtx);
      expect(result).toBeNull();
    });

    it("should return teamIds array for member", () => {
      const result = getAccessibleTeamIds(memberCtx);
      expect(result).toEqual(["team-1"]);
    });

    it("should return multiple teamIds for member in multiple teams", () => {
      const result = getAccessibleTeamIds(memberMultiTeamCtx);
      expect(result).toEqual(["team-1", "team-2"]);
    });

    it("should return empty array for member with no teams", () => {
      const result = getAccessibleTeamIds(memberNoTeamCtx);
      expect(result).toEqual([]);
    });
  });

  describe("filterByTeamAccess()", () => {
    interface TestItem {
      id: string;
      team_id: string | null;
    }

    const items: TestItem[] = [
      { id: "1", team_id: "team-1" },
      { id: "2", team_id: "team-2" },
      { id: "3", team_id: null },
      { id: "4", team_id: "team-3" },
      { id: "5", team_id: "team-1" },
    ];

    it("should return all items for org_owner", () => {
      const result = filterByTeamAccess(items, ownerCtx, (i) => i.team_id);
      expect(result).toHaveLength(5);
    });

    it("should filter to member teams plus null team items", () => {
      const result = filterByTeamAccess(items, memberCtx, (i) => i.team_id);
      expect(result).toHaveLength(3); // team-1 (2 items) + null (1 item)
      expect(result.map((i) => i.id)).toEqual(["1", "3", "5"]);
    });

    it("should include items from multiple teams for multi-team member", () => {
      const result = filterByTeamAccess(items, memberMultiTeamCtx, (i) => i.team_id);
      expect(result).toHaveLength(4); // team-1 (2) + team-2 (1) + null (1)
      expect(result.map((i) => i.id)).toEqual(["1", "2", "3", "5"]);
    });

    it("should only return null team items for member with no teams", () => {
      const result = filterByTeamAccess(items, memberNoTeamCtx, (i) => i.team_id);
      expect(result).toHaveLength(1);
      expect(result[0].id).toBe("3");
    });

    it("should handle empty items array", () => {
      const result = filterByTeamAccess([], memberCtx, (i: TestItem) => i.team_id);
      expect(result).toEqual([]);
    });

    it("should handle all null team_id items", () => {
      const nullItems = [
        { id: "a", team_id: null },
        { id: "b", team_id: null },
      ];
      const result = filterByTeamAccess(nullItems, memberCtx, (i) => i.team_id);
      expect(result).toHaveLength(2);
    });

    it("should handle undefined team_id", () => {
      const undefinedItems = [
        { id: "a", team_id: undefined },
        { id: "b", team_id: "team-1" },
      ];
      const result = filterByTeamAccess(undefinedItems, memberCtx, (i) => i.team_id);
      expect(result).toHaveLength(2); // undefined is treated like null (visible)
    });
  });

  describe("getTeamFilter()", () => {
    it("should return null for org_owner", () => {
      const result = getTeamFilter(ownerCtx);
      expect(result).toBeNull();
    });

    it("should return teamIds for member", () => {
      const result = getTeamFilter(memberCtx);
      expect(result).toEqual(["team-1"]);
    });

    it("should return multiple teamIds for multi-team member", () => {
      const result = getTeamFilter(memberMultiTeamCtx);
      expect(result).toEqual(["team-1", "team-2"]);
    });

    it("should return empty array for member with no teams", () => {
      const result = getTeamFilter(memberNoTeamCtx);
      expect(result).toEqual([]);
    });
  });

  describe("applyTeamFilter()", () => {
    it("should not modify query for org_owner", () => {
      const mockQuery = {
        in: vi.fn().mockReturnThis(),
      };

      const result = applyTeamFilter(mockQuery, ownerCtx);

      expect(result).toBe(mockQuery);
      expect(mockQuery.in).not.toHaveBeenCalled();
    });

    it("should apply filter for member with teams", () => {
      const mockQuery = {
        in: vi.fn().mockReturnThis(),
      };

      applyTeamFilter(mockQuery, memberCtx);

      expect(mockQuery.in).toHaveBeenCalledWith("team_id", ["team-1"]);
    });

    it("should use custom column name", () => {
      const mockQuery = {
        in: vi.fn().mockReturnThis(),
      };

      applyTeamFilter(mockQuery, memberCtx, "sprint_team_id");

      expect(mockQuery.in).toHaveBeenCalledWith("sprint_team_id", ["team-1"]);
    });

    it("should not apply filter for member with no teams", () => {
      const mockQuery = {
        in: vi.fn().mockReturnThis(),
      };

      const result = applyTeamFilter(mockQuery, memberNoTeamCtx);

      // Should return original query without calling in()
      expect(result).toBe(mockQuery);
      expect(mockQuery.in).not.toHaveBeenCalled();
    });

    it("should handle multiple teams", () => {
      const mockQuery = {
        in: vi.fn().mockReturnThis(),
      };

      applyTeamFilter(mockQuery, memberMultiTeamCtx);

      expect(mockQuery.in).toHaveBeenCalledWith("team_id", ["team-1", "team-2"]);
    });
  });

  describe("Security edge cases", () => {
    it("should not grant access to non-matching team variations", () => {
      const ctx = createCtx({ teamIds: ["team-1"] });

      // These should NOT match team-1
      expect(canAccessTeam(ctx, "team-10")).toBe(false);
      expect(canAccessTeam(ctx, "team-1-sub")).toBe(false);
      expect(canAccessTeam(ctx, "TEAM-1")).toBe(false);
      expect(canAccessTeam(ctx, " team-1")).toBe(false);
      expect(canAccessTeam(ctx, "team-1 ")).toBe(false);
    });

    it("should handle special characters in team IDs", () => {
      const ctx = createCtx({ teamIds: ["team-with-dashes", "team_with_underscores"] });

      expect(canAccessTeam(ctx, "team-with-dashes")).toBe(true);
      expect(canAccessTeam(ctx, "team_with_underscores")).toBe(true);
      expect(canAccessTeam(ctx, "team-with_mixed")).toBe(false);
    });

    it("should handle UUID team IDs", () => {
      const uuid = "550e8400-e29b-41d4-a716-446655440000";
      const ctx = createCtx({ teamIds: [uuid] });

      expect(canAccessTeam(ctx, uuid)).toBe(true);
      expect(canAccessTeam(ctx, uuid.toUpperCase())).toBe(false);
    });
  });
});
