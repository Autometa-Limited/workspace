/**
 * Context Adapter Tests
 *
 * Tests for context conversion functions that adapt different
 * context types to CoreContext for use with core business logic.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  userToCore,
  mcpToCore,
  isOwner,
  canAccessTeam,
  getServerContext,
} from "../core/context";
import type { CoreContext } from "../core/types";
import type { CurrentUser } from "@/lib/actions/user";
import type { UserContext } from "@/app/api/mcp/types";

// Mock the user actions module. Both getCurrentUser and getCurrentUserForOrg
// are re-exported through @/lib/data/common, which context.ts pulls in, so we
// need to stub both or the module graph throws a "no export defined" error.
vi.mock("@/lib/actions/user", () => ({
  getCurrentUser: vi.fn(),
  getCurrentUserForOrg: vi.fn(),
}));

import { getCurrentUser } from "@/lib/actions/user";

describe("Context Adapters", () => {
  describe("userToCore", () => {
    it("should convert CurrentUser to CoreContext", () => {
      const user: CurrentUser = {
        id: "user-123",
        name: "Test User",
        email: "test@example.com",
        role: "member",
        org_id: "org-456",
        org_name: "Test Org",
        job_title: null,
        is_on_leave: false,
        team_ids: ["team-1", "team-2"],
        avatar_url: null,
      };

      const result = userToCore(user);

      expect(result.orgId).toBe("org-456");
      expect(result.personId).toBe("user-123");
      expect(result.role).toBe("member");
      expect(result.teamIds).toEqual(["team-1", "team-2"]);
    });

    it("should handle org_owner role", () => {
      const user: CurrentUser = {
        id: "owner-123",
        name: "Owner User",
        email: "owner@example.com",
        role: "org_owner",
        org_id: "org-456",
        org_name: "Test Org",
        job_title: null,
        is_on_leave: false,
        team_ids: [],
        avatar_url: null,
      };

      const result = userToCore(user);

      expect(result.role).toBe("org_owner");
      expect(result.teamIds).toEqual([]);
    });

    it("should handle empty team_ids", () => {
      const user: CurrentUser = {
        id: "user-123",
        name: "Test User",
        email: "test@example.com",
        role: "member",
        org_id: "org-456",
        org_name: "Test Org",
        job_title: null,
        is_on_leave: false,
        team_ids: [],
        avatar_url: null,
      };

      const result = userToCore(user);

      expect(result.teamIds).toEqual([]);
    });
  });

  describe("mcpToCore", () => {
    it("should convert MCP UserContext to CoreContext", () => {
      const mcpCtx: UserContext = {
        orgId: "org-789",
        personId: "person-123",
        role: "member",
        teamIds: ["team-a", "team-b"],
      };

      const result = mcpToCore(mcpCtx);

      expect(result.orgId).toBe("org-789");
      expect(result.personId).toBe("person-123");
      expect(result.role).toBe("member");
      expect(result.teamIds).toEqual(["team-a", "team-b"]);
    });

    it("should handle org_owner role", () => {
      const mcpCtx: UserContext = {
        orgId: "org-789",
        personId: "owner-123",
        role: "org_owner",
        teamIds: [],
      };

      const result = mcpToCore(mcpCtx);

      expect(result.role).toBe("org_owner");
    });
  });

  describe("isOwner", () => {
    it("should return true for org_owner role", () => {
      const ctx: CoreContext = {
        orgId: "org-123",
        personId: "owner-123",
        role: "org_owner",
        teamIds: [],
      };

      expect(isOwner(ctx)).toBe(true);
    });

    it("should return false for member role", () => {
      const ctx: CoreContext = {
        orgId: "org-123",
        personId: "member-123",
        role: "member",
        teamIds: ["team-1"],
      };

      expect(isOwner(ctx)).toBe(false);
    });
  });

  describe("canAccessTeam", () => {
    it("should return true for org_owner regardless of team membership", () => {
      const ctx: CoreContext = {
        orgId: "org-123",
        personId: "owner-123",
        role: "org_owner",
        teamIds: [], // No explicit team membership
      };

      expect(canAccessTeam(ctx, "any-team")).toBe(true);
      expect(canAccessTeam(ctx, "team-1")).toBe(true);
    });

    it("should return true for member in the team", () => {
      const ctx: CoreContext = {
        orgId: "org-123",
        personId: "member-123",
        role: "member",
        teamIds: ["team-1", "team-2"],
      };

      expect(canAccessTeam(ctx, "team-1")).toBe(true);
      expect(canAccessTeam(ctx, "team-2")).toBe(true);
    });

    it("should return false for member not in the team", () => {
      const ctx: CoreContext = {
        orgId: "org-123",
        personId: "member-123",
        role: "member",
        teamIds: ["team-1"],
      };

      expect(canAccessTeam(ctx, "team-2")).toBe(false);
      expect(canAccessTeam(ctx, "team-3")).toBe(false);
    });

    it("should return false for member with no teams", () => {
      const ctx: CoreContext = {
        orgId: "org-123",
        personId: "member-123",
        role: "member",
        teamIds: [],
      };

      expect(canAccessTeam(ctx, "team-1")).toBe(false);
    });
  });

  describe("getServerContext", () => {
    beforeEach(() => {
      vi.resetAllMocks();
    });

    afterEach(() => {
      vi.resetAllMocks();
    });

    it("should return null when user is not authenticated", async () => {
      vi.mocked(getCurrentUser).mockResolvedValue(null);

      const result = await getServerContext();

      expect(result).toBe(null);
    });

    it("should return CoreContext when user is authenticated", async () => {
      const mockUser: CurrentUser = {
        id: "user-123",
        name: "Test User",
        email: "test@example.com",
        role: "member",
        org_id: "org-456",
        org_name: "Test Org",
        job_title: null,
        is_on_leave: false,
        team_ids: ["team-1"],
        avatar_url: null,
      };

      vi.mocked(getCurrentUser).mockResolvedValue(mockUser);

      const result = await getServerContext();

      expect(result).not.toBe(null);
      expect(result!.orgId).toBe("org-456");
      expect(result!.personId).toBe("user-123");
      expect(result!.role).toBe("member");
      expect(result!.teamIds).toEqual(["team-1"]);
    });

    it("should call getCurrentUser", async () => {
      vi.mocked(getCurrentUser).mockResolvedValue(null);

      await getServerContext();

      expect(getCurrentUser).toHaveBeenCalledTimes(1);
    });
  });
});
