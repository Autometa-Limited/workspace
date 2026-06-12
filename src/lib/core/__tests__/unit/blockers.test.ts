/**
 * Blockers Core Unit Tests
 *
 * Covers CRUD + resolve + task-link flows. Blocker access is org-wide
 * (for transparency) but delete / resolve have per-role rules.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getBlockersCore,
  getBlockerByIdCore,
  createBlockerCore,
  updateBlockerCore,
  resolveBlockerCore,
  deleteBlockerCore,
  linkTaskToBlockerCore,
  unlinkTaskFromBlockerCore,
  createBlockerForTaskCore,
  resolveBlockerAndRestoreTaskCore,
} from "../../blockers";
import { createMockSupabase, asSupabase } from "../setup";
import { ownerCtx, memberCtx } from "../fixtures/contexts";

vi.mock("../../audit", () => ({
  logCreate: vi.fn(),
  logUpdate: vi.fn(),
  logDelete: vi.fn(),
  toAuditContext: vi.fn((ctx) => ({ orgId: ctx.orgId, actorId: ctx.personId })),
}));

function createBlocker(overrides: Record<string, unknown> = {}) {
  return {
    id: "blk-1",
    org_id: "org-test-123",
    reporter_id: "person-owner-123",
    owner_id: null,
    title: "API is down",
    description: null,
    priority: "medium",
    status: "open",
    blocked_team_id: null,
    blocking_team_id: null,
    blocking_person_id: null,
    target_resolution_date: null,
    resolution_notes: null,
    resolved_at: null,
    task_id: null,
    previous_task_status: null,
    archived_at: null,
    reporter: null,
    owner: null,
    blocked_team: null,
    blocking_team: null,
    blocking_person: null,
    task: null,
    created_at: "2026-04-01T00:00:00Z",
    updated_at: "2026-04-01T00:00:00Z",
    ...overrides,
  };
}

describe("Blockers Core", () => {
  let mock: ReturnType<typeof createMockSupabase>;

  beforeEach(() => {
    mock = createMockSupabase();
    vi.clearAllMocks();
  });

  describe("getBlockersCore()", () => {
    it("returns all blockers for org_owner", async () => {
      mock.mockResult([
        createBlocker({ id: "b1" }),
        createBlocker({ id: "b2" }),
      ]);

      const result = await getBlockersCore(ownerCtx, asSupabase(mock.client));

      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data).toHaveLength(2);
      expect(mock.client.from).toHaveBeenCalledWith("blockers");
    });

    it("filters out blockers whose linked task is archived", async () => {
      mock.mockResult([
        createBlocker({ id: "visible", task: null }),
        createBlocker({
          id: "hidden",
          task: { id: "t1", title: "x", archived_at: "2026-01-01" },
        }),
      ]);

      const result = await getBlockersCore(ownerCtx, asSupabase(mock.client));

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data.map((b) => b.id)).toEqual(["visible"]);
      }
    });

    it("returns an error on DB failure", async () => {
      mock.mockError("db down");

      const result = await getBlockersCore(ownerCtx, asSupabase(mock.client));

      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("Failed to fetch blockers");
    });

    it("handles empty result", async () => {
      mock.mockResult([]);
      const result = await getBlockersCore(ownerCtx, asSupabase(mock.client));
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data).toEqual([]);
    });
  });

  describe("getBlockerByIdCore()", () => {
    it("returns the blocker with no linked task when task_id is null", async () => {
      mock.mockResult(createBlocker({ id: "blk-1", task_id: null }));

      const result = await getBlockerByIdCore(
        "blk-1",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data.id).toBe("blk-1");
        expect(result.data.linked_tasks).toEqual([]);
      }
    });

    it("fetches the linked task when task_id is set", async () => {
      mock.mockSequence([
        { data: createBlocker({ id: "blk-1", task_id: "t1" }) },
        { data: { id: "t1", title: "Ship X", status: "blocked" } },
      ]);

      const result = await getBlockerByIdCore(
        "blk-1",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data.linked_tasks).toHaveLength(1);
      }
    });

    it("returns a not-found error when the DB query fails", async () => {
      mock.mockError("nope");

      const result = await getBlockerByIdCore(
        "missing",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("Blocker not found");
    });
  });

  describe("createBlockerCore()", () => {
    it("inserts with sensible defaults (priority=medium, status=open)", async () => {
      mock.mockResult(createBlocker());

      const result = await createBlockerCore(
        { title: "API down" },
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      const insertArg = mock.client.insert.mock.calls[0]?.[0];
      expect(insertArg.priority).toBe("medium");
      expect(insertArg.status).toBe("open");
      expect(insertArg.reporter_id).toBe(ownerCtx.personId);
    });

    it("propagates DB error from insert", async () => {
      mock.mockError("duplicate key");

      const result = await createBlockerCore(
        { title: "x" },
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(false);
    });
  });

  describe("updateBlockerCore()", () => {
    it("returns not-found when the blocker doesn't exist", async () => {
      mock.mockSequence([{ data: null }]);

      const result = await updateBlockerCore(
        "missing",
        { title: "x" },
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("Blocker not found");
    });

    it("sets resolved_at when status changes to 'resolved'", async () => {
      mock.mockSequence([
        { data: createBlocker() },
        { data: createBlocker({ status: "resolved" }) },
      ]);

      await updateBlockerCore(
        "blk-1",
        { status: "resolved" },
        ownerCtx,
        asSupabase(mock.client),
      );

      const updateArg = mock.client.update.mock.calls[0]?.[0];
      expect(updateArg.resolved_at).toBeTruthy();
    });

    it("clears resolved_at when status changes away from 'resolved'", async () => {
      mock.mockSequence([
        { data: createBlocker({ status: "resolved" }) },
        { data: createBlocker({ status: "open" }) },
      ]);

      await updateBlockerCore(
        "blk-1",
        { status: "open" },
        ownerCtx,
        asSupabase(mock.client),
      );

      const updateArg = mock.client.update.mock.calls[0]?.[0];
      expect(updateArg.resolved_at).toBeNull();
    });

    it("leaves resolved_at unset when status isn't changed", async () => {
      mock.mockSequence([
        { data: createBlocker() },
        { data: createBlocker({ priority: "high" }) },
      ]);

      await updateBlockerCore(
        "blk-1",
        { priority: "high" },
        ownerCtx,
        asSupabase(mock.client),
      );

      const updateArg = mock.client.update.mock.calls[0]?.[0];
      expect(updateArg).not.toHaveProperty("resolved_at");
    });
  });

  describe("resolveBlockerCore()", () => {
    it("returns not-found when missing", async () => {
      mock.mockSequence([{ data: null }]);

      const result = await resolveBlockerCore(
        "missing",
        null,
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
    });

    it("denies members who aren't the owner", async () => {
      mock.mockSequence([
        { data: createBlocker({ owner_id: "someone-else" }) },
      ]);

      const result = await resolveBlockerCore(
        "blk-1",
        null,
        memberCtx, // not the owner
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
    });

    it("allows the owner to resolve and stamps resolved_at", async () => {
      const asOwner = { ...memberCtx, personId: "assigned-person" };
      mock.mockSequence([
        { data: createBlocker({ owner_id: "assigned-person" }) },
        { data: createBlocker({ status: "resolved" }) },
      ]);

      const result = await resolveBlockerCore(
        "blk-1",
        "Fixed the API",
        asOwner,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      const updateArg = mock.client.update.mock.calls[0]?.[0];
      expect(updateArg.status).toBe("resolved");
      expect(updateArg.resolved_at).toBeTruthy();
      expect(updateArg.resolution_notes).toBe("Fixed the API");
    });

    it("allows org_owner regardless of owner_id", async () => {
      mock.mockSequence([
        { data: createBlocker({ owner_id: "random-person" }) },
        { data: createBlocker({ status: "resolved" }) },
      ]);

      const result = await resolveBlockerCore(
        "blk-1",
        null,
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
    });
  });

  describe("deleteBlockerCore() — soft delete", () => {
    it("returns not-found when missing", async () => {
      mock.mockSequence([{ data: null }]);

      const result = await deleteBlockerCore(
        "missing",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
    });

    it("denies members without access (not owner, not involved team, not reporter)", async () => {
      mock.mockSequence([
        {
          data: createBlocker({
            owner_id: "someone-else",
            reporter_id: "someone-else",
            blocked_team_id: "team-other",
            blocking_team_id: "team-other",
          }),
        },
      ]);

      const result = await deleteBlockerCore(
        "blk-1",
        memberCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
    });

    it("allows members whose team is the blocked team", async () => {
      mock.mockSequence([
        { data: createBlocker({ blocked_team_id: "team-1" }) },
        { data: null },
      ]);

      const result = await deleteBlockerCore(
        "blk-1",
        memberCtx, // teamIds = ["team-1"]
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
      expect(mock.client.update).toHaveBeenCalled();
    });

    it("soft-deletes via archived_at, not .delete()", async () => {
      mock.mockSequence([{ data: createBlocker() }, { data: null }]);

      await deleteBlockerCore("blk-1", ownerCtx, asSupabase(mock.client));

      const updateArg = mock.client.update.mock.calls[0]?.[0];
      expect(updateArg.archived_at).toBeTruthy();
      expect(mock.client.delete).not.toHaveBeenCalled();
    });
  });

  describe("linkTaskToBlockerCore()", () => {
    it("returns not-found when the blocker doesn't exist", async () => {
      mock.mockSequence([{ data: null }]);

      const result = await linkTaskToBlockerCore(
        "blk-1",
        "t1",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
    });

    it("rejects re-linking the same task", async () => {
      mock.mockSequence([{ data: createBlocker({ task_id: "t1" }) }]);

      const result = await linkTaskToBlockerCore(
        "blk-1",
        "t1",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toMatch(/already linked/i);
    });

    it("links the task when no task_id was set", async () => {
      mock.mockSequence([
        { data: createBlocker({ task_id: null }) },
        { data: createBlocker({ task_id: "t1" }) },
      ]);

      const result = await linkTaskToBlockerCore(
        "blk-1",
        "t1",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      const updateArg = mock.client.update.mock.calls[0]?.[0];
      expect(updateArg.task_id).toBe("t1");
    });
  });

  describe("unlinkTaskFromBlockerCore()", () => {
    it("returns not-found when the blocker doesn't exist", async () => {
      mock.mockSequence([{ data: null }]);

      const result = await unlinkTaskFromBlockerCore(
        "blk-1",
        "t1",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
    });

    it("rejects unlinking a task that isn't actually linked", async () => {
      mock.mockSequence([{ data: { id: "blk-1", task_id: "different-task" } }]);

      const result = await unlinkTaskFromBlockerCore(
        "blk-1",
        "t1",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toMatch(/not linked/i);
    });

    it("sets task_id to null on success", async () => {
      mock.mockSequence([
        { data: { id: "blk-1", task_id: "t1" } },
        { data: null },
      ]);

      const result = await unlinkTaskFromBlockerCore(
        "blk-1",
        "t1",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      const updateArg = mock.client.update.mock.calls[0]?.[0];
      expect(updateArg.task_id).toBeNull();
    });
  });

  describe("createBlockerForTaskCore()", () => {
    it("returns task-not-found when the task lookup fails", async () => {
      mock.mockError("task not found");

      const result = await createBlockerForTaskCore(
        "t1",
        "in_progress",
        { title: "x", priority: "high" },
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
    });

    // The count-existing-blockers and rollback paths require deeper mock
    // plumbing than the chainable helper exposes; covered indirectly via
    // the MCP / integration suites.
  });

  describe("resolveBlockerAndRestoreTaskCore()", () => {
    it("returns not-found when blocker missing", async () => {
      mock.mockError("missing");

      const result = await resolveBlockerAndRestoreTaskCore(
        "missing",
        null,
        false,
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
    });

    it("marks blocker resolved and stamps resolved_at", async () => {
      mock.mockSequence([
        {
          data: createBlocker({
            status: "open",
            task_id: null,
            previous_task_status: null,
          }),
        },
        { data: createBlocker({ status: "resolved" }) },
      ]);

      const result = await resolveBlockerAndRestoreTaskCore(
        "blk-1",
        "Done",
        false,
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      const updateArg = mock.client.update.mock.calls[0]?.[0];
      expect(updateArg.status).toBe("resolved");
      expect(updateArg.resolved_at).toBeTruthy();
      expect(updateArg.resolution_notes).toBe("Done");
    });

    it("restores the task status when restoreTaskStatus=true and task_id exists", async () => {
      mock.mockSequence([
        {
          data: createBlocker({
            status: "open",
            task_id: "t1",
            previous_task_status: "in_progress",
          }),
        },
        { data: createBlocker({ status: "resolved" }) },
        { data: null }, // task update
      ]);

      const result = await resolveBlockerAndRestoreTaskCore(
        "blk-1",
        null,
        true,
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      // First update call is the blocker (to resolved), second is the task.
      const taskUpdateArg = mock.client.update.mock.calls[1]?.[0];
      expect(taskUpdateArg).toEqual({ status: "in_progress" });
    });
  });
});
