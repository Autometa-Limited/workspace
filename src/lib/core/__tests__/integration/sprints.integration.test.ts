/**
 * Sprints Integration Tests
 *
 * Tests sprint operations against a real local Supabase database.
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
  TEST_TEAM_2_ID,
  uniqueId,
} from "../integration-setup";
import {
  getSprintsCore,
  getSprintByIdCore,
  createSprintCore,
  updateSprintCore,
  startSprintCore,
  cancelSprintCore,
  completeSprintCore,
  deleteSprintCore,
} from "../../sprints";
import { createTaskCore } from "../../tasks";
import type { SupabaseClient } from "@supabase/supabase-js";

const describeIntegration = isLocalSupabaseRunning() ? describe : describe.skip;

describeIntegration("Sprints Integration", () => {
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

  describe("CRUD Operations", () => {
    it("should create and retrieve a sprint", async () => {
      const name = `Sprint ${uniqueId()}`;

      const createResult = await createSprintCore(
        {
          team_id: TEST_TEAM_1_ID,
          name,
          start_date: "2026-01-01",
          end_date: "2026-01-14",
        },
        testOwnerCtx,
        supabase
      );

      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      expect(createResult.data.name).toBe(name);
      expect(createResult.data.status).toBe("planning");

      // Retrieve
      const getResult = await getSprintByIdCore(createResult.data.id, supabase);
      expect(getResult.ok).toBe(true);
      if (!getResult.ok) return;

      expect(getResult.data.id).toBe(createResult.data.id);
      expect(getResult.data.name).toBe(name);
    });

    it("should update sprint fields", async () => {
      const createResult = await createSprintCore(
        {
          team_id: TEST_TEAM_1_ID,
          name: "Update Test Sprint",
          start_date: "2026-01-01",
          end_date: "2026-01-14",
        },
        testOwnerCtx,
        supabase
      );
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      const updateResult = await updateSprintCore(
        createResult.data.id,
        { name: "Updated Sprint Name", goals: "Test goals" },
        testOwnerCtx,
        supabase
      );

      expect(updateResult.ok).toBe(true);
      if (!updateResult.ok) return;

      expect(updateResult.data.name).toBe("Updated Sprint Name");
      expect(updateResult.data.goals).toBe("Test goals");
    });

    it("should delete a sprint", async () => {
      const createResult = await createSprintCore(
        {
          team_id: TEST_TEAM_1_ID,
          name: "Delete Test Sprint",
          start_date: "2026-01-01",
          end_date: "2026-01-14",
        },
        testOwnerCtx,
        supabase
      );
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      const deleteResult = await deleteSprintCore(createResult.data.id, testOwnerCtx, supabase);
      expect(deleteResult.ok).toBe(true);

      // Verify deleted
      const getResult = await getSprintByIdCore(createResult.data.id, supabase);
      expect(getResult.ok).toBe(false);
    });
  });

  describe("Sprint Lifecycle", () => {
    it("should start a planning sprint", async () => {
      const createResult = await createSprintCore(
        {
          team_id: TEST_TEAM_1_ID,
          name: "Lifecycle Sprint",
          start_date: "2026-01-01",
          end_date: "2026-01-14",
        },
        testOwnerCtx,
        supabase
      );
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      const startResult = await startSprintCore(createResult.data.id, testOwnerCtx, supabase);
      expect(startResult.ok).toBe(true);
      if (!startResult.ok) return;

      expect(startResult.data.status).toBe("active");
    });

    it("should not allow starting an already active sprint", async () => {
      const createResult = await createSprintCore(
        {
          team_id: TEST_TEAM_1_ID,
          name: "Already Active Sprint",
          start_date: "2026-01-01",
          end_date: "2026-01-14",
        },
        testOwnerCtx,
        supabase
      );
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      // Start it
      await startSprintCore(createResult.data.id, testOwnerCtx, supabase);

      // Try to start again
      const startAgain = await startSprintCore(createResult.data.id, testOwnerCtx, supabase);
      expect(startAgain.ok).toBe(false);
    });

    it("should not allow two active sprints for the same team", async () => {
      // Create and start first sprint
      const sprint1 = await createSprintCore(
        {
          team_id: TEST_TEAM_1_ID,
          name: "First Active Sprint",
          start_date: "2026-01-01",
          end_date: "2026-01-14",
        },
        testOwnerCtx,
        supabase
      );
      expect(sprint1.ok).toBe(true);
      if (!sprint1.ok) return;

      await startSprintCore(sprint1.data.id, testOwnerCtx, supabase);

      // Create and try to start second sprint
      const sprint2 = await createSprintCore(
        {
          team_id: TEST_TEAM_1_ID,
          name: "Second Sprint",
          start_date: "2026-01-15",
          end_date: "2026-01-28",
        },
        testOwnerCtx,
        supabase
      );
      expect(sprint2.ok).toBe(true);
      if (!sprint2.ok) return;

      const startSecond = await startSprintCore(sprint2.data.id, testOwnerCtx, supabase);
      expect(startSecond.ok).toBe(false);
      if (!startSecond.ok) {
        expect(startSecond.error).toContain("already active");
      }
    });

    it("should cancel a sprint", async () => {
      const createResult = await createSprintCore(
        {
          team_id: TEST_TEAM_1_ID,
          name: "Cancel Test Sprint",
          start_date: "2026-01-01",
          end_date: "2026-01-14",
        },
        testOwnerCtx,
        supabase
      );
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      const cancelResult = await cancelSprintCore(createResult.data.id, testOwnerCtx, supabase);
      expect(cancelResult.ok).toBe(true);
      if (!cancelResult.ok) return;

      expect(cancelResult.data.status).toBe("cancelled");
    });

    it("should complete a sprint and move incomplete tasks", async () => {
      // Create and start sprint
      const sprint1 = await createSprintCore(
        {
          team_id: TEST_TEAM_1_ID,
          name: "Sprint to Complete",
          start_date: "2026-01-01",
          end_date: "2026-01-14",
        },
        testOwnerCtx,
        supabase
      );
      expect(sprint1.ok).toBe(true);
      if (!sprint1.ok) return;

      await startSprintCore(sprint1.data.id, testOwnerCtx, supabase);

      // Create tasks
      await createTaskCore(
        { title: "Incomplete Task", sprint_id: sprint1.data.id, status: "in_progress" },
        testOwnerCtx,
        supabase
      );
      await createTaskCore(
        { title: "Done Task", sprint_id: sprint1.data.id, status: "done" },
        testOwnerCtx,
        supabase
      );

      // Create next sprint
      const sprint2 = await createSprintCore(
        {
          team_id: TEST_TEAM_1_ID,
          name: "Next Sprint",
          start_date: "2026-01-15",
          end_date: "2026-01-28",
        },
        testOwnerCtx,
        supabase
      );
      expect(sprint2.ok).toBe(true);

      // Complete first sprint
      const completeResult = await completeSprintCore(
        sprint1.data.id,
        { moveIncompleteTasks: true },
        testOwnerCtx,
        supabase
      );

      expect(completeResult.ok).toBe(true);
      if (!completeResult.ok) return;

      expect(completeResult.data.sprint.status).toBe("completed");
      expect(completeResult.data.movedTaskCount).toBe(1);
    });
  });

  describe("Team Filtering", () => {
    it("should filter sprints by team for members", async () => {
      // Create sprints in different teams
      await createSprintCore(
        {
          team_id: TEST_TEAM_1_ID,
          name: "Team 1 Sprint",
          start_date: "2026-01-01",
          end_date: "2026-01-14",
        },
        testOwnerCtx,
        supabase
      );

      await createSprintCore(
        {
          team_id: TEST_TEAM_2_ID,
          name: "Team 2 Sprint",
          start_date: "2026-01-01",
          end_date: "2026-01-14",
        },
        testOwnerCtx,
        supabase
      );

      // Owner sees all
      const ownerResult = await getSprintsCore(testOwnerCtx, supabase);
      expect(ownerResult.ok).toBe(true);
      if (!ownerResult.ok) return;
      expect(ownerResult.data.length).toBe(2);

      // Member only sees team 1
      const memberResult = await getSprintsCore(testMemberCtx, supabase);
      expect(memberResult.ok).toBe(true);
      if (!memberResult.ok) return;
      expect(memberResult.data.length).toBe(1);
      expect(memberResult.data[0].name).toBe("Team 1 Sprint");
    });

    it("should prevent members from creating sprints in other teams", async () => {
      const result = await createSprintCore(
        {
          team_id: TEST_TEAM_2_ID, // Member is not in team 2
          name: "Unauthorized Sprint",
          start_date: "2026-01-01",
          end_date: "2026-01-14",
        },
        testMemberCtx,
        supabase
      );

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toContain("access");
      }
    });
  });
});
