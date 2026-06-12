/**
 * Teams Integration Tests
 *
 * Tests team operations against a real local Supabase database.
 * Run `supabase start` before running these tests.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import {
  createTestClient,
  seedTestData,
  cleanupTestData,
  cleanupDynamicData,
  isLocalSupabaseRunning,
  testOwnerCtx,
  testMemberCtx,
  TEST_TEAM_1_ID,
  TEST_OWNER_ID,
  TEST_MEMBER_ID,
  uniqueId,
} from "../integration-setup";
import {
  getTeamsCore,
  getUserVisibleTeamsCore,
  getTeamByIdCore,
  getTeamBySlugCore,
  createTeamCore,
  updateTeamCore,
  deleteTeamCore,
  reactivateTeamCore,
  addTeamMemberCore,
  removeTeamMemberCore,
  generateSlug,
} from "../../teams";
import type { SupabaseClient } from "@supabase/supabase-js";

const describeIntegration = isLocalSupabaseRunning() ? describe : describe.skip;

describeIntegration("Teams Integration", () => {
  let supabase: SupabaseClient;

  beforeAll(async () => {
    supabase = createTestClient();
    await seedTestData(supabase);
  });

  afterAll(async () => {
    await cleanupTestData(supabase);
  });

  afterEach(async () => {
    await cleanupDynamicData(supabase);
  });

  describe("Slug Generation", () => {
    it("should generate valid slugs", () => {
      expect(generateSlug("Engineering Team")).toBe("engineering-team");
      expect(generateSlug("Sales & Marketing")).toBe("sales-marketing");
      expect(generateSlug("Team  With   Spaces")).toBe("team-with-spaces");
      expect(generateSlug("Team123")).toBe("team123");
    });
  });

  describe("CRUD Operations", () => {
    it("should create and retrieve a team", async () => {
      const name = `Team ${uniqueId()}`;

      const createResult = await createTeamCore(
        {
          name,
          type: "revenue_center",
          description: "Test team description",
        },
        testOwnerCtx,
        supabase
      );

      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      expect(createResult.data.name).toBe(name);
      expect(createResult.data.is_active).toBe(true);

      // Retrieve by ID
      const getResult = await getTeamByIdCore(createResult.data.id, testOwnerCtx, supabase);
      expect(getResult.ok).toBe(true);
      if (!getResult.ok) return;

      expect(getResult.data.id).toBe(createResult.data.id);
      expect(getResult.data.name).toBe(name);
    });

    it("should get team by slug", async () => {
      const name = "Unique Slug Team";
      const createResult = await createTeamCore({ name }, testOwnerCtx, supabase);
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      const getResult = await getTeamBySlugCore("unique-slug-team", testOwnerCtx, supabase);
      expect(getResult.ok).toBe(true);
      if (!getResult.ok) return;

      expect(getResult.data?.name).toBe(name);
    });

    it("should update team fields", async () => {
      const createResult = await createTeamCore(
        { name: "Update Test Team" },
        testOwnerCtx,
        supabase
      );
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      const updateResult = await updateTeamCore(
        createResult.data.id,
        { name: "Updated Team Name", description: "New description" },
        testOwnerCtx,
        supabase
      );

      expect(updateResult.ok).toBe(true);
      if (!updateResult.ok) return;

      expect(updateResult.data.name).toBe("Updated Team Name");
      expect(updateResult.data.description).toBe("New description");
    });

    it("should soft delete a team", async () => {
      const createResult = await createTeamCore(
        { name: "Delete Test Team" },
        testOwnerCtx,
        supabase
      );
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      const deleteResult = await deleteTeamCore(createResult.data.id, testOwnerCtx, supabase);
      expect(deleteResult.ok).toBe(true);

      // Team should still exist but be inactive
      const { data: team } = await supabase
        .from("teams")
        .select("is_active")
        .eq("id", createResult.data.id)
        .single();

      expect(team?.is_active).toBe(false);
    });

    it("should reactivate a soft-deleted team", async () => {
      const createResult = await createTeamCore(
        { name: "Reactivate Test Team" },
        testOwnerCtx,
        supabase
      );
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      // Delete
      await deleteTeamCore(createResult.data.id, testOwnerCtx, supabase);

      // Reactivate
      const reactivateResult = await reactivateTeamCore(
        createResult.data.id,
        testOwnerCtx,
        supabase
      );
      expect(reactivateResult.ok).toBe(true);
      if (!reactivateResult.ok) return;

      expect(reactivateResult.data.is_active).toBe(true);
    });
  });

  describe("Permission Checks", () => {
    it("should only allow owners to create teams", async () => {
      const result = await createTeamCore(
        { name: "Unauthorized Team" },
        testMemberCtx,
        supabase
      );

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toContain("organization owner");
      }
    });

    it("should only allow owners to update teams", async () => {
      const createResult = await createTeamCore(
        { name: "Owner Only Team" },
        testOwnerCtx,
        supabase
      );
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      const updateResult = await updateTeamCore(
        createResult.data.id,
        { name: "Unauthorized Update" },
        testMemberCtx,
        supabase
      );

      expect(updateResult.ok).toBe(false);
    });

    it("should only allow owners to delete teams", async () => {
      const createResult = await createTeamCore(
        { name: "Delete Protection Team" },
        testOwnerCtx,
        supabase
      );
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      const deleteResult = await deleteTeamCore(createResult.data.id, testMemberCtx, supabase);
      expect(deleteResult.ok).toBe(false);
    });
  });

  describe("Team Visibility", () => {
    it("should show all teams to owners", async () => {
      const result = await getTeamsCore(testOwnerCtx, supabase);
      expect(result.ok).toBe(true);
      if (!result.ok) return;

      expect(result.data.length).toBeGreaterThanOrEqual(2); // At least seed teams
    });

    it("should filter teams by membership for non-owners", async () => {
      // Owner sees all teams
      const ownerResult = await getUserVisibleTeamsCore(testOwnerCtx, supabase);
      expect(ownerResult.ok).toBe(true);
      if (!ownerResult.ok) return;

      // Member only sees teams they belong to
      const memberResult = await getUserVisibleTeamsCore(testMemberCtx, supabase);
      expect(memberResult.ok).toBe(true);
      if (!memberResult.ok) return;

      expect(memberResult.data.length).toBeLessThanOrEqual(ownerResult.data.length);
      expect(memberResult.data.every((t) => t.id === TEST_TEAM_1_ID)).toBe(true);
    });
  });

  describe("Team Membership", () => {
    it("should add a member to a team", async () => {
      const createResult = await createTeamCore(
        { name: "Membership Test Team" },
        testOwnerCtx,
        supabase
      );
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      const addResult = await addTeamMemberCore(
        createResult.data.id,
        TEST_OWNER_ID,
        { allocation_percent: 50, is_primary: true },
        testOwnerCtx,
        supabase
      );

      expect(addResult.ok).toBe(true);
      if (!addResult.ok) return;

      expect(addResult.data.allocation_percent).toBe(50);
      expect(addResult.data.is_primary).toBe(true);
    });

    it("should not allow duplicate team membership", async () => {
      // Member is already in TEST_TEAM_1_ID from seed data
      const result = await addTeamMemberCore(
        TEST_TEAM_1_ID,
        TEST_MEMBER_ID,
        {},
        testOwnerCtx,
        supabase
      );

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toContain("already a member");
      }
    });

    it("should remove a member from a team (soft delete)", async () => {
      const createResult = await createTeamCore(
        { name: "Remove Member Team" },
        testOwnerCtx,
        supabase
      );
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      // Add member
      await addTeamMemberCore(
        createResult.data.id,
        TEST_OWNER_ID,
        {},
        testOwnerCtx,
        supabase
      );

      // Remove member
      const removeResult = await removeTeamMemberCore(
        createResult.data.id,
        TEST_OWNER_ID,
        testOwnerCtx,
        supabase
      );

      expect(removeResult.ok).toBe(true);

      // Verify membership is soft deleted (left_team_at set)
      const { data: membership } = await supabase
        .from("person_teams")
        .select("left_team_at")
        .eq("team_id", createResult.data.id)
        .eq("person_id", TEST_OWNER_ID)
        .single();

      expect(membership?.left_team_at).not.toBeNull();
    });

    it("should include members when getting team by ID", async () => {
      // Get team that has members (TEST_TEAM_1_ID has TEST_MEMBER_ID)
      const result = await getTeamByIdCore(TEST_TEAM_1_ID, testOwnerCtx, supabase);
      expect(result.ok).toBe(true);
      if (!result.ok) return;

      expect(result.data.members).toBeDefined();
      expect(result.data.members.length).toBeGreaterThanOrEqual(1);
      expect(result.data.members.some((m) => m.id === TEST_MEMBER_ID)).toBe(true);
    });
  });

  describe("Duplicate Prevention", () => {
    it("should not allow teams with duplicate slugs", async () => {
      await createTeamCore({ name: "Duplicate Team" }, testOwnerCtx, supabase);

      const result = await createTeamCore({ name: "Duplicate Team" }, testOwnerCtx, supabase);

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toContain("already exists");
      }
    });
  });
});
