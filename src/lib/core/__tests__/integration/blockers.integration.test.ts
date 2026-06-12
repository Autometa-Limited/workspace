/**
 * Blockers Integration Tests
 *
 * Tests blocker operations against a real local Supabase database.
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
  getBlockersCore,
  getBlockerByIdCore,
  createBlockerCore,
  updateBlockerCore,
  resolveBlockerCore,
  deleteBlockerCore,
  linkTaskToBlockerCore,
  unlinkTaskFromBlockerCore,
} from "../../blockers";
import { createTaskCore } from "../../tasks";
import { createSprintCore } from "../../sprints";
import type { SupabaseClient } from "@supabase/supabase-js";

const describeIntegration = isLocalSupabaseRunning() ? describe : describe.skip;

describeIntegration("Blockers Integration", () => {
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
    it("should create and retrieve a blocker", async () => {
      const title = `Blocker ${uniqueId()}`;

      const createResult = await createBlockerCore(
        {
          title,
          description: "Test blocker description",
          priority: "high",
          blocked_team_id: TEST_TEAM_1_ID,
        },
        testOwnerCtx,
        supabase
      );

      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      expect(createResult.data.title).toBe(title);
      expect(createResult.data.status).toBe("open");
      expect(createResult.data.priority).toBe("high");

      // Retrieve
      const getResult = await getBlockerByIdCore(createResult.data.id, testOwnerCtx, supabase);
      expect(getResult.ok).toBe(true);
      if (!getResult.ok) return;

      expect(getResult.data.id).toBe(createResult.data.id);
      expect(getResult.data.title).toBe(title);
    });

    it("should update blocker fields", async () => {
      const createResult = await createBlockerCore(
        { title: "Update Test Blocker", priority: "medium" },
        testOwnerCtx,
        supabase
      );
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      const updateResult = await updateBlockerCore(
        createResult.data.id,
        { title: "Updated Blocker Title", priority: "critical" },
        testOwnerCtx,
        supabase
      );

      expect(updateResult.ok).toBe(true);
      if (!updateResult.ok) return;

      expect(updateResult.data.title).toBe("Updated Blocker Title");
      expect(updateResult.data.priority).toBe("critical");
    });

    it("should delete a blocker", async () => {
      const createResult = await createBlockerCore(
        { title: "Delete Test Blocker" },
        testOwnerCtx,
        supabase
      );
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      const deleteResult = await deleteBlockerCore(createResult.data.id, testOwnerCtx, supabase);
      expect(deleteResult.ok).toBe(true);

      // Verify deleted
      const getResult = await getBlockerByIdCore(createResult.data.id, testOwnerCtx, supabase);
      expect(getResult.ok).toBe(false);
    });
  });

  describe("Blocker Resolution", () => {
    it("should resolve a blocker with notes", async () => {
      const createResult = await createBlockerCore(
        { title: "Resolve Test Blocker" },
        testOwnerCtx,
        supabase
      );
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      const resolveResult = await resolveBlockerCore(
        createResult.data.id,
        "Fixed by updating the API",
        testOwnerCtx,
        supabase
      );

      expect(resolveResult.ok).toBe(true);
      if (!resolveResult.ok) return;

      expect(resolveResult.data.status).toBe("resolved");
      expect(resolveResult.data.resolution_notes).toBe("Fixed by updating the API");
      expect(resolveResult.data.resolved_at).toBeTruthy();
    });

    it("should set resolved_at when status changed to resolved via update", async () => {
      const createResult = await createBlockerCore(
        { title: "Status Update Test" },
        testOwnerCtx,
        supabase
      );
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      const updateResult = await updateBlockerCore(
        createResult.data.id,
        { status: "resolved" },
        testOwnerCtx,
        supabase
      );

      expect(updateResult.ok).toBe(true);
      if (!updateResult.ok) return;

      expect(updateResult.data.status).toBe("resolved");
      expect(updateResult.data.resolved_at).toBeTruthy();
    });
  });

  describe("Task Linking", () => {
    it("should link a task to a blocker", async () => {
      // Create a sprint and task
      const sprintResult = await createSprintCore(
        {
          team_id: TEST_TEAM_1_ID,
          name: "Task Link Sprint",
          start_date: "2026-01-01",
          end_date: "2026-01-14",
        },
        testOwnerCtx,
        supabase
      );
      expect(sprintResult.ok).toBe(true);
      if (!sprintResult.ok) return;

      const taskResult = await createTaskCore(
        { title: "Blocked Task", sprint_id: sprintResult.data.id },
        testOwnerCtx,
        supabase
      );
      expect(taskResult.ok).toBe(true);
      if (!taskResult.ok) return;

      // Create blocker
      const blockerResult = await createBlockerCore(
        { title: "Task Blocker" },
        testOwnerCtx,
        supabase
      );
      expect(blockerResult.ok).toBe(true);
      if (!blockerResult.ok) return;

      // Link task to blocker
      const linkResult = await linkTaskToBlockerCore(
        blockerResult.data.id,
        taskResult.data.id,
        testOwnerCtx,
        supabase
      );

      expect(linkResult.ok).toBe(true);
      if (!linkResult.ok) return;

      // linkTaskToBlockerCore returns the updated blocker
      expect(linkResult.data.id).toBe(blockerResult.data.id);
      expect(linkResult.data.task_id).toBe(taskResult.data.id);

      // Verify link in blocker details
      const getResult = await getBlockerByIdCore(blockerResult.data.id, testOwnerCtx, supabase);
      expect(getResult.ok).toBe(true);
      if (!getResult.ok) return;

      expect(getResult.data.linked_tasks).toBeDefined();
      expect(getResult.data.linked_tasks?.length).toBe(1);
    });

    it("should prevent duplicate task links", async () => {
      const sprintResult = await createSprintCore(
        {
          team_id: TEST_TEAM_1_ID,
          name: "Duplicate Link Sprint",
          start_date: "2026-01-01",
          end_date: "2026-01-14",
        },
        testOwnerCtx,
        supabase
      );
      expect(sprintResult.ok).toBe(true);
      if (!sprintResult.ok) return;

      const taskResult = await createTaskCore(
        { title: "Duplicate Link Task", sprint_id: sprintResult.data.id },
        testOwnerCtx,
        supabase
      );
      expect(taskResult.ok).toBe(true);
      if (!taskResult.ok) return;

      const blockerResult = await createBlockerCore(
        { title: "Duplicate Link Blocker" },
        testOwnerCtx,
        supabase
      );
      expect(blockerResult.ok).toBe(true);
      if (!blockerResult.ok) return;

      // Link once
      await linkTaskToBlockerCore(blockerResult.data.id, taskResult.data.id, testOwnerCtx, supabase);

      // Try to link again
      const duplicateResult = await linkTaskToBlockerCore(
        blockerResult.data.id,
        taskResult.data.id,
        testOwnerCtx,
        supabase
      );

      expect(duplicateResult.ok).toBe(false);
      if (!duplicateResult.ok) {
        expect(duplicateResult.error).toContain("already linked");
      }
    });

    it("should unlink a task from a blocker", async () => {
      const sprintResult = await createSprintCore(
        {
          team_id: TEST_TEAM_1_ID,
          name: "Unlink Sprint",
          start_date: "2026-01-01",
          end_date: "2026-01-14",
        },
        testOwnerCtx,
        supabase
      );
      expect(sprintResult.ok).toBe(true);
      if (!sprintResult.ok) return;

      const taskResult = await createTaskCore(
        { title: "Unlink Task", sprint_id: sprintResult.data.id },
        testOwnerCtx,
        supabase
      );
      expect(taskResult.ok).toBe(true);
      if (!taskResult.ok) return;

      const blockerResult = await createBlockerCore(
        { title: "Unlink Blocker" },
        testOwnerCtx,
        supabase
      );
      expect(blockerResult.ok).toBe(true);
      if (!blockerResult.ok) return;

      // Link then unlink
      await linkTaskToBlockerCore(blockerResult.data.id, taskResult.data.id, testOwnerCtx, supabase);

      const unlinkResult = await unlinkTaskFromBlockerCore(
        blockerResult.data.id,
        taskResult.data.id,
        testOwnerCtx,
        supabase
      );

      expect(unlinkResult.ok).toBe(true);

      // Verify unlinked
      const getResult = await getBlockerByIdCore(blockerResult.data.id, testOwnerCtx, supabase);
      expect(getResult.ok).toBe(true);
      if (!getResult.ok) return;

      expect(getResult.data.linked_tasks?.length).toBe(0);
    });
  });

  describe("Team Filtering", () => {
    it("should filter blockers by team involvement", async () => {
      // Create blocker for team 1
      await createBlockerCore(
        { title: "Team 1 Blocker", blocked_team_id: TEST_TEAM_1_ID },
        testOwnerCtx,
        supabase
      );

      // Create blocker for team 2
      await createBlockerCore(
        { title: "Team 2 Blocker", blocked_team_id: TEST_TEAM_2_ID },
        testOwnerCtx,
        supabase
      );

      // Owner sees all
      const ownerResult = await getBlockersCore(testOwnerCtx, supabase);
      expect(ownerResult.ok).toBe(true);
      if (!ownerResult.ok) return;
      expect(ownerResult.data.length).toBe(2);

      // Member only sees team 1 blocker
      const memberResult = await getBlockersCore(testMemberCtx, supabase);
      expect(memberResult.ok).toBe(true);
      if (!memberResult.ok) return;
      expect(memberResult.data.length).toBe(1);
      expect(memberResult.data[0].title).toBe("Team 1 Blocker");
    });
  });
});
