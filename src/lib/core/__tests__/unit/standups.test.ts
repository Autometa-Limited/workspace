/**
 * Standups Core Unit Tests
 *
 * Covers CRUD, teammate-visibility filtering, duplicate-date guard,
 * and the KPI measurement junction helpers.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getStandupsCore,
  getStandupsByDateCore,
  getMyStandupCore,
  createStandupCore,
  updateStandupCore,
  updateMyStandupCore,
  deleteStandupCore,
  deleteMyStandupCore,
  getStandupDatesCore,
  linkKpiMeasurementToStandupCore,
  getStandupKpiMeasurementsCore,
  unlinkKpiMeasurementFromStandupCore,
} from "../../standups";
import { createMockSupabase, asSupabase } from "../setup";
import {
  ownerCtx,
  memberCtx,
  memberNoTeamCtx,
  anonymousCtx,
} from "../fixtures/contexts";

vi.mock("../../audit", () => ({
  logCreate: vi.fn(),
  logUpdate: vi.fn(),
  logDelete: vi.fn(),
  toAuditContext: vi.fn((ctx) => ({ orgId: ctx.orgId, actorId: ctx.personId })),
}));

function createStandup(overrides: Record<string, unknown> = {}) {
  return {
    id: "standup-1",
    org_id: "org-test-123",
    person_id: "person-owner-123",
    date: "2026-04-24",
    yesterday: "Wrote tests",
    today: "More tests",
    notes: null,
    mood: 4,
    archived_at: null,
    submitted_at: "2026-04-24T10:00:00Z",
    created_at: "2026-04-24T10:00:00Z",
    updated_at: "2026-04-24T10:00:00Z",
    person: { id: "person-owner-123", name: "Adil", avatar_url: null },
    standup_tasks: [],
    standup_kpi_measurements: [],
    ...overrides,
  };
}

describe("Standups Core", () => {
  let mock: ReturnType<typeof createMockSupabase>;

  beforeEach(() => {
    mock = createMockSupabase();
    vi.clearAllMocks();
  });

  describe("getStandupsCore()", () => {
    it("returns all standups for org_owner", async () => {
      mock.mockResult([
        createStandup({ id: "s1" }),
        createStandup({ id: "s2" }),
      ]);

      const result = await getStandupsCore(ownerCtx, asSupabase(mock.client));

      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data).toHaveLength(2);
      expect(mock.client.from).toHaveBeenCalledWith("standups");
    });

    it("returns empty when member has no teammates", async () => {
      // memberNoTeamCtx has teamIds=[] and personId set — getTeammatePersonIds
      // returns just [personId], but then the standup query returns nothing.
      // Intercept by returning empty teammates list first.
      mock.mockSequence([
        { data: [] }, // person_teams lookup returns no teammates
      ]);

      const result = await getStandupsCore(memberCtx, asSupabase(mock.client));

      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data).toEqual([]);
    });

    it("applies limit / personId / date / since filters", async () => {
      mock.mockResult([createStandup()]);

      await getStandupsCore(ownerCtx, asSupabase(mock.client), {
        limit: 10,
        personId: "person-1",
        date: "2026-04-24",
        since: "2026-04-01",
      });

      expect(mock.client.limit).toHaveBeenCalledWith(10);
      expect(mock.client.eq).toHaveBeenCalledWith("person_id", "person-1");
      expect(mock.client.eq).toHaveBeenCalledWith("date", "2026-04-24");
      expect(mock.client.gte).toHaveBeenCalledWith("date", "2026-04-01");
    });

    it("returns error on DB failure", async () => {
      mock.mockError("db down");

      const result = await getStandupsCore(ownerCtx, asSupabase(mock.client));

      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("Failed to fetch standups");
    });
  });

  describe("getStandupsByDateCore()", () => {
    it("returns standups for the given date", async () => {
      const standups = [createStandup({ date: "2026-04-24" })];
      mock.mockResult(standups);

      const result = await getStandupsByDateCore(
        "2026-04-24",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data).toHaveLength(1);
      expect(mock.client.eq).toHaveBeenCalledWith("date", "2026-04-24");
    });

    it("returns error on DB failure", async () => {
      mock.mockError("boom");

      const result = await getStandupsByDateCore(
        "2026-04-24",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
    });
  });

  describe("getMyStandupCore()", () => {
    it("rejects when ctx has no personId", async () => {
      const result = await getMyStandupCore(
        anonymousCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toMatch(/person id/i);
    });

    it("returns null when the user has no standup for the date", async () => {
      mock.mockResult(null);

      const result = await getMyStandupCore(
        ownerCtx,
        asSupabase(mock.client),
        "2026-04-24",
      );

      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data).toBeNull();
    });

    it("defaults to today when no date is passed", async () => {
      mock.mockResult(createStandup());

      const result = await getMyStandupCore(ownerCtx, asSupabase(mock.client));

      expect(result.ok).toBe(true);
      // the .eq("date", ...) call uses today's ISO date — just verify the
      // key was used (we don't need the exact value, only that the filter
      // ran).
      const dateCalls = mock.client.eq.mock.calls.filter(
        (c: unknown[]) => c[0] === "date",
      );
      expect(dateCalls.length).toBeGreaterThan(0);
    });

    it("returns error when DB query fails", async () => {
      mock.mockError("timeout");

      const result = await getMyStandupCore(
        ownerCtx,
        asSupabase(mock.client),
        "2026-04-24",
      );

      expect(result.ok).toBe(false);
    });
  });

  describe("createStandupCore()", () => {
    it("rejects when ctx has no personId", async () => {
      const result = await createStandupCore(
        {},
        anonymousCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
    });

    it("rejects creating a duplicate standup for the same date", async () => {
      mock.mockSequence([
        { data: { id: "existing" } }, // existing standup lookup
      ]);

      const result = await createStandupCore(
        { date: "2026-04-24" },
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toMatch(/already exists/i);
    });

    it("creates a standup and returns it on success", async () => {
      mock.mockSequence([
        { data: null }, // no existing
        { data: createStandup() }, // insert
        { data: { is_on_leave: false } }, // person lookup for auto-clear
      ]);

      const result = await createStandupCore(
        { date: "2026-04-24", mood: 5 },
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      const insertArg = mock.client.insert.mock.calls[0]?.[0];
      expect(insertArg.person_id).toBe(ownerCtx.personId);
      expect(insertArg.date).toBe("2026-04-24");
    });

    it("auto-clears is_on_leave when the person is marked on leave", async () => {
      mock.mockSequence([
        { data: null }, // no existing standup
        { data: createStandup() }, // insert
        { data: { is_on_leave: true } }, // person is on leave
        { data: null }, // leave-clear update
      ]);

      const result = await createStandupCore(
        { date: "2026-04-24" },
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      // Expect an update call with is_on_leave: false somewhere in the
      // sequence (order: insert standup → update person).
      const updateCalls = mock.client.update.mock.calls.map((c) => c[0]);
      expect(updateCalls).toContainEqual({ is_on_leave: false });
    });
  });

  describe("updateStandupCore()", () => {
    it("propagates DB error when update fails", async () => {
      mock.mockSequence([
        { data: createStandup() },
        { error: { message: "Write failed", code: "ERROR" } },
      ]);

      const result = await updateStandupCore(
        "standup-1",
        { mood: 3 },
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(false);
    });

    it("returns the updated standup on success", async () => {
      const existing = createStandup();
      const updated = { ...existing, mood: 3 };
      mock.mockSequence([{ data: existing }, { data: updated }]);

      const result = await updateStandupCore(
        "standup-1",
        { mood: 3 },
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data.mood).toBe(3);
    });
  });

  describe("updateMyStandupCore()", () => {
    it("rejects when ctx has no personId", async () => {
      const result = await updateMyStandupCore(
        { mood: 2 },
        anonymousCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
    });

    it("updates the user's standup for the given date", async () => {
      mock.mockSequence([
        { data: createStandup() }, // existing lookup
        { data: createStandup({ mood: 2 }) }, // update result
      ]);

      const result = await updateMyStandupCore(
        { mood: 2 },
        ownerCtx,
        asSupabase(mock.client),
        "2026-04-24",
      );

      expect(result.ok).toBe(true);
    });
  });

  describe("deleteStandupCore() — soft delete", () => {
    it("soft-deletes via archived_at", async () => {
      mock.mockSequence([{ data: createStandup() }, { data: null }]);

      const result = await deleteStandupCore(
        "standup-1",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      const updateArg = mock.client.update.mock.calls[0]?.[0];
      expect(updateArg.archived_at).toBeTruthy();
      expect(mock.client.delete).not.toHaveBeenCalled();
    });

    it("propagates DB error on archive failure", async () => {
      mock.mockSequence([
        { data: createStandup() },
        { error: { message: "Write failed", code: "ERROR" } },
      ]);

      const result = await deleteStandupCore(
        "standup-1",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(false);
    });
  });

  describe("deleteMyStandupCore()", () => {
    it("rejects when ctx has no personId", async () => {
      const result = await deleteMyStandupCore(
        anonymousCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
    });

    it("soft-deletes the user's standup for the given date", async () => {
      mock.mockSequence([{ data: createStandup() }, { data: null }]);

      const result = await deleteMyStandupCore(
        ownerCtx,
        asSupabase(mock.client),
        "2026-04-24",
      );

      expect(result.ok).toBe(true);
      expect(mock.client.delete).not.toHaveBeenCalled();
    });
  });

  describe("getStandupDatesCore()", () => {
    it("returns unique dates", async () => {
      mock.mockResult([
        { date: "2026-04-24" },
        { date: "2026-04-24" },
        { date: "2026-04-23" },
      ]);

      const result = await getStandupDatesCore(
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      if (result.ok)
        expect(result.data.sort()).toEqual(["2026-04-23", "2026-04-24"]);
    });

    it("applies the given limit (default 30 otherwise)", async () => {
      mock.mockResult([]);

      await getStandupDatesCore(ownerCtx, asSupabase(mock.client), 5);

      expect(mock.client.limit).toHaveBeenCalledWith(5);
    });

    it("returns error on DB failure", async () => {
      mock.mockError("boom");

      const result = await getStandupDatesCore(
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
    });
  });

  describe("KPI measurement junction helpers", () => {
    it("linkKpiMeasurementToStandupCore inserts a junction row", async () => {
      mock.mockResult({
        id: "link-1",
        standup_id: "s1",
        kpi_measurement_id: "m1",
      });

      const result = await linkKpiMeasurementToStandupCore(
        "s1",
        "m1",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      const insertArg = mock.client.insert.mock.calls[0]?.[0];
      expect(insertArg).toEqual({
        standup_id: "s1",
        kpi_measurement_id: "m1",
      });
    });

    it("linkKpiMeasurementToStandupCore returns error on insert failure", async () => {
      mock.mockError("duplicate");

      const result = await linkKpiMeasurementToStandupCore(
        "s1",
        "m1",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
    });

    it("getStandupKpiMeasurementsCore flattens join results and drops rows with no measurement", async () => {
      mock.mockResult([
        {
          id: "link-1",
          kpi_measurement_id: "m1",
          measurement: {
            id: "m1",
            value: 10,
            notes: "good",
            date: "2026-04-24",
            kpi: { id: "k1", name: "Happiness", unit: null, target_value: 5 },
          },
        },
        {
          id: "link-2",
          kpi_measurement_id: "m2",
          measurement: null, // should be filtered out
        },
      ]);

      const result = await getStandupKpiMeasurementsCore(
        "s1",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data).toHaveLength(1);
        expect(result.data[0].measurement.value).toBe(10);
        expect(result.data[0].kpi.name).toBe("Happiness");
      }
    });

    it("getStandupKpiMeasurementsCore handles array-shaped joins (newer Supabase clients)", async () => {
      mock.mockResult([
        {
          id: "link-1",
          kpi_measurement_id: "m1",
          measurement: [
            {
              id: "m1",
              value: 10,
              notes: null,
              date: "2026-04-24",
              kpi: [
                {
                  id: "k1",
                  name: "Happiness",
                  unit: null,
                  target_value: 5,
                },
              ],
            },
          ],
        },
      ]);

      const result = await getStandupKpiMeasurementsCore(
        "s1",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data[0].kpi.name).toBe("Happiness");
    });

    it("getStandupKpiMeasurementsCore returns error on DB failure", async () => {
      mock.mockError("timeout");

      const result = await getStandupKpiMeasurementsCore(
        "s1",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
    });

    it("unlinkKpiMeasurementFromStandupCore hard-deletes the junction row", async () => {
      mock.mockResult(null);

      const result = await unlinkKpiMeasurementFromStandupCore(
        "link-1",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      expect(mock.client.delete).toHaveBeenCalled();
    });

    it("unlinkKpiMeasurementFromStandupCore propagates DB error", async () => {
      mock.mockError("fk");

      const result = await unlinkKpiMeasurementFromStandupCore(
        "link-1",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
    });
  });
});
