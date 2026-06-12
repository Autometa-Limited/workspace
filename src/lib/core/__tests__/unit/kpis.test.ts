import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getKpisCore,
  getKpiByIdCore,
  createKpiCore,
  updateKpiCore,
  deleteKpiCore,
  createMeasurementCore,
  deleteMeasurementCore,
  updateMeasurementCore,
  getKpiMeasurementsAggregatedCore,
} from "../../kpis";
import { createMockSupabase, asSupabase } from "../setup";
import { ownerCtx, memberCtx, memberNoTeamCtx } from "../fixtures/contexts";

vi.mock("../../audit", () => ({
  logCreate: vi.fn(),
  logUpdate: vi.fn(),
  logDelete: vi.fn(),
  toAuditContext: vi.fn((ctx) => ({ orgId: ctx.orgId, actorId: ctx.personId })),
}));

function createKpi(overrides: Record<string, unknown> = {}) {
  return {
    id: "kpi-1",
    org_id: "org-test-123",
    name: "Revenue",
    description: null,
    team_id: "team-1",
    owner_id: null,
    target_value: 100,
    unit: "USD",
    frequency: "weekly",
    direction: "higher_is_better",
    source: "manual",
    is_active: true,
    archived_at: null,
    team: { id: "team-1", name: "Sales" },
    owner: null,
    created_at: "2026-04-01T00:00:00Z",
    updated_at: "2026-04-01T00:00:00Z",
    ...overrides,
  };
}

function createMeasurement(overrides: Record<string, unknown> = {}) {
  return {
    id: "m-1",
    kpi_id: "kpi-1",
    value: 42,
    date: "2026-04-20",
    notes: null,
    recorded_by: "person-owner-123",
    source: "manual",
    archived_at: null,
    created_at: "2026-04-20T00:00:00Z",
    ...overrides,
  };
}

