/**
 * Periods Core Unit Tests
 *
 * Tests for period CRUD operations and validation.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getPeriodsCore,
  getPeriodByIdCore,
  getParentPeriodsCore,
  createPeriodCore,
  updatePeriodCore,
  deletePeriodCore,
} from "../../periods";
import { createMockSupabase, asSupabase } from "../setup";
import { ownerCtx, memberCtx } from "../fixtures/contexts";

// Mock audit module
vi.mock("../../audit", () => ({
  logCreate: vi.fn(),
  logUpdate: vi.fn(),
  logDelete: vi.fn(),
  toAuditContext: vi.fn((ctx) => ({ orgId: ctx.orgId, actorId: ctx.personId })),
}));

// Helper to create period data
function createPeriod(overrides: Record<string, unknown> = {}) {
  return {
    id: "period-1",
    org_id: "org-test-123",
    name: "Q1 2026",
    type: "quarter",
    start_date: "2026-01-01",
    end_date: "2026-03-31",
    status: "active",
    goals: null,
    parent_period_id: null,
    parent_period: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...overrides,
  };
}

describe("Periods Core", () => {
  let mock: ReturnType<typeof createMockSupabase>;

  beforeEach(() => {
    mock = createMockSupabase();
    vi.clearAllMocks();
  });

  describe("getPeriodsCore()", () => {
    it("should return all periods for org", async () => {
      const periods = [
        createPeriod({ id: "period-1", name: "2026" }),
        createPeriod({ id: "period-2", name: "Q1 2026" }),
      ];
      mock.mockSequence([
        { data: periods },
        { data: [] }, // company KR counts
        { data: [] }, // team KR counts
      ]);

      const result = await getPeriodsCore(ownerCtx, asSupabase(mock.client));

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data).toHaveLength(2);
      }
    });

    it("should include KR counts", async () => {
      const periods = [createPeriod({ id: "period-1" })];
      const companyKrs = [{ period_id: "period-1" }, { period_id: "period-1" }];
      const teamKrs = [{ period_id: "period-1" }];

      mock.mockSequence([
        { data: periods },
        { data: companyKrs },
        { data: teamKrs },
      ]);

      const result = await getPeriodsCore(ownerCtx, asSupabase(mock.client));

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data[0].company_kr_count).toBe(2);
        expect(result.data[0].team_kr_count).toBe(1);
      }
    });

    it("should return empty array when no periods", async () => {
      mock.mockSequence([{ data: [] }]);

      const result = await getPeriodsCore(ownerCtx, asSupabase(mock.client));

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data).toEqual([]);
      }
    });

    it("should return error on database failure", async () => {
      mock.mockError("Connection failed");

      const result = await getPeriodsCore(ownerCtx, asSupabase(mock.client));

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toBe("Failed to fetch periods");
      }
    });
  });

  describe("getPeriodByIdCore()", () => {
    it("should return period when found", async () => {
      const period = createPeriod({ id: "period-123" });
      mock.mockResult(period);

      const result = await getPeriodByIdCore(
        "period-123",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data.id).toBe("period-123");
      }
    });

    it("should return error when not found", async () => {
      mock.mockError("Not found");

      const result = await getPeriodByIdCore(
        "nonexistent",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toBe("Period not found");
      }
    });
  });

  describe("getParentPeriodsCore()", () => {
    it("should return only annual and quarter periods", async () => {
      const periods = [
        { id: "p1", name: "2026" },
        { id: "p2", name: "Q1 2026" },
      ];
      mock.mockResult(periods);

      const result = await getParentPeriodsCore(
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      expect(mock.client.in).toHaveBeenCalledWith("type", [
        "annual",
        "quarter",
      ]);
    });

    it("should return error on failure", async () => {
      mock.mockError("Failed");

      const result = await getParentPeriodsCore(
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(false);
    });
  });

  describe("createPeriodCore()", () => {
    it("should create period with valid type", async () => {
      const period = createPeriod();
      mock.mockResult(period);

      const result = await createPeriodCore(
        { name: "Q1 2026", type: "quarter" },
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      expect(mock.client.insert).toHaveBeenCalled();
    });

    it("should reject invalid type", async () => {
      const result = await createPeriodCore(
        { name: "Bad Period", type: "invalid_type" },
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toContain("Invalid type");
      }
    });

    it("should accept all valid types", async () => {
      const validTypes = [
        "annual",
        "quarter",
        "month",
        "sprint",
        "custom",
        "ongoing",
      ];

      for (const type of validTypes) {
        const mock = createMockSupabase();
        mock.mockResult(createPeriod({ type }));

        const result = await createPeriodCore(
          { name: `${type} period`, type },
          ownerCtx,
          asSupabase(mock.client),
        );

        expect(result.ok).toBe(true);
      }
    });

    it("should set default status to active", async () => {
      const period = createPeriod({ status: "active" });
      mock.mockResult(period);

      await createPeriodCore(
        { name: "Q1 2026", type: "quarter" },
        ownerCtx,
        asSupabase(mock.client),
      );

      const insertCall = mock.client.insert.mock.calls[0][0];
      expect(insertCall.status).toBe("active");
    });

    it("should call audit log on success", async () => {
      const { logCreate } = await import("../../audit");
      const period = createPeriod();
      mock.mockResult(period);

      await createPeriodCore(
        { name: "Q1 2026", type: "quarter" },
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(logCreate).toHaveBeenCalledWith(
        "periods",
        expect.any(Object),
        expect.any(Object),
        expect.any(Object),
      );
    });
  });

  describe("updatePeriodCore()", () => {
    it("should update period fields", async () => {
      const existing = createPeriod();
      const updated = { ...existing, name: "Q1 2026 Updated" };

      mock.mockSequence([{ data: existing }, { data: updated }]);

      const result = await updatePeriodCore(
        "period-1",
        { name: "Q1 2026 Updated" },
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
    });

    it("should reject invalid type on update", async () => {
      const existing = createPeriod();
      mock.mockResult(existing);

      const result = await updatePeriodCore(
        "period-1",
        { type: "invalid" },
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toContain("Invalid type");
      }
    });

    it("should return error when not found", async () => {
      mock.mockError("Not found");

      const result = await updatePeriodCore(
        "nonexistent",
        { name: "Updated" },
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toBe("Period not found");
      }
    });

    it("should call audit log on success", async () => {
      const { logUpdate } = await import("../../audit");
      const existing = createPeriod();
      const updated = { ...existing, name: "Updated" };

      mock.mockSequence([{ data: existing }, { data: updated }]);

      await updatePeriodCore(
        "period-1",
        { name: "Updated" },
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(logUpdate).toHaveBeenCalled();
    });
  });

  describe("deletePeriodCore()", () => {
    it("should delete period successfully", async () => {
      const period = createPeriod();

      mock.mockSequence([{ data: period }, { data: null }]);

      const result = await deletePeriodCore(
        "period-1",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      // deletePeriodCore is a soft delete — it sets archived_at via .update()
      // rather than calling .delete(), so assert on the update call instead.
      expect(mock.client.update).toHaveBeenCalled();
      const updateArg = mock.client.update.mock.calls[0]?.[0];
      expect(updateArg?.archived_at).toBeTruthy();
    });

    it("should return error when not found", async () => {
      mock.mockError("Not found");

      const result = await deletePeriodCore(
        "nonexistent",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toBe("Period not found");
      }
    });

    it("should call audit log on success", async () => {
      const { logDelete } = await import("../../audit");
      const period = createPeriod();

      mock.mockSequence([{ data: period }, { data: null }]);

      await deletePeriodCore("period-1", ownerCtx, asSupabase(mock.client));

      expect(logDelete).toHaveBeenCalledWith(
        "periods",
        expect.any(Object),
        expect.any(Object),
        expect.any(Object),
      );
    });
  });
});
