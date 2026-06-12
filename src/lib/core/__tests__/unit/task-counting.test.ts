import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  calculateSprintTaskCounts,
  batchCalculateSprintTaskCounts,
  calculateCompletionRate,
} from "../../helpers/task-counting";
import { createMockSupabase, asSupabase } from "../setup";

describe("Sprint task counting helpers", () => {
  let mock: ReturnType<typeof createMockSupabase>;

  beforeEach(() => {
    mock = createMockSupabase();
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  describe("calculateCompletionRate", () => {
    it("returns 0 when total is 0", () => {
      expect(calculateCompletionRate({ total: 0, completed: 0 })).toBe(0);
    });

    it("rounds to nearest integer percent", () => {
      expect(calculateCompletionRate({ total: 3, completed: 1 })).toBe(33);
      expect(calculateCompletionRate({ total: 4, completed: 3 })).toBe(75);
      expect(calculateCompletionRate({ total: 7, completed: 7 })).toBe(100);
    });
  });

  describe("calculateSprintTaskCounts (single sprint)", () => {
    it("uses current tasks for active sprint", async () => {
      mock.mockResult([
        { status: "done" },
        { status: "todo" },
        { status: "done" },
      ]);
      const counts = await calculateSprintTaskCounts(
        { id: "s1", status: "active" },
        asSupabase(mock.client),
      );
      expect(counts).toEqual({ total: 3, completed: 2 });
      expect(mock.client.from).toHaveBeenCalledWith("tasks");
    });

    it("uses current tasks for planning sprint (default branch)", async () => {
      mock.mockResult([{ status: "done" }]);
      const counts = await calculateSprintTaskCounts(
        { id: "s1", status: "planning" },
        asSupabase(mock.client),
      );
      expect(counts).toEqual({ total: 1, completed: 1 });
    });

    it("returns zeros on current-task DB error", async () => {
      mock.mockError("boom");
      const counts = await calculateSprintTaskCounts(
        { id: "s1", status: "active" },
        asSupabase(mock.client),
      );
      expect(counts).toEqual({ total: 0, completed: 0 });
    });

    it("uses historical data for completed sprint", async () => {
      mock.mockResult([
        { leave_reason: "completed", status_on_leave: null, task: null },
        { leave_reason: null, status_on_leave: "done", task: null },
        {
          leave_reason: null,
          status_on_leave: null,
          task: { status: "done" },
        },
        {
          leave_reason: null,
          status_on_leave: null,
          task: [{ status: "todo" }],
        },
      ]);
      const counts = await calculateSprintTaskCounts(
        { id: "s1", status: "completed" },
        asSupabase(mock.client),
      );
      expect(counts).toEqual({ total: 4, completed: 3 });
      expect(mock.client.from).toHaveBeenCalledWith("task_sprint_history");
    });

    it("uses historical data for cancelled sprint", async () => {
      mock.mockResult([
        { leave_reason: "completed", status_on_leave: null, task: null },
      ]);
      const counts = await calculateSprintTaskCounts(
        { id: "s1", status: "cancelled" },
        asSupabase(mock.client),
      );
      expect(counts).toEqual({ total: 1, completed: 1 });
    });

    it("returns zeros on historical DB error", async () => {
      mock.mockError("boom");
      const counts = await calculateSprintTaskCounts(
        { id: "s1", status: "completed" },
        asSupabase(mock.client),
      );
      expect(counts).toEqual({ total: 0, completed: 0 });
    });
  });

  describe("batchCalculateSprintTaskCounts", () => {
    it("returns counts grouped by sprint id for active sprints", async () => {
      mock.mockResult([
        { sprint_id: "s1", status: "done" },
        { sprint_id: "s1", status: "todo" },
        { sprint_id: "s2", status: "done" },
        { sprint_id: null, status: "done" }, // no sprint_id — should be skipped
      ]);
      const result = await batchCalculateSprintTaskCounts(
        [
          { id: "s1", status: "active" },
          { id: "s2", status: "planning" },
        ],
        asSupabase(mock.client),
      );
      expect(result.s1).toEqual({ total: 2, completed: 1 });
      expect(result.s2).toEqual({ total: 1, completed: 1 });
    });

    it("returns counts grouped by sprint id for completed sprints", async () => {
      mock.mockResult([
        {
          sprint_id: "s1",
          leave_reason: "completed",
          status_on_leave: null,
          task: null,
        },
        {
          sprint_id: "s1",
          leave_reason: null,
          status_on_leave: null,
          task: null,
        },
        {
          sprint_id: "s2",
          leave_reason: null,
          status_on_leave: "done",
          task: null,
        },
        {
          sprint_id: null,
          leave_reason: "completed",
          status_on_leave: null,
          task: null,
        }, // no sprint_id — skip
      ]);
      const result = await batchCalculateSprintTaskCounts(
        [
          { id: "s1", status: "completed" },
          { id: "s2", status: "cancelled" },
        ],
        asSupabase(mock.client),
      );
      expect(result.s1).toEqual({ total: 2, completed: 1 });
      expect(result.s2).toEqual({ total: 1, completed: 1 });
    });

    it("handles mixed active + completed sprints in one call", async () => {
      mock.mockSequence([
        // active query
        { data: [{ sprint_id: "s1", status: "done" }] },
        // historical query
        {
          data: [
            {
              sprint_id: "s2",
              leave_reason: "completed",
              status_on_leave: null,
              task: null,
            },
          ],
        },
      ]);
      const result = await batchCalculateSprintTaskCounts(
        [
          { id: "s1", status: "active" },
          { id: "s2", status: "completed" },
        ],
        asSupabase(mock.client),
      );
      expect(result.s1).toEqual({ total: 1, completed: 1 });
      expect(result.s2).toEqual({ total: 1, completed: 1 });
    });

    it("returns empty result when no sprints provided", async () => {
      const result = await batchCalculateSprintTaskCounts(
        [],
        asSupabase(mock.client),
      );
      expect(result).toEqual({});
    });

    it("initializes counts to zero for sprints with no tasks", async () => {
      mock.mockResult([]);
      const result = await batchCalculateSprintTaskCounts(
        [{ id: "s1", status: "active" }],
        asSupabase(mock.client),
      );
      expect(result.s1).toEqual({ total: 0, completed: 0 });
    });

    it("logs error but continues on active query failure", async () => {
      mock.mockError("boom");
      const result = await batchCalculateSprintTaskCounts(
        [{ id: "s1", status: "active" }],
        asSupabase(mock.client),
      );
      expect(result.s1).toEqual({ total: 0, completed: 0 });
    });

    it("logs error but continues on historical query failure", async () => {
      mock.mockError("boom");
      const result = await batchCalculateSprintTaskCounts(
        [{ id: "s1", status: "completed" }],
        asSupabase(mock.client),
      );
      expect(result.s1).toEqual({ total: 0, completed: 0 });
    });
  });
});
