/**
 * KPIs Integration Tests
 *
 * Tests KPI operations against a real local Supabase database.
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
  testMemberCtx,
  TEST_TEAM_1_ID,
  TEST_TEAM_2_ID,
  uniqueId,
} from "../integration-setup";
import {
  getKpisCore,
  getKpiByIdCore,
  createKpiCore,
  updateKpiCore,
  deleteKpiCore,
  createMeasurementCore,
  deleteMeasurementCore,
} from "../../kpis";
import type { SupabaseClient } from "@supabase/supabase-js";

const describeIntegration = isLocalSupabaseRunning() ? describe : describe.skip;

describeIntegration("KPIs Integration", () => {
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
    it("should create and retrieve a KPI", async () => {
      const name = `KPI ${uniqueId()}`;

      const createResult = await createKpiCore(
        {
          name,
          description: "Test KPI description",
          target_value: 100,
          unit: "%",
          frequency: "weekly",
          direction: "higher_is_better",
        },
        testOwnerCtx,
        supabase
      );

      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      expect(createResult.data.name).toBe(name);
      expect(createResult.data.target_value).toBe(100);
      expect(createResult.data.unit).toBe("%");

      // Retrieve
      const getResult = await getKpiByIdCore(createResult.data.id, testOwnerCtx, supabase);
      expect(getResult.ok).toBe(true);
      if (!getResult.ok) return;

      expect(getResult.data.id).toBe(createResult.data.id);
      expect(getResult.data.name).toBe(name);
    });

    it("should update KPI fields", async () => {
      const createResult = await createKpiCore(
        { name: "Update Test KPI", target_value: 50 },
        testOwnerCtx,
        supabase
      );
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      const updateResult = await updateKpiCore(
        createResult.data.id,
        { name: "Updated KPI Name", target_value: 200 },
        testOwnerCtx,
        supabase
      );

      expect(updateResult.ok).toBe(true);
      if (!updateResult.ok) return;

      expect(updateResult.data.name).toBe("Updated KPI Name");
      expect(updateResult.data.target_value).toBe(200);
    });

    it("should delete a KPI and its measurements", async () => {
      const createResult = await createKpiCore(
        { name: "Delete Test KPI", target_value: 100 },
        testOwnerCtx,
        supabase
      );
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      // Add a measurement
      await createMeasurementCore(
        { kpi_id: createResult.data.id, value: 50 },
        testOwnerCtx,
        supabase
      );

      // Delete KPI
      const deleteResult = await deleteKpiCore(createResult.data.id, testOwnerCtx, supabase);
      expect(deleteResult.ok).toBe(true);

      // Verify deleted
      const getResult = await getKpiByIdCore(createResult.data.id, testOwnerCtx, supabase);
      expect(getResult.ok).toBe(false);
    });
  });

  describe("Measurements", () => {
    it("should record a measurement", async () => {
      const createResult = await createKpiCore(
        { name: "Measurement Test KPI", target_value: 100 },
        testOwnerCtx,
        supabase
      );
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      const measurementResult = await createMeasurementCore(
        {
          kpi_id: createResult.data.id,
          value: 75,
          date: "2026-01-15",
          notes: "Good progress",
        },
        testOwnerCtx,
        supabase
      );

      expect(measurementResult.ok).toBe(true);
      if (!measurementResult.ok) return;

      expect(measurementResult.data.value).toBe(75);
      expect(measurementResult.data.date).toBe("2026-01-15");
      expect(measurementResult.data.notes).toBe("Good progress");
    });

    it("should include latest measurement when getting KPI", async () => {
      const createResult = await createKpiCore(
        { name: "Latest Measurement KPI", target_value: 100 },
        testOwnerCtx,
        supabase
      );
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      // Add measurements
      await createMeasurementCore(
        { kpi_id: createResult.data.id, value: 25, date: "2026-01-10" },
        testOwnerCtx,
        supabase
      );
      await createMeasurementCore(
        { kpi_id: createResult.data.id, value: 50, date: "2026-01-15" },
        testOwnerCtx,
        supabase
      );
      await createMeasurementCore(
        { kpi_id: createResult.data.id, value: 75, date: "2026-01-20" },
        testOwnerCtx,
        supabase
      );

      // Get KPI - should have latest measurement
      const getResult = await getKpiByIdCore(createResult.data.id, testOwnerCtx, supabase);
      expect(getResult.ok).toBe(true);
      if (!getResult.ok) return;

      expect(getResult.data.latest_measurement).not.toBeNull();
      expect(getResult.data.latest_measurement?.value).toBe(75);
      expect(getResult.data.measurements?.length).toBe(3);
    });

    it("should delete a measurement", async () => {
      const createResult = await createKpiCore(
        { name: "Delete Measurement KPI", target_value: 100 },
        testOwnerCtx,
        supabase
      );
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      const measurementResult = await createMeasurementCore(
        { kpi_id: createResult.data.id, value: 50 },
        testOwnerCtx,
        supabase
      );
      expect(measurementResult.ok).toBe(true);
      if (!measurementResult.ok) return;

      const deleteResult = await deleteMeasurementCore(
        measurementResult.data.id,
        testOwnerCtx,
        supabase
      );
      expect(deleteResult.ok).toBe(true);

      // Verify measurement deleted
      const getResult = await getKpiByIdCore(createResult.data.id, testOwnerCtx, supabase);
      expect(getResult.ok).toBe(true);
      if (!getResult.ok) return;

      expect(getResult.data.measurements?.length).toBe(0);
    });

    it("should not allow creating measurement for non-existent KPI", async () => {
      const result = await createMeasurementCore(
        { kpi_id: "00000000-0000-0000-0000-000000000999", value: 50 },
        testOwnerCtx,
        supabase
      );

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toContain("not found");
      }
    });
  });

  describe("Team Filtering", () => {
    it("should filter KPIs by team for non-owners", async () => {
      // Create KPI for team 1
      await createKpiCore(
        { name: "Team 1 KPI", target_value: 100, team_id: TEST_TEAM_1_ID },
        testOwnerCtx,
        supabase
      );

      // Create KPI for team 2
      await createKpiCore(
        { name: "Team 2 KPI", target_value: 100, team_id: TEST_TEAM_2_ID },
        testOwnerCtx,
        supabase
      );

      // Owner sees all
      const ownerResult = await getKpisCore(testOwnerCtx, supabase);
      expect(ownerResult.ok).toBe(true);
      if (!ownerResult.ok) return;
      expect(ownerResult.data.length).toBe(2);

      // Member only sees team 1 KPI
      const memberResult = await getKpisCore(testMemberCtx, supabase);
      expect(memberResult.ok).toBe(true);
      if (!memberResult.ok) return;
      expect(memberResult.data.length).toBe(1);
      expect(memberResult.data[0].name).toBe("Team 1 KPI");
    });
  });

  describe("KPI Configuration", () => {
    it("should support different frequency options", async () => {
      const frequencies = ["daily", "weekly", "monthly", "quarterly"];

      for (const frequency of frequencies) {
        const result = await createKpiCore(
          { name: `${frequency} KPI`, target_value: 100, frequency },
          testOwnerCtx,
          supabase
        );

        expect(result.ok).toBe(true);
        if (!result.ok) continue;

        expect(result.data.frequency).toBe(frequency);
      }
    });

    it("should support different direction options", async () => {
      const directions = ["higher_is_better", "lower_is_better"];

      for (const direction of directions) {
        const result = await createKpiCore(
          { name: `${direction} KPI`, target_value: 100, direction },
          testOwnerCtx,
          supabase
        );

        expect(result.ok).toBe(true);
        if (!result.ok) continue;

        expect(result.data.direction).toBe(direction);
      }
    });

    it("should set default values", async () => {
      const result = await createKpiCore(
        { name: "Defaults KPI", target_value: 100 },
        testOwnerCtx,
        supabase
      );

      expect(result.ok).toBe(true);
      if (!result.ok) return;

      expect(result.data.frequency).toBe("weekly");
      expect(result.data.direction).toBe("higher_is_better");
      expect(result.data.source).toBe("manual");
    });
  });

  describe("KPI with Team and Owner", () => {
    it("should include team and owner relations", async () => {
      const createResult = await createKpiCore(
        {
          name: "Relations KPI",
          target_value: 100,
          team_id: TEST_TEAM_1_ID,
          owner_id: testOwnerCtx.personId,
        },
        testOwnerCtx,
        supabase
      );

      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      const getResult = await getKpiByIdCore(createResult.data.id, testOwnerCtx, supabase);
      expect(getResult.ok).toBe(true);
      if (!getResult.ok) return;

      expect(getResult.data.team).not.toBeNull();
      expect(getResult.data.team?.id).toBe(TEST_TEAM_1_ID);
      expect(getResult.data.owner).not.toBeNull();
    });
  });
});
