/**
 * Tasks Core Unit Tests
 *
 * Tests for task CRUD operations, team filtering, and audit logging.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getTasksCore,
  getTaskByIdCore,
  createTaskCore,
  updateTaskCore,
  updateTaskStatusCore,
  deleteTaskCore,
  searchTasksCore,
  bulkMoveTasksCore,
} from "../../tasks";
import { createMockSupabase, asSupabase } from "../setup";
import {
  ownerCtx,
  memberCtx,
  memberNoTeamCtx,
  createCtx,
} from "../fixtures/contexts";
import {
  createTask,
  createTaskWithRelations,
  createTaskInTeam,
  resetTaskCounter,
} from "../fixtures/tasks";

// Mock audit module
vi.mock("../../audit", () => ({
  logCreate: vi.fn(),
  logUpdate: vi.fn(),
  logDelete: vi.fn(),
  toAuditContext: vi.fn((ctx) => ({ orgId: ctx.orgId, actorId: ctx.personId })),
}));

describe("Tasks Core", () => {
  let mock: ReturnType<typeof createMockSupabase>;

  beforeEach(() => {
    mock = createMockSupabase();
    resetTaskCounter();
    vi.clearAllMocks();
  });

  describe("getTasksCore()", () => {
    it("should return all tasks for org_owner", async () => {
      const tasks = [
        createTaskWithRelations({ id: "task-1", title: "Task 1" }),
        createTaskWithRelations({ id: "task-2", title: "Task 2" }),
      ];
      mock.mockResult(tasks);

      const result = await getTasksCore(ownerCtx, asSupabase(mock.client));

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data).toHaveLength(2);
      }
      expect(mock.client.from).toHaveBeenCalledWith("tasks");
      expect(mock.client.eq).toHaveBeenCalledWith("org_id", ownerCtx.orgId);
    });

    it("should filter tasks by team access for members", async () => {
      // Task in member's team (team_id is now a direct field on task)
      const task1 = createTaskWithRelations({
        id: "task-1",
        team_id: "team-1",
        sprint: { id: "sprint-1", name: "Sprint 1" },
      });
      // Task in different team
      const task2 = createTaskWithRelations({
        id: "task-2",
        team_id: "team-99",
        sprint: { id: "sprint-2", name: "Sprint 2" },
      });
      mock.mockResult([task1, task2]);

      const result = await getTasksCore(memberCtx, asSupabase(mock.client));

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data).toHaveLength(1);
        expect(result.data[0].id).toBe("task-1");
      }
    });

    it("should include tasks assigned to the user regardless of team", async () => {
      const task = createTaskWithRelations({
        id: "task-1",
        team_id: "team-99",
        assignee_id: memberCtx.personId,
        sprint: { id: "sprint-1", name: "Sprint 1" },
      });
      mock.mockResult([task]);

      const result = await getTasksCore(memberCtx, asSupabase(mock.client));

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data).toHaveLength(1);
      }
    });

    it("should include tasks linked to team KR in user team", async () => {
      const task = createTaskWithRelations({
        id: "task-1",
        team_id: "team-1",
        team_kr: {
          id: "kr-1",
          title: "Key Result 1",
          okr_id: "okr-1",
          team_id: "team-1",
        },
      });
      mock.mockResult([task]);

      const result = await getTasksCore(memberCtx, asSupabase(mock.client));

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data).toHaveLength(1);
      }
    });

    it("should return empty array for member with no accessible tasks", async () => {
      const task = createTaskWithRelations({
        id: "task-1",
        team_id: "team-99",
        sprint: { id: "sprint-1", name: "Sprint 1" },
      });
      mock.mockResult([task]);

      const result = await getTasksCore(
        memberNoTeamCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data).toHaveLength(0);
      }
    });

    it("should return error on database failure", async () => {
      mock.mockError("Connection failed");

      const result = await getTasksCore(ownerCtx, asSupabase(mock.client));

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toBe("Failed to fetch tasks");
      }
    });

    it("should handle empty result", async () => {
      mock.mockResult([]);

      const result = await getTasksCore(ownerCtx, asSupabase(mock.client));

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data).toEqual([]);
      }
    });
  });

  describe("getTaskByIdCore()", () => {
    it("should return task when found", async () => {
      const task = createTask({ id: "task-123", title: "Test Task" });
      mock.mockResult(task);

      const result = await getTaskByIdCore(
        "task-123",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data.id).toBe("task-123");
        expect(result.data.title).toBe("Test Task");
      }
    });

    it("should return error when task not found", async () => {
      mock.mockError("Not found");

      const result = await getTaskByIdCore(
        "nonexistent",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toBe("Task not found");
      }
    });

    it("should filter by org_id", async () => {
      const task = createTask();
      mock.mockResult(task);

      await getTaskByIdCore("task-1", ownerCtx, asSupabase(mock.client));

      expect(mock.client.eq).toHaveBeenCalledWith("org_id", ownerCtx.orgId);
    });
  });

  describe("createTaskCore()", () => {
    it("should create task with required fields", async () => {
      const newTask = createTask({ title: "New Task" });
      mock.mockResult(newTask);

      const result = await createTaskCore(
        { title: "New Task", team_id: "team-1" },
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      expect(mock.client.insert).toHaveBeenCalled();
    });

    it("should set default status to backlog", async () => {
      const newTask = createTask({ status: "backlog" });
      mock.mockResult(newTask);

      await createTaskCore(
        { title: "New Task", team_id: "team-1" },
        ownerCtx,
        asSupabase(mock.client),
      );

      const insertCall = mock.client.insert.mock.calls[0][0];
      expect(insertCall.status).toBe("backlog");
    });

    it("should set default priority to p2", async () => {
      const newTask = createTask({ priority: "p2" });
      mock.mockResult(newTask);

      await createTaskCore(
        { title: "New Task", team_id: "team-1" },
        ownerCtx,
        asSupabase(mock.client),
      );

      const insertCall = mock.client.insert.mock.calls[0][0];
      expect(insertCall.priority).toBe("p2");
    });

    it("should allow custom status", async () => {
      const newTask = createTask({ status: "todo" });
      mock.mockResult(newTask);

      await createTaskCore(
        { title: "New Task", status: "todo", team_id: "team-1" },
        ownerCtx,
        asSupabase(mock.client),
      );

      const insertCall = mock.client.insert.mock.calls[0][0];
      expect(insertCall.status).toBe("todo");
    });

    it("should set created_by from context", async () => {
      const newTask = createTask();
      mock.mockResult(newTask);

      await createTaskCore(
        { title: "New Task", team_id: "team-1" },
        ownerCtx,
        asSupabase(mock.client),
      );

      const insertCall = mock.client.insert.mock.calls[0][0];
      expect(insertCall.created_by).toBe(ownerCtx.personId);
    });

    it("should call audit log on success", async () => {
      const { logCreate } = await import("../../audit");
      const newTask = createTask({ id: "task-new" });
      mock.mockResult(newTask);

      await createTaskCore(
        { title: "New Task", team_id: "team-1" },
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(logCreate).toHaveBeenCalledWith(
        "tasks",
        expect.objectContaining({ id: "task-new" }),
        expect.any(Object),
        expect.any(Object),
      );
    });

    it("should return error on insert failure", async () => {
      mock.mockError("Insert failed");

      const result = await createTaskCore(
        { title: "New Task", team_id: "team-1" },
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(false);
    });

    it("should handle all optional fields", async () => {
      const newTask = createTask();
      // sprint validation + kr validation + insert
      mock.mockSequence([
        { data: { team_id: "team-1" } }, // sprint belongs to same team
        { data: { okr: { team_id: "team-1" } } }, // kr belongs to same team
        { data: newTask }, // insert result
      ]);

      await createTaskCore(
        {
          title: "Full Task",
          description: "Description",
          status: "in_progress",
          priority: "p1",
          assignee_id: "person-1",
          sprint_id: "sprint-1",
          team_id: "team-1",
          team_kr_id: "kr-1",
          due_date: "2026-01-31",
          estimated_hours: 8,
        },
        ownerCtx,
        asSupabase(mock.client),
      );

      const insertCall = mock.client.insert.mock.calls[0][0];
      expect(insertCall.description).toBe("Description");
      expect(insertCall.assignee_id).toBe("person-1");
      expect(insertCall.sprint_id).toBe("sprint-1");
      expect(insertCall.estimated_hours).toBe(8);
    });
  });

  describe("updateTaskCore()", () => {
    it("should update task fields", async () => {
      const existingTask = createTask({ id: "task-1", status: "backlog" });
      const updatedTask = { ...existingTask, status: "in_progress" };

      mock.mockSequence([
        { data: existingTask }, // fetch existing
        { data: updatedTask }, // update result
      ]);

      const result = await updateTaskCore(
        "task-1",
        { status: "in_progress" },
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
    });

    it("should set completed_at when status is done", async () => {
      const existingTask = createTask({ status: "in_progress" });
      const updatedTask = { ...existingTask, status: "done" };

      mock.mockSequence([{ data: existingTask }, { data: updatedTask }]);

      await updateTaskCore(
        "task-1",
        { status: "done" },
        ownerCtx,
        asSupabase(mock.client),
      );

      const updateCall = mock.client.update.mock.calls[0][0];
      expect(updateCall.completed_at).toBeDefined();
      expect(typeof updateCall.completed_at).toBe("string");
    });

    it("should reject moving a completed task back to an earlier status", async () => {
      // updateTaskCore now blocks any status transition away from "done"
      // (see doneTaskDenied guard) so completed work can't silently be
      // re-opened. Verify the guard rejects the attempt.
      const existingTask = createTask({
        status: "done",
        completed_at: "2026-01-01",
      });

      mock.mockSequence([{ data: existingTask }]);

      const result = await updateTaskCore(
        "task-1",
        { status: "in_progress" },
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(false);
      // .update() must not have been called — the guard short-circuits.
      expect(mock.client.update).not.toHaveBeenCalled();
    });

    it("should return error when task not found", async () => {
      mock.mockError("Not found");

      const result = await updateTaskCore(
        "nonexistent",
        { title: "Updated" },
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toBe("Task not found");
      }
    });

    it("should call audit log on success", async () => {
      const { logUpdate } = await import("../../audit");
      const existingTask = createTask({ id: "task-1" });
      const updatedTask = { ...existingTask, title: "Updated" };

      mock.mockSequence([{ data: existingTask }, { data: updatedTask }]);

      await updateTaskCore(
        "task-1",
        { title: "Updated" },
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(logUpdate).toHaveBeenCalledWith(
        "tasks",
        "task-1",
        expect.any(Object),
        expect.any(Object),
        expect.any(Object),
        expect.any(Object),
      );
    });
  });

  describe("updateTaskStatusCore()", () => {
    it("should update only status", async () => {
      const existingTask = createTask({ status: "backlog" });
      const updatedTask = { ...existingTask, status: "in_progress" };

      mock.mockSequence([{ data: existingTask }, { data: updatedTask }]);

      const result = await updateTaskStatusCore(
        "task-1",
        "in_progress",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
    });

    it("should set completed_at when marking as done", async () => {
      const existingTask = createTask({ status: "in_progress" });
      const updatedTask = { ...existingTask, status: "done" };

      mock.mockSequence([{ data: existingTask }, { data: updatedTask }]);

      await updateTaskStatusCore(
        "task-1",
        "done",
        ownerCtx,
        asSupabase(mock.client),
      );

      const updateCall = mock.client.update.mock.calls[0][0];
      expect(updateCall.status).toBe("done");
      expect(updateCall.completed_at).toBeDefined();
    });

    it("should clear completed_at when moving from a non-done state to another non-done state", async () => {
      // updateTaskStatusCore blocks done → non-done transitions (same as
      // updateTaskCore). Exercise the completed_at clearing logic on a
      // transition that the guard allows: in_progress → todo.
      const existingTask = createTask({
        status: "in_progress",
        completed_at: null,
      });
      const updatedTask = { ...existingTask, status: "todo" };

      mock.mockSequence([{ data: existingTask }, { data: updatedTask }]);

      await updateTaskStatusCore(
        "task-1",
        "todo",
        ownerCtx,
        asSupabase(mock.client),
      );

      const updateCall = mock.client.update.mock.calls[0][0];
      expect(updateCall.completed_at).toBeNull();
    });

    it("should reject status change away from done", async () => {
      const existingTask = createTask({ status: "done" });
      mock.mockSequence([{ data: existingTask }]);

      const result = await updateTaskStatusCore(
        "task-1",
        "todo",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(false);
      expect(mock.client.update).not.toHaveBeenCalled();
    });

    it("should return error when task not found", async () => {
      mock.mockError("Not found");

      const result = await updateTaskStatusCore(
        "nonexistent",
        "done",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toBe("Task not found");
      }
    });
  });

  describe("deleteTaskCore()", () => {
    it("should delete task successfully", async () => {
      const task = createTask({ id: "task-1" });

      mock.mockSequence([
        { data: task }, // fetch
        { data: null }, // delete (no return)
      ]);

      const result = await deleteTaskCore(
        "task-1",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      // deleteTaskCore is a soft delete — it sets archived_at via .update()
      // rather than calling .delete(), so assert on the update call.
      expect(mock.client.update).toHaveBeenCalled();
      const updateArg = mock.client.update.mock.calls[0]?.[0];
      expect(updateArg?.archived_at).toBeTruthy();
    });

    it("should call audit log on success", async () => {
      const { logDelete } = await import("../../audit");
      const task = createTask({ id: "task-1" });

      mock.mockSequence([{ data: task }, { data: null }]);

      await deleteTaskCore("task-1", ownerCtx, asSupabase(mock.client));

      expect(logDelete).toHaveBeenCalledWith(
        "tasks",
        expect.objectContaining({ id: "task-1" }),
        expect.any(Object),
        expect.any(Object),
      );
    });

    it("should return error when task not found", async () => {
      mock.mockError("Not found");

      const result = await deleteTaskCore(
        "nonexistent",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toBe("Task not found");
      }
    });
  });

  describe("searchTasksCore()", () => {
    it("should search tasks by query", async () => {
      const tasks = [
        {
          id: "task-1",
          title: "Fix bug",
          status: "todo",
          assignee: null,
          sprint: null,
        },
      ];
      mock.mockResult(tasks);

      const result = await searchTasksCore(
        "bug",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data).toHaveLength(1);
        expect(result.data[0].title).toBe("Fix bug");
      }
    });

    it("should respect limit option", async () => {
      mock.mockResult([]);

      await searchTasksCore("test", ownerCtx, asSupabase(mock.client), {
        limit: 5,
      });

      expect(mock.client.limit).toHaveBeenCalledWith(5);
    });

    it("should exclude specific task when excludeTaskId provided", async () => {
      mock.mockResult([]);

      await searchTasksCore("test", ownerCtx, asSupabase(mock.client), {
        excludeTaskId: "task-exclude",
      });

      expect(mock.client.neq).toHaveBeenCalledWith("id", "task-exclude");
    });

    it("should filter by team access for members", async () => {
      const tasks = [
        {
          id: "task-1",
          title: "Team task",
          status: "todo",
          team_id: "team-1",
          assignee: null,
          sprint: { id: "sprint-1", name: "Sprint", team_id: "team-1" },
        },
        {
          id: "task-2",
          title: "Other task",
          status: "todo",
          team_id: "team-99",
          assignee: null,
          sprint: { id: "sprint-2", name: "Sprint 2", team_id: "team-99" },
        },
      ];
      mock.mockResult(tasks);

      const result = await searchTasksCore(
        "task",
        memberCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data).toHaveLength(1);
        expect(result.data[0].id).toBe("task-1");
      }
    });

    it("should return error on database failure", async () => {
      mock.mockError("Search failed");

      const result = await searchTasksCore(
        "test",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toBe("Failed to search tasks");
      }
    });
  });

  describe("bulkMoveTasksCore()", () => {
    it("should move multiple tasks to target sprint", async () => {
      const tasks = [
        { id: "task-1", status: "todo", sprint_id: "old-sprint" },
        { id: "task-2", status: "in_progress", sprint_id: "old-sprint" },
      ];

      mock.mockSequence([
        { data: tasks }, // fetch
        { data: null }, // update
      ]);

      const result = await bulkMoveTasksCore(
        ["task-1", "task-2"],
        "new-sprint",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data.moved).toBe(2);
        expect(result.data.tasks).toHaveLength(2);
      }
    });

    it("should allow moving to null sprint (backlog)", async () => {
      const tasks = [{ id: "task-1", status: "todo", sprint_id: "sprint-1" }];

      mock.mockSequence([{ data: tasks }, { data: null }]);

      const result = await bulkMoveTasksCore(
        ["task-1"],
        null,
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      expect(mock.client.update).toHaveBeenCalledWith({ sprint_id: null });
    });

    it("should return error for empty task list", async () => {
      const result = await bulkMoveTasksCore(
        [],
        "sprint-1",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toBe("No tasks to move");
      }
    });

    it("should return error on fetch failure", async () => {
      mock.mockError("Fetch failed");

      const result = await bulkMoveTasksCore(
        ["task-1"],
        "sprint-1",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toBe("Failed to fetch tasks");
      }
    });
  });
});
