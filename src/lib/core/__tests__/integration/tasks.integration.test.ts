/**
 * Tasks Integration Tests
 *
 * Tests task operations against a real local Supabase database.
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
  testMemberNoTeamCtx,
  TEST_TEAM_1_ID,
  TEST_TEAM_2_ID,
  uniqueId,
} from "../integration-setup";
import {
  getTasksCore,
  getTaskByIdCore,
  createTaskCore,
  updateTaskCore,
  updateTaskStatusCore,
  deleteTaskCore,
  searchTasksCore,
} from "../../tasks";
import { createSprintCore } from "../../sprints";
import type { SupabaseClient } from "@supabase/supabase-js";

// Skip all tests if local Supabase is not running
const describeIntegration = isLocalSupabaseRunning() ? describe : describe.skip;

describeIntegration("Tasks Integration", () => {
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
    it("should create and retrieve a task", async () => {
      const title = `Test Task ${uniqueId()}`;

      // Create
      const createResult = await createTaskCore(
        { title, description: "Integration test task" },
        testOwnerCtx,
        supabase
      );

      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      const taskId = createResult.data.id;
      expect(createResult.data.title).toBe(title);
      expect(createResult.data.status).toBe("backlog");
      expect(createResult.data.priority).toBe("p2");

      // Retrieve
      const getResult = await getTaskByIdCore(taskId, testOwnerCtx, supabase);

      expect(getResult.ok).toBe(true);
      if (!getResult.ok) return;

      expect(getResult.data.id).toBe(taskId);
      expect(getResult.data.title).toBe(title);
    });

    it("should update task fields", async () => {
      // Create
      const createResult = await createTaskCore(
        { title: "Update Test", status: "backlog" },
        testOwnerCtx,
        supabase
      );
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      const taskId = createResult.data.id;

      // Update
      const updateResult = await updateTaskCore(
        taskId,
        {
          title: "Updated Title",
          status: "in_progress",
          priority: "p1",
        },
        testOwnerCtx,
        supabase
      );

      expect(updateResult.ok).toBe(true);
      if (!updateResult.ok) return;

      expect(updateResult.data.title).toBe("Updated Title");
      expect(updateResult.data.status).toBe("in_progress");
      expect(updateResult.data.priority).toBe("p1");
    });

    it("should set completed_at when marking as done", async () => {
      const createResult = await createTaskCore(
        { title: "Complete Test" },
        testOwnerCtx,
        supabase
      );
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      const statusResult = await updateTaskStatusCore(
        createResult.data.id,
        "done",
        testOwnerCtx,
        supabase
      );

      expect(statusResult.ok).toBe(true);
      if (!statusResult.ok) return;

      expect(statusResult.data.status).toBe("done");
      expect(statusResult.data.completed_at).toBeTruthy();
    });

    it("should delete a task", async () => {
      const createResult = await createTaskCore(
        { title: "Delete Test" },
        testOwnerCtx,
        supabase
      );
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      const taskId = createResult.data.id;

      const deleteResult = await deleteTaskCore(taskId, testOwnerCtx, supabase);
      expect(deleteResult.ok).toBe(true);

      // Verify deleted
      const getResult = await getTaskByIdCore(taskId, testOwnerCtx, supabase);
      expect(getResult.ok).toBe(false);
    });
  });

  describe("Team Filtering", () => {
    it("should filter tasks by team for members", async () => {
      // Create sprint in team 1
      const sprint1Result = await createSprintCore(
        {
          team_id: TEST_TEAM_1_ID,
          name: "Sprint Team 1",
          start_date: "2026-01-01",
          end_date: "2026-01-14",
        },
        testOwnerCtx,
        supabase
      );
      expect(sprint1Result.ok).toBe(true);
      if (!sprint1Result.ok) return;

      // Create sprint in team 2
      const sprint2Result = await createSprintCore(
        {
          team_id: TEST_TEAM_2_ID,
          name: "Sprint Team 2",
          start_date: "2026-01-01",
          end_date: "2026-01-14",
        },
        testOwnerCtx,
        supabase
      );
      expect(sprint2Result.ok).toBe(true);
      if (!sprint2Result.ok) return;

      // Create task in team 1 sprint
      const task1Result = await createTaskCore(
        { title: "Team 1 Task", sprint_id: sprint1Result.data.id },
        testOwnerCtx,
        supabase
      );
      expect(task1Result.ok).toBe(true);

      // Create task in team 2 sprint
      const task2Result = await createTaskCore(
        { title: "Team 2 Task", sprint_id: sprint2Result.data.id },
        testOwnerCtx,
        supabase
      );
      expect(task2Result.ok).toBe(true);

      // Owner sees all tasks
      const ownerResult = await getTasksCore(testOwnerCtx, supabase);
      expect(ownerResult.ok).toBe(true);
      if (!ownerResult.ok) return;
      expect(ownerResult.data.length).toBeGreaterThanOrEqual(2);

      // Member only sees team 1 task
      const memberResult = await getTasksCore(testMemberCtx, supabase);
      expect(memberResult.ok).toBe(true);
      if (!memberResult.ok) return;

      const memberTaskTitles = memberResult.data.map((t) => t.title);
      expect(memberTaskTitles).toContain("Team 1 Task");
      expect(memberTaskTitles).not.toContain("Team 2 Task");
    });

    it("should include tasks assigned to the user regardless of team", async () => {
      // Create sprint in team 2 (member is not in team 2)
      const sprintResult = await createSprintCore(
        {
          team_id: TEST_TEAM_2_ID,
          name: "Sprint Team 2",
          start_date: "2026-01-01",
          end_date: "2026-01-14",
        },
        testOwnerCtx,
        supabase
      );
      expect(sprintResult.ok).toBe(true);
      if (!sprintResult.ok) return;

      // Create task assigned to member but in team 2 sprint
      const taskResult = await createTaskCore(
        {
          title: "Assigned Task",
          sprint_id: sprintResult.data.id,
          assignee_id: testMemberCtx.personId,
        },
        testOwnerCtx,
        supabase
      );
      expect(taskResult.ok).toBe(true);

      // Member should see this task (assigned to them)
      const memberResult = await getTasksCore(testMemberCtx, supabase);
      expect(memberResult.ok).toBe(true);
      if (!memberResult.ok) return;

      const memberTaskTitles = memberResult.data.map((t) => t.title);
      expect(memberTaskTitles).toContain("Assigned Task");
    });
  });

  describe("Search", () => {
    it("should search tasks by title", async () => {
      await createTaskCore({ title: "Find me please" }, testOwnerCtx, supabase);
      await createTaskCore({ title: "Another task" }, testOwnerCtx, supabase);

      const searchResult = await searchTasksCore("Find me", testOwnerCtx, supabase);

      expect(searchResult.ok).toBe(true);
      if (!searchResult.ok) return;

      expect(searchResult.data.length).toBeGreaterThanOrEqual(1);
      expect(searchResult.data.some((t) => t.title === "Find me please")).toBe(true);
    });
  });

  describe("Audit Logging", () => {
    it("should create audit log entry when task is created", async () => {
      const createResult = await createTaskCore(
        { title: "Audit Test Task" },
        testOwnerCtx,
        supabase
      );
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      // Check audit log
      const { data: auditLogs } = await supabase
        .from("activity_log")
        .select("*")
        .eq("entity_type", "tasks")
        .eq("entity_id", createResult.data.id)
        .eq("action", "INSERT");

      expect(auditLogs).toBeTruthy();
      expect(auditLogs!.length).toBeGreaterThanOrEqual(1);
    });

    it("should create audit log entry when task is updated", async () => {
      const createResult = await createTaskCore(
        { title: "Audit Update Test" },
        testOwnerCtx,
        supabase
      );
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      await updateTaskCore(
        createResult.data.id,
        { title: "Audit Update Test - Updated" },
        testOwnerCtx,
        supabase
      );

      // Check audit log for UPDATE
      const { data: auditLogs } = await supabase
        .from("activity_log")
        .select("*")
        .eq("entity_type", "tasks")
        .eq("entity_id", createResult.data.id)
        .eq("action", "UPDATE");

      expect(auditLogs).toBeTruthy();
      expect(auditLogs!.length).toBeGreaterThanOrEqual(1);
    });
  });
});
