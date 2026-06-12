/**
 * Periods Integration Tests
 *
 * Tests period operations against a real local Supabase database.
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
  TEST_ORG_ID,
  uniqueId,
} from "../integration-setup";
import {
  getPeriodsCore,
  getPeriodByIdCore,
  getParentPeriodsCore,
  createPeriodCore,
  updatePeriodCore,
  deletePeriodCore,
} from "../../periods";
import type { SupabaseClient } from "@supabase/supabase-js";

const describeIntegration = isLocalSupabaseRunning() ? describe : describe.skip;

describeIntegration("Periods Integration", () => {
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
    it("should create and retrieve a period", async () => {
      const name = `Period ${uniqueId()}`;

      const createResult = await createPeriodCore(
        {
          name,
          type: "quarter",
          start_date: "2026-01-01",
          end_date: "2026-03-31",
          goals: "Launch new feature",
        },
        testOwnerCtx,
        supabase,
      );

      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      expect(createResult.data.name).toBe(name);
      expect(createResult.data.type).toBe("quarter");
      expect(createResult.data.status).toBe("active");
      expect(createResult.data.org_id).toBe(TEST_ORG_ID);

      const getResult = await getPeriodByIdCore(
        createResult.data.id,
        testOwnerCtx,
        supabase,
      );
      expect(getResult.ok).toBe(true);
      if (!getResult.ok) return;

      expect(getResult.data.id).toBe(createResult.data.id);
      expect(getResult.data.name).toBe(name);
    });

    it("should default status to active when not provided", async () => {
      const result = await createPeriodCore(
        { name: "Status Default Test", type: "month" },
        testOwnerCtx,
        supabase,
      );

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data.status).toBe("active");
    });

    it("should update period fields", async () => {
      const createResult = await createPeriodCore(
        { name: "Original Name", type: "month" },
        testOwnerCtx,
        supabase,
      );
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      const updateResult = await updatePeriodCore(
        createResult.data.id,
        {
          name: "Updated Name",
          goals: "New goals here",
          status: "completed",
        },
        testOwnerCtx,
        supabase,
      );

      expect(updateResult.ok).toBe(true);
      if (!updateResult.ok) return;

      expect(updateResult.data.name).toBe("Updated Name");
      expect(updateResult.data.goals).toBe("New goals here");
      expect(updateResult.data.status).toBe("completed");
    });

    it("should soft delete a period via archived_at", async () => {
      const createResult = await createPeriodCore(
        { name: "Delete Test Period", type: "custom" },
        testOwnerCtx,
        supabase,
      );
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      const deleteResult = await deletePeriodCore(
        createResult.data.id,
        testOwnerCtx,
        supabase,
      );
      expect(deleteResult.ok).toBe(true);

      const { data: row } = await supabase
        .from("periods")
        .select("archived_at")
        .eq("id", createResult.data.id)
        .single();

      expect(row?.archived_at).not.toBeNull();
    });

    it("should exclude archived periods from list queries", async () => {
      const created = await createPeriodCore(
        { name: "Will Be Archived", type: "month" },
        testOwnerCtx,
        supabase,
      );
      expect(created.ok).toBe(true);
      if (!created.ok) return;

      await deletePeriodCore(created.data.id, testOwnerCtx, supabase);

      const listResult = await getPeriodsCore(testOwnerCtx, supabase);
      expect(listResult.ok).toBe(true);
      if (!listResult.ok) return;

      expect(
        listResult.data.find((p) => p.id === created.data.id),
      ).toBeUndefined();
    });

    it("should not find an archived period via getPeriodByIdCore", async () => {
      const created = await createPeriodCore(
        { name: "Archived Lookup", type: "month" },
        testOwnerCtx,
        supabase,
      );
      expect(created.ok).toBe(true);
      if (!created.ok) return;

      await deletePeriodCore(created.data.id, testOwnerCtx, supabase);

      const result = await getPeriodByIdCore(
        created.data.id,
        testOwnerCtx,
        supabase,
      );
      expect(result.ok).toBe(false);
    });
  });

  describe("Validation", () => {
    it("should reject invalid period type on create", async () => {
      const result = await createPeriodCore(
        { name: "Invalid Type", type: "decade" },
        testOwnerCtx,
        supabase,
      );

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toContain("Invalid type");
      }
    });

    it("should reject invalid period type on update", async () => {
      const created = await createPeriodCore(
        { name: "Type Validate Update", type: "month" },
        testOwnerCtx,
        supabase,
      );
      expect(created.ok).toBe(true);
      if (!created.ok) return;

      const result = await updatePeriodCore(
        created.data.id,
        { type: "decade" },
        testOwnerCtx,
        supabase,
      );

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toContain("Invalid type");
      }
    });

    it("should accept all valid period types", async () => {
      const validTypes = [
        "annual",
        "quarter",
        "month",
        "sprint",
        "custom",
        "ongoing",
      ];

      for (const type of validTypes) {
        const result = await createPeriodCore(
          { name: `Type ${type} ${uniqueId()}`, type },
          testOwnerCtx,
          supabase,
        );
        expect(result.ok, `type=${type} should be accepted`).toBe(true);
      }
    });
  });

  describe("Parent Periods", () => {
    it("should only return annual and quarter periods as parent options", async () => {
      await createPeriodCore(
        { name: "Annual 2026", type: "annual", start_date: "2026-01-01" },
        testOwnerCtx,
        supabase,
      );
      await createPeriodCore(
        { name: "Q1 2026", type: "quarter", start_date: "2026-01-01" },
        testOwnerCtx,
        supabase,
      );
      await createPeriodCore(
        { name: "Jan 2026", type: "month", start_date: "2026-01-01" },
        testOwnerCtx,
        supabase,
      );

      const result = await getParentPeriodsCore(testOwnerCtx, supabase);
      expect(result.ok).toBe(true);
      if (!result.ok) return;

      const names = result.data.map((p) => p.name);
      expect(names).toContain("Annual 2026");
      expect(names).toContain("Q1 2026");
      expect(names).not.toContain("Jan 2026");
    });

    it("should support nesting: quarter inside annual", async () => {
      const annual = await createPeriodCore(
        { name: "Annual Parent", type: "annual" },
        testOwnerCtx,
        supabase,
      );
      expect(annual.ok).toBe(true);
      if (!annual.ok) return;

      const quarter = await createPeriodCore(
        {
          name: "Quarter Child",
          type: "quarter",
          parent_period_id: annual.data.id,
        },
        testOwnerCtx,
        supabase,
      );
      expect(quarter.ok).toBe(true);
      if (!quarter.ok) return;

      expect(quarter.data.parent_period_id).toBe(annual.data.id);
    });
  });

  describe("KR Counts", () => {
    it("should return zero counts for periods with no linked KRs", async () => {
      await createPeriodCore(
        { name: "Empty Period", type: "quarter" },
        testOwnerCtx,
        supabase,
      );

      const result = await getPeriodsCore(testOwnerCtx, supabase);
      expect(result.ok).toBe(true);
      if (!result.ok) return;

      const period = result.data.find((p) => p.name === "Empty Period");
      expect(period).toBeDefined();
      expect(period?.company_kr_count).toBe(0);
      expect(period?.team_kr_count).toBe(0);
    });

    it("should count linked company and team KRs", async () => {
      const period = await createPeriodCore(
        { name: "Period With KRs", type: "quarter" },
        testOwnerCtx,
        supabase,
      );
      expect(period.ok).toBe(true);
      if (!period.ok) return;

      const { data: companyOkr } = await supabase
        .from("company_okrs")
        .insert({
          org_id: TEST_ORG_ID,
          objective: "Test Company OKR",
          period_id: period.data.id,
        })
        .select()
        .single();
      expect(companyOkr).not.toBeNull();

      await supabase.from("company_key_results").insert([
        {
          company_okr_id: companyOkr!.id,
          description: "Company KR 1",
          period_id: period.data.id,
        },
        {
          company_okr_id: companyOkr!.id,
          description: "Company KR 2",
          period_id: period.data.id,
        },
      ]);

      const result = await getPeriodsCore(testOwnerCtx, supabase);
      expect(result.ok).toBe(true);
      if (!result.ok) return;

      const found = result.data.find((p) => p.id === period.data.id);
      expect(found?.company_kr_count).toBe(2);
      expect(found?.team_kr_count).toBe(0);
    });
  });

  describe("Org Isolation", () => {
    it("should not return periods from another org", async () => {
      const created = await createPeriodCore(
        { name: "Test Org Period", type: "quarter" },
        testOwnerCtx,
        supabase,
      );
      expect(created.ok).toBe(true);
      if (!created.ok) return;

      const otherOrgCtx = {
        ...testOwnerCtx,
        orgId: "99999999-9999-9999-9999-999999999999",
      };

      const getResult = await getPeriodByIdCore(
        created.data.id,
        otherOrgCtx,
        supabase,
      );
      expect(getResult.ok).toBe(false);

      const listResult = await getPeriodsCore(otherOrgCtx, supabase);
      expect(listResult.ok).toBe(true);
      if (!listResult.ok) return;
      expect(
        listResult.data.find((p) => p.id === created.data.id),
      ).toBeUndefined();
    });

    it("should not allow updating a period from another org", async () => {
      const created = await createPeriodCore(
        { name: "Cross Org Update", type: "month" },
        testOwnerCtx,
        supabase,
      );
      expect(created.ok).toBe(true);
      if (!created.ok) return;

      const otherOrgCtx = {
        ...testOwnerCtx,
        orgId: "99999999-9999-9999-9999-999999999999",
      };

      const result = await updatePeriodCore(
        created.data.id,
        { name: "Hacked Name" },
        otherOrgCtx,
        supabase,
      );
      expect(result.ok).toBe(false);

      const verify = await getPeriodByIdCore(
        created.data.id,
        testOwnerCtx,
        supabase,
      );
      expect(verify.ok).toBe(true);
      if (!verify.ok) return;
      expect(verify.data.name).toBe("Cross Org Update");
    });
  });

  describe("Audit Logging", () => {
    it("should write to activity_log on create", async () => {
      const created = await createPeriodCore(
        { name: "Audit Create Test", type: "month" },
        testOwnerCtx,
        supabase,
      );
      expect(created.ok).toBe(true);
      if (!created.ok) return;

      const { data: logs } = await supabase
        .from("activity_log")
        .select("action, entity_type")
        .eq("entity_id", created.data.id)
        .eq("action", "create");

      expect(logs?.length).toBeGreaterThanOrEqual(1);
      expect(logs?.[0].entity_type).toBe("periods");
    });

    it("should write to activity_log on delete", async () => {
      const created = await createPeriodCore(
        { name: "Audit Delete Test", type: "month" },
        testOwnerCtx,
        supabase,
      );
      expect(created.ok).toBe(true);
      if (!created.ok) return;

      await deletePeriodCore(created.data.id, testOwnerCtx, supabase);

      const { data: logs } = await supabase
        .from("activity_log")
        .select("action")
        .eq("entity_id", created.data.id)
        .eq("action", "delete");

      expect(logs?.length).toBeGreaterThanOrEqual(1);
    });
  });
});