describe("KPIs Core", () => {
  let mock: ReturnType<typeof createMockSupabase>;

  beforeEach(() => {
    mock = createMockSupabase();
    vi.clearAllMocks();
  });

  describe("getKpisCore()", () => {
    it("returns all KPIs for org_owner with latest measurements mapped", async () => {
      mock.mockSequence([
        { data: [createKpi({ id: "k1" }), createKpi({ id: "k2" })] },
        {
          data: [
            createMeasurement({ id: "m1", kpi_id: "k1", value: 10 }),
            createMeasurement({ id: "m2", kpi_id: "k1", value: 5 }),
            createMeasurement({ id: "m3", kpi_id: "k2", value: 8 }),
          ],
        },
      ]);

      const result = await getKpisCore(ownerCtx, asSupabase(mock.client));

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data).toHaveLength(2);
        expect(result.data[0]!.latest_measurement?.value).toBe(10);
        expect(result.data[1]!.latest_measurement?.value).toBe(8);
      }
      expect(mock.client.from).toHaveBeenCalledWith("kpis");
    });

    it("returns an error when the KPI query fails", async () => {
      mock.mockError("db down");

      const result = await getKpisCore(ownerCtx, asSupabase(mock.client));

      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("Failed to fetch KPIs");
    });

    it("returns an empty list when no KPIs exist", async () => {
      mock.mockResult([]);
      const result = await getKpisCore(ownerCtx, asSupabase(mock.client));
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data).toEqual([]);
    });

    it("filters by team OR owner for non-owner members", async () => {
      mock.mockSequence([
        { data: [createKpi({ id: "k1" })] },
        { data: [createMeasurement({ id: "m1", kpi_id: "k1" })] },
      ]);

      const result = await getKpisCore(memberCtx, asSupabase(mock.client));

      expect(result.ok).toBe(true);
      expect(mock.client.or).toHaveBeenCalledWith(
        expect.stringContaining("team_id.in.(team-1)"),
      );
    });

    it("falls back to owner-only query when member has no teams", async () => {
      mock.mockSequence([{ data: [] }, { data: [] }]);

      const result = await getKpisCore(
        memberNoTeamCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      const eqCalls = mock.client.eq.mock.calls;
      const ownerEqCall = eqCalls.find(
        (c) => c[0] === "owner_id" && c[1] === memberNoTeamCtx.personId,
      );
      expect(ownerEqCall).toBeDefined();
    });
  });

  describe("getKpiByIdCore()", () => {
    it("returns the KPI with measurements for org_owner", async () => {
      mock.mockSequence([
        { data: createKpi() },
        {
          data: [
            createMeasurement({ id: "m1", value: 10 }),
            createMeasurement({ id: "m2", value: 5 }),
          ],
        },
      ]);

      const result = await getKpiByIdCore(
        "kpi-1",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data.measurements).toHaveLength(2);
        expect(result.data.latest_measurement?.value).toBe(10);
      }
    });

    it("returns 'KPI not found' on query error", async () => {
      mock.mockError("missing");
      const result = await getKpiByIdCore(
        "kpi-x",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("KPI not found");
    });

    it("denies access when member is not on the KPI's team", async () => {
      mock.mockResult(createKpi({ team_id: "team-other" }));

      const result = await getKpiByIdCore(
        "kpi-1",
        memberCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok)
        expect(result.error).toBe("You don't have access to this KPI");
    });
  });

  describe("createKpiCore()", () => {
    it("creates a KPI with default frequency/direction/source", async () => {
      mock.mockResult(createKpi({ id: "new-kpi" }));

      const result = await createKpiCore(
        { name: "New", target_value: 100 },
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      expect(mock.client.from).toHaveBeenCalledWith("kpis");
    });

    it("denies create when member lacks team access", async () => {
      const result = await createKpiCore(
        { name: "Locked", target_value: 100, team_id: "team-other" },
        memberCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok)
        expect(result.error).toBe(
          "You don't have access to create KPIs for this team",
        );
    });

    it("returns the DB error message on insert failure", async () => {
      mock.mockError("duplicate");
      const result = await createKpiCore(
        { name: "X", target_value: 1 },
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("duplicate");
    });
  });

  describe("updateKpiCore()", () => {
    it("updates and returns 'KPI not found' when missing", async () => {
      mock.mockResult(null);
      const result = await updateKpiCore(
        "ghost",
        { name: "X" },
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("KPI not found");
    });

    it("denies update when member lacks access to the existing KPI's team", async () => {
      mock.mockResult(createKpi({ team_id: "team-other" }));
      const result = await updateKpiCore(
        "kpi-1",
        { name: "X" },
        memberCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok)
        expect(result.error).toBe("You don't have access to update this KPI");
    });

    it("denies move to a team the member can't access", async () => {
      mock.mockResult(createKpi({ team_id: "team-1" }));
      const result = await updateKpiCore(
        "kpi-1",
        { team_id: "team-other" },
        memberCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok)
        expect(result.error).toBe(
          "You don't have access to move KPI to this team",
        );
    });

    it("strips undefined fields from the update payload", async () => {
      mock.mockSequence([
        { data: createKpi() },
        { data: createKpi({ name: "Renamed" }) },
      ]);

      const result = await updateKpiCore(
        "kpi-1",
        { name: "Renamed", description: undefined },
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      const updateCall = mock.client.update.mock.calls[0]![0] as Record<
        string,
        unknown
      >;
      expect(updateCall).toHaveProperty("name", "Renamed");
      expect(updateCall).not.toHaveProperty("description");
    });

    it("returns the DB error message on update failure", async () => {
      mock.mockSequence([
        { data: createKpi() },
        { error: { message: "boom" } },
      ]);

      const result = await updateKpiCore(
        "kpi-1",
        { name: "X" },
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("boom");
    });
  });

  describe("deleteKpiCore()", () => {
    it("returns 'KPI not found' when missing", async () => {
      mock.mockResult(null);
      const result = await deleteKpiCore(
        "ghost",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("KPI not found");
    });

    it("denies delete when member lacks team access", async () => {
      mock.mockResult(createKpi({ team_id: "team-other" }));
      const result = await deleteKpiCore(
        "kpi-1",
        memberCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok)
        expect(result.error).toBe("You don't have access to delete this KPI");
    });

    it("archives KPI + measurements on success", async () => {
      mock.mockSequence([
        { data: createKpi() },
        { data: null }, // archive measurements
        { data: null }, // archive KPI itself, no error
      ]);
      const result = await deleteKpiCore(
        "kpi-1",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
      expect(mock.client.from).toHaveBeenCalledWith("kpi_measurements");
      expect(mock.client.from).toHaveBeenCalledWith("kpis");
    });

    it("returns the archive error message on failure", async () => {
      mock.mockSequence([
        { data: createKpi() },
        { data: null },
        { error: { message: "archive failed" } },
      ]);
      const result = await deleteKpiCore(
        "kpi-1",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("archive failed");
    });
  });

  describe("createMeasurementCore()", () => {
    it("returns 'KPI not found' when KPI doesn't exist in org", async () => {
      mock.mockResult(null);
      const result = await createMeasurementCore(
        { kpi_id: "ghost", value: 10 },
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("KPI not found");
    });

    it("denies record when member lacks team access and isn't the KPI owner", async () => {
      mock.mockResult({
        id: "kpi-1",
        team_id: "team-other",
        owner_id: "someone-else",
      });
      const result = await createMeasurementCore(
        { kpi_id: "kpi-1", value: 10 },
        memberNoTeamCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok)
        expect(result.error).toBe(
          "You don't have access to record measurements for this KPI",
        );
    });

    it("uses today's date when input.date is omitted", async () => {
      mock.mockSequence([
        { data: { id: "kpi-1", team_id: "team-1", owner_id: null } },
        { data: createMeasurement() },
      ]);
      const result = await createMeasurementCore(
        { kpi_id: "kpi-1", value: 10 },
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);

      const insertCall = mock.client.insert.mock.calls[0]![0] as {
        date: string;
      };
      expect(insertCall.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });

    it("allows the KPI owner to record even without team access", async () => {
      mock.mockSequence([
        {
          data: {
            id: "kpi-1",
            team_id: "team-other",
            owner_id: memberNoTeamCtx.personId,
          },
        },
        { data: createMeasurement() },
      ]);
      const result = await createMeasurementCore(
        { kpi_id: "kpi-1", value: 10 },
        memberNoTeamCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
    });

    it("returns the DB error message on insert failure", async () => {
      mock.mockSequence([
        { data: { id: "kpi-1", team_id: null, owner_id: null } },
        { error: { message: "constraint" } },
      ]);
      const result = await createMeasurementCore(
        { kpi_id: "kpi-1", value: 10 },
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("constraint");
    });
  });

  describe("deleteMeasurementCore()", () => {
    it("returns 'Measurement not found' when missing", async () => {
      mock.mockResult(null);
      const result = await deleteMeasurementCore(
        "ghost",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("Measurement not found");
    });

    it("returns 'Not authorized' when KPI doesn't belong to this org", async () => {
      mock.mockSequence([
        { data: createMeasurement() },
        { data: null }, // KPI lookup misses
      ]);
      const result = await deleteMeasurementCore(
        "m-1",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("Not authorized");
    });

    it("denies delete when member lacks team access", async () => {
      mock.mockSequence([
        { data: createMeasurement() },
        { data: { id: "kpi-1", team_id: "team-other" } },
      ]);
      const result = await deleteMeasurementCore(
        "m-1",
        memberCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok)
        expect(result.error).toBe(
          "You don't have access to delete measurements for this KPI",
        );
    });

    it("archives the measurement on success", async () => {
      mock.mockSequence([
        { data: createMeasurement() },
        { data: { id: "kpi-1", team_id: "team-1" } },
        { data: null },
      ]);
      const result = await deleteMeasurementCore(
        "m-1",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
    });

    it("returns the DB error message on archive failure", async () => {
      mock.mockSequence([
        { data: createMeasurement() },
        { data: { id: "kpi-1", team_id: null } },
        { error: { message: "boom" } },
      ]);
      const result = await deleteMeasurementCore(
        "m-1",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("boom");
    });
  });

  describe("updateMeasurementCore()", () => {
    it("returns 'Measurement not found' when missing", async () => {
      mock.mockResult(null);
      const result = await updateMeasurementCore(
        "ghost",
        { value: 10 },
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("Measurement not found");
    });

    it("returns 'Not authorized' when KPI lookup fails", async () => {
      mock.mockSequence([{ data: createMeasurement() }, { data: null }]);
      const result = await updateMeasurementCore(
        "m-1",
        { value: 10 },
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("Not authorized");
    });

    it("denies update when member lacks team access and isn't KPI owner", async () => {
      mock.mockSequence([
        { data: createMeasurement() },
        { data: { id: "kpi-1", team_id: "team-other", owner_id: "someone" } },
      ]);
      const result = await updateMeasurementCore(
        "m-1",
        { value: 10 },
        memberNoTeamCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok)
        expect(result.error).toBe(
          "You don't have access to update measurements for this KPI",
        );
    });

    it("returns 'No fields to update' when input is empty", async () => {
      mock.mockSequence([
        { data: createMeasurement() },
        { data: { id: "kpi-1", team_id: null, owner_id: null } },
      ]);
      const result = await updateMeasurementCore(
        "m-1",
        {},
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("No fields to update");
    });

    it("updates value/date/notes when provided", async () => {
      mock.mockSequence([
        { data: createMeasurement() },
        { data: { id: "kpi-1", team_id: null, owner_id: null } },
        { data: createMeasurement({ value: 99 }) },
      ]);
      const result = await updateMeasurementCore(
        "m-1",
        { value: 99, date: "2026-04-25", notes: "good" },
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
      const patch = mock.client.update.mock.calls[0]![0] as Record<
        string,
        unknown
      >;
      expect(patch).toEqual({ value: 99, date: "2026-04-25", notes: "good" });
    });

    it("returns the DB error message on update failure", async () => {
      mock.mockSequence([
        { data: createMeasurement() },
        { data: { id: "kpi-1", team_id: null, owner_id: null } },
        { error: { message: "fail" } },
      ]);
      const result = await updateMeasurementCore(
        "m-1",
        { value: 10 },
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("fail");
    });
  });

  describe("getKpiMeasurementsAggregatedCore()", () => {
    it("returns 'KPI not found' when KPI doesn't exist", async () => {
      mock.mockResult(null);
      const result = await getKpiMeasurementsAggregatedCore(
        "ghost",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("KPI not found");
    });

    it("returns DB error when measurements query fails", async () => {
      mock.mockSequence([
        { data: { id: "kpi-1" } },
        { error: { message: "boom" } },
      ]);
      const result = await getKpiMeasurementsAggregatedCore(
        "kpi-1",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("Failed to fetch measurements");
    });

    it("aggregates contributions by date, summing values", async () => {
      mock.mockSequence([
        { data: { id: "kpi-1" } },
        {
          data: [
            {
              id: "m1",
              kpi_id: "kpi-1",
              date: "2026-04-20",
              value: 10,
              notes: null,
              recorded_by: "p1",
              recorder: { id: "p1", name: "Adil" },
              created_at: "2026-04-20T10:00:00Z",
            },
            {
              id: "m2",
              kpi_id: "kpi-1",
              date: "2026-04-20",
              value: 15,
              notes: null,
              recorded_by: "p2",
              recorder: [{ id: "p2", name: "Maryam" }],
              created_at: "2026-04-20T11:00:00Z",
            },
            {
              id: "m3",
              kpi_id: "kpi-1",
              date: "2026-04-19",
              value: 5,
              notes: null,
              recorded_by: "p1",
              recorder: null,
              created_at: "2026-04-19T10:00:00Z",
            },
          ],
        },
      ]);

      const result = await getKpiMeasurementsAggregatedCore(
        "kpi-1",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      if (result.ok) {
        const day20 = result.data.find((d) => d.date === "2026-04-20")!;
        const day19 = result.data.find((d) => d.date === "2026-04-19")!;
        expect(day20.total_value).toBe(25);
        expect(day20.contributor_count).toBe(2);
        expect(day19.total_value).toBe(5);
        expect(day19.contributions[0]!.recorder).toBeNull();
      }
    });

    it("respects the limit parameter", async () => {
      mock.mockSequence([
        { data: { id: "kpi-1" } },
        {
          data: Array.from({ length: 5 }, (_, i) => ({
            id: `m${i}`,
            kpi_id: "kpi-1",
            date: `2026-04-${10 + i}`,
            value: i,
            notes: null,
            recorded_by: "p1",
            recorder: null,
            created_at: `2026-04-${10 + i}T00:00:00Z`,
          })),
        },
      ]);

      const result = await getKpiMeasurementsAggregatedCore(
        "kpi-1",
        ownerCtx,
        asSupabase(mock.client),
        2,
      );

      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data).toHaveLength(2);
    });
  });
});
