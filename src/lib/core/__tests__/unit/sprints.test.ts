/**
 * Sprints Core Unit Tests
 *
 * Covers listing + team filtering, CRUD, and state-transition
 * guards (start / cancel / complete / delete).
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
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
import { createMockSupabase, asSupabase } from "../setup";
import { ownerCtx, memberCtx, memberNoTeamCtx } from "../fixtures/contexts";

vi.mock("../../audit", () => ({
  logCreate: vi.fn(),
  logUpdate: vi.fn(),
  logDelete: vi.fn(),
  toAuditContext: vi.fn((ctx) => ({ orgId: ctx.orgId, actorId: ctx.personId })),
}));

// Stub the task-counting helpers so getSprintsCore / getSprintByIdCore
// don't try to run extra queries through the chain mock.
vi.mock("../../helpers/task-counting", () => ({
  batchCalculateSprintTaskCounts: vi.fn(async () => ({})),
  calculateSprintTaskCounts: vi.fn(async () => ({
    total: 0,
    completed: 0,
  })),
}));

function createSprint(overrides: Record<string, unknown> = {}) {
  return {
    id: "sprint-1",
    org_id: "org-test-123",
    team_id: "team-1",
    name: "Sprint 1",
    number: 1,
    start_date: "2026-04-01",
    end_date: "2026-04-14",
    goals: null,
    status: "planning",
    archived_at: null,
    created_at: "2026-04-01T00:00:00Z",
    updated_at: "2026-04-01T00:00:00Z",
    team: null,
    ...overrides,
  };
}

describe("Sprints Core", () => {
  let mock: ReturnType<typeof createMockSupabase>;

  beforeEach(() => {
    mock = createMockSupabase();
    vi.clearAllMocks();
  });

  describe("getSprintsCore()", () => {
    it("returns all sprints for org_owner", async () => {
      mock.mockResult([createSprint({ id: "s1" }), createSprint({ id: "s2" })]);

      const result = await getSprintsCore(ownerCtx, asSupabase(mock.client));

      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data).toHaveLength(2);
      expect(mock.client.from).toHaveBeenCalledWith("sprints");
    });

    it("returns empty array for member with no teams (no access)", async () => {
      const result = await getSprintsCore(
        memberNoTeamCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data).toEqual([]);
    });

    it("filters by specific team when teamId is passed", async () => {
      mock.mockResult([createSprint({ team_id: "team-7" })]);

      await getSprintsCore(ownerCtx, asSupabase(mock.client), "team-7");

      expect(mock.client.eq).toHaveBeenCalledWith("team_id", "team-7");
    });

    it("scopes to user's teams when no teamId and caller is a member", async () => {
      mock.mockResult([createSprint()]);

      await getSprintsCore(memberCtx, asSupabase(mock.client));

      // memberCtx.teamIds = ["team-1"]
      expect(mock.client.in).toHaveBeenCalledWith("team_id", ["team-1"]);
    });

    it("returns error when DB fetch fails", async () => {
      mock.mockError("db down");

      const result = await getSprintsCore(ownerCtx, asSupabase(mock.client));

      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("Failed to fetch sprints");
    });

    it("returns empty array when there are no sprints", async () => {
      mock.mockResult([]);

      const result = await getSprintsCore(ownerCtx, asSupabase(mock.client));

      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data).toEqual([]);
    });
  });

  describe("getSprintByIdCore()", () => {
    it("returns a sprint with task counts folded in", async () => {
      mock.mockResult(createSprint({ id: "sprint-1" }));

      const result = await getSprintByIdCore(
        "sprint-1",
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data.id).toBe("sprint-1");
        expect(result.data.task_count).toBe(0);
        expect(result.data.completed_task_count).toBe(0);
      }
    });

    it("returns not-found error when DB query fails", async () => {
      mock.mockError("missing");

      const result = await getSprintByIdCore(
        "missing",
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("Sprint not found");
    });
  });

  describe("createSprintCore()", () => {
    it("denies members creating sprints for other teams", async () => {
      const result = await createSprintCore(
        { team_id: "team-other", name: "S1" },
        memberCtx, // only in team-1
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toMatch(/access/i);
    });

    it("creates a sprint with default status 'planning'", async () => {
      mock.mockResult(createSprint());

      const result = await createSprintCore(
        { team_id: "team-1", name: "S1" },
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      const insertArg = mock.client.insert.mock.calls[0]?.[0];
      expect(insertArg.status).toBe("planning");
      expect(insertArg.team_id).toBe("team-1");
    });

    it("propagates DB error when insert fails", async () => {
      mock.mockError("duplicate key");

      const result = await createSprintCore(
        { team_id: "team-1", name: "S1" },
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(false);
    });
  });

  describe("updateSprintCore()", () => {
    it("returns not-found when sprint doesn't exist", async () => {
      mock.mockError("missing");

      const result = await updateSprintCore(
        "missing",
        { name: "renamed" },
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("Sprint not found");
    });

    it("denies members updating sprints in teams they don't belong to", async () => {
      mock.mockSequence([{ data: createSprint({ team_id: "team-other" }) }]);

      const result = await updateSprintCore(
        "sprint-1",
        { name: "renamed" },
        memberCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(false);
    });

    it("applies the update and returns the new row for owner", async () => {
      const existing = createSprint();
      const updated = { ...existing, name: "renamed" };
      mock.mockSequence([{ data: existing }, { data: updated }]);

      const result = await updateSprintCore(
        "sprint-1",
        { name: "renamed" },
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data.name).toBe("renamed");
    });
  });

  describe("startSprintCore()", () => {
    it("returns not-found when sprint doesn't exist", async () => {
      mock.mockError("missing");

      const result = await startSprintCore(
        "missing",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(false);
    });

    it("rejects starting a sprint that isn't in 'planning'", async () => {
      mock.mockSequence([{ data: createSprint({ status: "active" }) }]);

      const result = await startSprintCore(
        "sprint-1",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toMatch(/only planning/i);
    });

    it("rejects starting when another active sprint exists for the team", async () => {
      mock.mockSequence([
        { data: createSprint({ status: "planning" }) },
        { data: { id: "other", name: "Sprint 2" } }, // existing active
      ]);

      const result = await startSprintCore(
        "sprint-1",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toMatch(/already active/i);
    });

    it("starts the sprint when eligible and no other active sprint exists", async () => {
      mock.mockSequence([
        { data: createSprint({ status: "planning" }) },
        { data: null }, // no existing active sprint
        { data: createSprint({ status: "active" }) },
      ]);

      const result = await startSprintCore(
        "sprint-1",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      const updateArg = mock.client.update.mock.calls[0]?.[0];
      expect(updateArg.status).toBe("active");
    });
  });

  describe("cancelSprintCore()", () => {
    it("returns not-found when sprint doesn't exist", async () => {
      mock.mockError("missing");

      const result = await cancelSprintCore(
        "missing",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(false);
    });

    it("denies members cancelling sprints in other teams", async () => {
      mock.mockSequence([{ data: createSprint({ team_id: "team-other" }) }]);

      const result = await cancelSprintCore(
        "sprint-1",
        memberCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(false);
    });

    it("sets status to 'cancelled' for the owner", async () => {
      mock.mockSequence([
        { data: createSprint() },
        { data: createSprint({ status: "cancelled" }) },
      ]);

      const result = await cancelSprintCore(
        "sprint-1",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      const updateArg = mock.client.update.mock.calls[0]?.[0];
      expect(updateArg.status).toBe("cancelled");
    });
  });

  describe("completeSprintCore()", () => {
    it("returns not-found when sprint doesn't exist", async () => {
      mock.mockError("missing");

      const result = await completeSprintCore(
        "missing",
        {},
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(false);
    });

    it("rejects completing a sprint that isn't active", async () => {
      mock.mockSequence([{ data: createSprint({ status: "planning" }) }]);

      const result = await completeSprintCore(
        "sprint-1",
        {},
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toMatch(/only active sprints/i);
    });

    it("denies members completing sprints in other teams", async () => {
      mock.mockSequence([
        { data: createSprint({ status: "active", team_id: "team-other" }) },
      ]);

      const result = await completeSprintCore(
        "sprint-1",
        {},
        memberCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(false);
    });
    // End-to-end "happy path" for completeSprintCore requires orchestrating
    // history + task moves + bouncing-task detection — exercised in the
    // integration suite (src/lib/core/__tests__/integration/sprints…).
  });

  describe("deleteSprintCore() — soft delete", () => {
    it("returns not-found when sprint doesn't exist", async () => {
      mock.mockError("missing");

      const result = await deleteSprintCore(
        "missing",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(false);
    });

    it("denies members deleting sprints in other teams", async () => {
      mock.mockSequence([{ data: createSprint({ team_id: "team-other" }) }]);

      const result = await deleteSprintCore(
        "sprint-1",
        memberCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(false);
    });

    it("unlinks tasks and archives (soft delete) for owner", async () => {
      mock.mockSequence([
        { data: createSprint() },
        { data: null }, // unlink tasks
        { data: null }, // archive sprint
      ]);

      const result = await deleteSprintCore(
        "sprint-1",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      // Two updates in this flow: tasks.update({sprint_id: null})
      // then sprints.update({archived_at: ...}).
      const unlinkCall = mock.client.update.mock.calls[0]?.[0];
      const archiveCall = mock.client.update.mock.calls[1]?.[0];
      expect(unlinkCall).toEqual({ sprint_id: null });
      expect(archiveCall.archived_at).toBeTruthy();
      // No hard delete — soft via archived_at only.
      expect(mock.client.delete).not.toHaveBeenCalled();
    });
  });
});
