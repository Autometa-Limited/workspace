/**
 * Retros Core Unit Tests
 *
 * Covers CRUD + item manipulation + team-access gates.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getRetrosCore,
  getRetroByIdCore,
  getRetroForSprintCore,
  createRetroCore,
  updateRetroCore,
  deleteRetroCore,
  addRetroItemCore,
  removeRetroItemCore,
  updateRetroItemCore,
  moveRetroItemCore,
  updateRetroScoresCore,
} from "../../retros";
import { createMockSupabase, asSupabase } from "../setup";
import { ownerCtx, memberCtx, memberNoTeamCtx } from "../fixtures/contexts";

vi.mock("../../audit", () => ({
  logCreate: vi.fn(),
  logUpdate: vi.fn(),
  logDelete: vi.fn(),
  toAuditContext: vi.fn((ctx) => ({ orgId: ctx.orgId, actorId: ctx.personId })),
}));

function createRetro(overrides: Record<string, unknown> = {}) {
  return {
    id: "retro-1",
    org_id: "org-test-123",
    sprint_id: "sprint-1",
    team_id: "team-1",
    facilitator_id: "person-owner-123",
    notes: null,
    lead_accuracy_score: null,
    team_health_score: null,
    what_went_well: [],
    what_didnt_go_well: [],
    action_items: [],
    participants: [],
    archived_at: null,
    created_at: "2026-04-01T00:00:00Z",
    updated_at: "2026-04-01T00:00:00Z",
    ...overrides,
  };
}

describe("Retros Core", () => {
  let mock: ReturnType<typeof createMockSupabase>;

  beforeEach(() => {
    mock = createMockSupabase();
    vi.clearAllMocks();
  });

  describe("getRetrosCore()", () => {
    it("returns an empty list for member without teams", async () => {
      const result = await getRetrosCore(
        memberNoTeamCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data).toEqual([]);
    });

    it("returns all retros for org_owner", async () => {
      const retros = [createRetro({ id: "r1" }), createRetro({ id: "r2" })];
      mock.mockResult(retros);

      const result = await getRetrosCore(ownerCtx, asSupabase(mock.client));

      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data).toHaveLength(2);
      expect(mock.client.from).toHaveBeenCalledWith("sprint_retros");
    });

    it("filters by team for non-owners", async () => {
      mock.mockResult([createRetro({ team_id: "team-1" })]);

      const result = await getRetrosCore(memberCtx, asSupabase(mock.client));

      expect(result.ok).toBe(true);
      // memberCtx has teamIds: ["team-1"] — code calls .in("team_id", [...])
      expect(mock.client.in).toHaveBeenCalledWith("team_id", ["team-1"]);
    });

    it("applies limit / teamId / sprintId options", async () => {
      mock.mockResult([]);

      await getRetrosCore(ownerCtx, asSupabase(mock.client), {
        limit: 5,
        teamId: "team-2",
        sprintId: "sprint-abc",
      });

      expect(mock.client.limit).toHaveBeenCalledWith(5);
      expect(mock.client.eq).toHaveBeenCalledWith("team_id", "team-2");
      expect(mock.client.eq).toHaveBeenCalledWith("sprint_id", "sprint-abc");
    });

    it("returns an error on DB failure", async () => {
      mock.mockError("boom");

      const result = await getRetrosCore(ownerCtx, asSupabase(mock.client));

      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("Failed to fetch retros");
    });
  });

  describe("getRetroByIdCore()", () => {
    it("returns the retro when found", async () => {
      mock.mockResult(createRetro({ id: "retro-123" }));

      const result = await getRetroByIdCore(
        "retro-123",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data.id).toBe("retro-123");
    });

    it("denies access for member without teams", async () => {
      const result = await getRetroByIdCore(
        "r1",
        memberNoTeamCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toMatch(/not a member of any team/i);
    });

    it("returns a not-found error when DB query fails", async () => {
      mock.mockError("nope");

      const result = await getRetroByIdCore(
        "r1",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("Retro not found");
    });
  });

  describe("getRetroForSprintCore()", () => {
    it("returns null for member with no teams (no access)", async () => {
      const result = await getRetroForSprintCore(
        "sprint-1",
        memberNoTeamCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data).toBeNull();
    });

    it("returns the retro for owner when found", async () => {
      mock.mockResult(createRetro());

      const result = await getRetroForSprintCore(
        "sprint-1",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data).not.toBeNull();
    });

    it("returns an error on DB failure", async () => {
      mock.mockError("db down");
      const result = await getRetroForSprintCore(
        "sprint-1",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("Failed to fetch retro");
    });
  });

  describe("createRetroCore()", () => {
    it("denies members who don't belong to the team", async () => {
      const result = await createRetroCore(
        { sprint_id: "s1", team_id: "team-other" },
        memberCtx, // only in team-1
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toMatch(/don't have access/i);
    });

    it("creates a retro for the owner and returns the row", async () => {
      const retro = createRetro();
      mock.mockResult(retro);

      const result = await createRetroCore(
        { sprint_id: "sprint-1", team_id: "team-1" },
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      expect(mock.client.insert).toHaveBeenCalled();
      const insertArg = mock.client.insert.mock.calls[0]?.[0];
      // Defaults: facilitator is the actor when none given, all item arrays empty.
      expect(insertArg.facilitator_id).toBe(ownerCtx.personId);
      expect(insertArg.what_went_well).toEqual([]);
      expect(insertArg.what_didnt_go_well).toEqual([]);
      expect(insertArg.action_items).toEqual([]);
    });

    it("propagates DB error when insert fails", async () => {
      mock.mockError("duplicate key");
      const result = await createRetroCore(
        { sprint_id: "s1", team_id: "team-1" },
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
    });
  });

  describe("updateRetroCore()", () => {
    it("returns not-found when the retro doesn't exist", async () => {
      mock.mockSequence([{ data: null }]);

      const result = await updateRetroCore(
        "missing",
        { notes: "x" },
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("Retro not found");
    });

    it("denies members without team access to the existing retro", async () => {
      mock.mockSequence([{ data: createRetro({ team_id: "team-other" }) }]);

      const result = await updateRetroCore(
        "retro-1",
        { notes: "new" },
        memberCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
    });

    it("updates and returns the retro on success", async () => {
      const existing = createRetro();
      const updated = { ...existing, notes: "new notes" };
      mock.mockSequence([{ data: existing }, { data: updated }]);

      const result = await updateRetroCore(
        "retro-1",
        { notes: "new notes" },
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data.notes).toBe("new notes");
    });
  });

  describe("deleteRetroCore() — soft delete", () => {
    it("returns not-found when the retro doesn't exist", async () => {
      mock.mockSequence([{ data: null }]);

      const result = await deleteRetroCore(
        "missing",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("Retro not found");
    });

    it("denies members without access", async () => {
      mock.mockSequence([{ data: createRetro({ team_id: "team-other" }) }]);

      const result = await deleteRetroCore(
        "retro-1",
        memberCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
    });

    it("soft-deletes by setting archived_at (doesn't call .delete)", async () => {
      mock.mockSequence([{ data: createRetro() }, { data: null }]);

      const result = await deleteRetroCore(
        "retro-1",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      expect(mock.client.update).toHaveBeenCalled();
      const updateArg = mock.client.update.mock.calls[0]?.[0];
      expect(updateArg.archived_at).toBeTruthy();
      // hard-delete path should not have been used
      expect(mock.client.delete).not.toHaveBeenCalled();
    });
  });

  describe("addRetroItemCore()", () => {
    it("returns not-found when the retro doesn't exist", async () => {
      mock.mockError("nope");
      const result = await addRetroItemCore(
        "missing",
        "what_went_well",
        "Great sprint",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("Retro not found");
    });

    it("denies members without team access", async () => {
      mock.mockSequence([
        {
          data: { what_went_well: [], team_id: "team-other" },
        },
      ]);

      const result = await addRetroItemCore(
        "retro-1",
        "what_went_well",
        "item",
        memberCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
    });

    it("appends to the existing column array", async () => {
      mock.mockSequence([
        { data: { what_went_well: ["first"], team_id: "team-1" } },
        { data: null },
      ]);

      const result = await addRetroItemCore(
        "retro-1",
        "what_went_well",
        "second",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      const updateArg = mock.client.update.mock.calls[0]?.[0];
      expect(updateArg.what_went_well).toEqual(["first", "second"]);
    });
  });

  describe("removeRetroItemCore()", () => {
    it("rejects invalid index (too high)", async () => {
      mock.mockSequence([
        { data: { action_items: ["a", "b"], team_id: "team-1" } },
      ]);

      const result = await removeRetroItemCore(
        "retro-1",
        "action_items",
        5,
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("Invalid item index");
    });

    it("rejects negative index", async () => {
      mock.mockSequence([{ data: { action_items: ["a"], team_id: "team-1" } }]);

      const result = await removeRetroItemCore(
        "retro-1",
        "action_items",
        -1,
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
    });

    it("removes the item at the given index", async () => {
      mock.mockSequence([
        { data: { action_items: ["a", "b", "c"], team_id: "team-1" } },
        { data: null },
      ]);

      const result = await removeRetroItemCore(
        "retro-1",
        "action_items",
        1, // remove "b"
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      const updateArg = mock.client.update.mock.calls[0]?.[0];
      expect(updateArg.action_items).toEqual(["a", "c"]);
    });
  });

  describe("updateRetroItemCore()", () => {
    it("rejects invalid index", async () => {
      mock.mockSequence([
        { data: { what_went_well: ["one"], team_id: "team-1" } },
      ]);

      const result = await updateRetroItemCore(
        "retro-1",
        "what_went_well",
        5,
        "new",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
    });

    it("replaces the item at the given index", async () => {
      mock.mockSequence([
        {
          data: {
            what_didnt_go_well: ["original", "keep"],
            team_id: "team-1",
          },
        },
        { data: null },
      ]);

      const result = await updateRetroItemCore(
        "retro-1",
        "what_didnt_go_well",
        0,
        "updated",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      const updateArg = mock.client.update.mock.calls[0]?.[0];
      expect(updateArg.what_didnt_go_well).toEqual(["updated", "keep"]);
    });
  });

  describe("moveRetroItemCore()", () => {
    it("is a no-op when fromColumn === toColumn", async () => {
      const result = await moveRetroItemCore(
        "retro-1",
        "action_items",
        "action_items",
        0,
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
      // No fetch happened — short-circuited before the DB call.
      expect(mock.client.from).not.toHaveBeenCalled();
    });

    it("rejects invalid fromIndex", async () => {
      mock.mockSequence([
        {
          data: {
            what_went_well: ["a"],
            action_items: [],
            team_id: "team-1",
          },
        },
      ]);

      const result = await moveRetroItemCore(
        "retro-1",
        "what_went_well",
        "action_items",
        5,
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
    });

    it("moves the item between columns", async () => {
      mock.mockSequence([
        {
          data: {
            what_went_well: ["keep", "move-me"],
            action_items: ["existing"],
            team_id: "team-1",
          },
        },
        { data: null },
      ]);

      const result = await moveRetroItemCore(
        "retro-1",
        "what_went_well",
        "action_items",
        1,
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      const updateArg = mock.client.update.mock.calls[0]?.[0];
      expect(updateArg.what_went_well).toEqual(["keep"]);
      expect(updateArg.action_items).toEqual(["existing", "move-me"]);
    });
  });

  describe("updateRetroScoresCore()", () => {
    it("returns not-found when the retro doesn't exist", async () => {
      mock.mockSequence([{ data: null }]);

      const result = await updateRetroScoresCore(
        "missing",
        { lead_accuracy_score: 4 },
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
    });

    it("denies members without team access", async () => {
      mock.mockSequence([
        {
          data: {
            lead_accuracy_score: null,
            team_health_score: null,
            team_id: "team-other",
          },
        },
      ]);

      const result = await updateRetroScoresCore(
        "retro-1",
        { lead_accuracy_score: 5 },
        memberCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
    });

    it("applies the scores update", async () => {
      mock.mockSequence([
        {
          data: {
            lead_accuracy_score: null,
            team_health_score: null,
            team_id: "team-1",
          },
        },
        { data: null },
      ]);

      const result = await updateRetroScoresCore(
        "retro-1",
        { lead_accuracy_score: 5, team_health_score: 4 },
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      const updateArg = mock.client.update.mock.calls[0]?.[0];
      expect(updateArg).toEqual({
        lead_accuracy_score: 5,
        team_health_score: 4,
      });
    });
  });
});
