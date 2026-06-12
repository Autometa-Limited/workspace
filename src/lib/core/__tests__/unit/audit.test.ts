import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  toAuditContext,
  logCreate,
  logUpdate,
  logDelete,
  getActivityLogCore,
  getEntityHistoryCore,
} from "../../audit";
import { createMockSupabase, asSupabase } from "../setup";
import { ownerCtx, memberCtx } from "../fixtures/contexts";

describe("Core audit", () => {
  let mock: ReturnType<typeof createMockSupabase>;

  beforeEach(() => {
    mock = createMockSupabase();
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  describe("toAuditContext", () => {
    it("strips CoreContext down to orgId + actorId", () => {
      const audit = toAuditContext(ownerCtx);
      expect(audit).toEqual({
        orgId: ownerCtx.orgId,
        actorId: ownerCtx.personId,
      });
    });
  });

  describe("logCreate / logUpdate / logDelete", () => {
    it("logCreate inserts an INSERT entry into activity_log", async () => {
      mock.mockResult({ id: "log-1" });
      await logCreate(
        "tasks",
        { id: "t1", title: "Task" },
        toAuditContext(ownerCtx),
        asSupabase(mock.client),
      );
      expect(mock.client.from).toHaveBeenCalledWith("activity_log");
      const payload = mock.client.insert.mock.calls[0]![0] as Record<
        string,
        unknown
      >;
      expect(payload.action).toBe("INSERT");
      expect(payload.entity_type).toBe("tasks");
      expect(payload.entity_id).toBe("t1");
    });

    it("logCreate swallows errors so the parent op continues", async () => {
      (mock.client.insert as ReturnType<typeof vi.fn>).mockImplementationOnce(
        () => {
          throw new Error("write failed");
        },
      );
      await expect(
        logCreate(
          "tasks",
          { id: "t1" },
          toAuditContext(ownerCtx),
          asSupabase(mock.client),
        ),
      ).resolves.toBeUndefined();
    });

    it("logUpdate stores both old and new values", async () => {
      await logUpdate(
        "tasks",
        "t1",
        { title: "Old" },
        { title: "New" },
        toAuditContext(ownerCtx),
        asSupabase(mock.client),
      );
      const payload = mock.client.insert.mock.calls[0]![0] as Record<
        string,
        unknown
      >;
      expect(payload.action).toBe("UPDATE");
      expect(payload.old_value).toEqual({ title: "Old" });
      expect(payload.new_value).toEqual({ title: "New" });
    });

    it("logUpdate swallows errors", async () => {
      (mock.client.insert as ReturnType<typeof vi.fn>).mockImplementationOnce(
        () => {
          throw new Error("boom");
        },
      );
      await expect(
        logUpdate(
          "tasks",
          "t1",
          {},
          {},
          toAuditContext(ownerCtx),
          asSupabase(mock.client),
        ),
      ).resolves.toBeUndefined();
    });

    it("logDelete stores the entity in old_value", async () => {
      await logDelete(
        "tasks",
        { id: "t1", title: "Old" },
        toAuditContext(ownerCtx),
        asSupabase(mock.client),
      );
      const payload = mock.client.insert.mock.calls[0]![0] as Record<
        string,
        unknown
      >;
      expect(payload.action).toBe("DELETE");
      expect(payload.old_value).toEqual({ id: "t1", title: "Old" });
    });

    it("logDelete swallows errors", async () => {
      (mock.client.insert as ReturnType<typeof vi.fn>).mockImplementationOnce(
        () => {
          throw new Error("boom");
        },
      );
      await expect(
        logDelete(
          "tasks",
          { id: "t1" },
          toAuditContext(ownerCtx),
          asSupabase(mock.client),
        ),
      ).resolves.toBeUndefined();
    });
  });

  describe("getActivityLogCore", () => {
    it("denies non-owner", async () => {
      const result = await getActivityLogCore(
        memberCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok)
        expect(result.error).toBe(
          "Only organization owners can view the activity log",
        );
    });

    it("returns entries for org_owner", async () => {
      mock.mockResult([
        {
          id: "log-1",
          org_id: "org-test-123",
          actor_id: "p1",
          action: "INSERT",
          entity_type: "tasks",
          entity_id: "t1",
          old_value: null,
          new_value: { title: "X" },
          metadata: null,
          created_at: "2026-04-01T00:00:00Z",
          actor: { id: "p1", name: "Adil" },
        },
      ]);
      const result = await getActivityLogCore(
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data).toHaveLength(1);
        expect(result.data[0]!.actor!.name).toBe("Adil");
      }
    });

    it("normalizes actor field when returned as array from join", async () => {
      mock.mockResult([
        {
          id: "log-1",
          org_id: "org-test-123",
          actor_id: "p1",
          action: "INSERT",
          entity_type: "tasks",
          entity_id: "t1",
          old_value: null,
          new_value: null,
          metadata: null,
          created_at: "2026-04-01T00:00:00Z",
          actor: [{ id: "p1", name: "Adil" }],
        },
      ]);
      const result = await getActivityLogCore(
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data[0]!.actor!.name).toBe("Adil");
    });

    it("applies all filters and pagination", async () => {
      mock.mockResult([]);
      await getActivityLogCore(ownerCtx, asSupabase(mock.client), {
        entityType: "tasks",
        entityId: "t1",
        actorId: "p1",
        action: "DELETE",
        limit: 10,
        offset: 20,
      });

      const eqCalls = mock.client.eq.mock.calls;
      expect(
        eqCalls.some((c) => c[0] === "entity_type" && c[1] === "tasks"),
      ).toBe(true);
      expect(eqCalls.some((c) => c[0] === "entity_id" && c[1] === "t1")).toBe(
        true,
      );
      expect(eqCalls.some((c) => c[0] === "actor_id" && c[1] === "p1")).toBe(
        true,
      );
      expect(eqCalls.some((c) => c[0] === "action" && c[1] === "DELETE")).toBe(
        true,
      );
      expect(mock.client.range).toHaveBeenCalledWith(20, 29);
    });

    it("returns DB error on query failure", async () => {
      mock.mockError("nope");
      const result = await getActivityLogCore(
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("Failed to fetch activity log");
    });
  });

  describe("getEntityHistoryCore", () => {
    it("denies non-owner", async () => {
      const result = await getEntityHistoryCore(
        "tasks",
        "t1",
        memberCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok)
        expect(result.error).toBe(
          "Only organization owners can view entity history",
        );
    });

    it("returns history entries with actor normalized", async () => {
      mock.mockResult([
        {
          id: "log-1",
          actor: [{ id: "p1", name: "Adil" }],
        },
      ]);
      const result = await getEntityHistoryCore(
        "tasks",
        "t1",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data[0]!.actor!.name).toBe("Adil");
    });

    it("returns DB error on query failure", async () => {
      mock.mockError("nope");
      const result = await getEntityHistoryCore(
        "tasks",
        "t1",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok)
        expect(result.error).toBe("Failed to fetch entity history");
    });
  });
});
