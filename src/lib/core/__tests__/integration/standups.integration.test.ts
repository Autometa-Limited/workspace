/**
 * Standups Integration Tests
 *
 * Tests standup operations against a real local Supabase database.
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
  uniqueId,
} from "../integration-setup";
import {
  getStandupsCore,
  getStandupsByDateCore,
  getMyStandupCore,
  createStandupCore,
  updateStandupCore,
  deleteStandupCore,
  getStandupDatesCore,
} from "../../standups";
import type { SupabaseClient } from "@supabase/supabase-js";

const describeIntegration = isLocalSupabaseRunning() ? describe : describe.skip;

describeIntegration("Standups Integration", () => {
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
    it("should create and retrieve a standup", async () => {
      const date = "2026-01-15";

      const createResult = await createStandupCore(
        {
          date,
          yesterday: "Worked on feature X",
          today: "Will work on feature Y",
          notes: "None",
          mood: 4,
        },
        testOwnerCtx,
        supabase,
      );

      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      expect(createResult.data.date).toBe(date);
      expect(createResult.data.yesterday).toBe("Worked on feature X");
      expect(createResult.data.mood).toBe(4);

      // Retrieve by date
      const getResult = await getStandupsByDateCore(
        date,
        testOwnerCtx,
        supabase,
      );
      expect(getResult.ok).toBe(true);
      if (!getResult.ok) return;

      expect(getResult.data.length).toBeGreaterThanOrEqual(1);
      expect(
        getResult.data.some((s) => s.yesterday === "Worked on feature X"),
      ).toBe(true);
    });

    it("should get my standup for a specific date", async () => {
      const date = "2026-01-16";

      await createStandupCore(
        { date, yesterday: "My standup", today: "Today's plan" },
        testOwnerCtx,
        supabase,
      );

      const getResult = await getMyStandupCore(testOwnerCtx, supabase, date);
      expect(getResult.ok).toBe(true);
      if (!getResult.ok) return;

      expect(getResult.data).not.toBeNull();
      expect(getResult.data?.yesterday).toBe("My standup");
    });

    it("should update a standup", async () => {
      const createResult = await createStandupCore(
        { date: "2026-01-17", yesterday: "Original text" },
        testOwnerCtx,
        supabase,
      );
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      const updateResult = await updateStandupCore(
        createResult.data.id,
        { yesterday: "Updated text", mood: 5 },
        testOwnerCtx,
        supabase,
      );

      expect(updateResult.ok).toBe(true);
      if (!updateResult.ok) return;

      expect(updateResult.data.yesterday).toBe("Updated text");
      expect(updateResult.data.mood).toBe(5);
    });

    it("should delete a standup", async () => {
      const createResult = await createStandupCore(
        { date: "2026-01-18", yesterday: "Delete me" },
        testOwnerCtx,
        supabase,
      );
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      const deleteResult = await deleteStandupCore(
        createResult.data.id,
        testOwnerCtx,
        supabase,
      );
      expect(deleteResult.ok).toBe(true);

      // Verify deleted
      const getResult = await getMyStandupCore(
        testOwnerCtx,
        supabase,
        "2026-01-18",
      );
      expect(getResult.ok).toBe(true);
      if (!getResult.ok) return;
      expect(getResult.data).toBeNull();
    });
  });

  describe("Duplicate Prevention", () => {
    it("should not allow duplicate standups for the same date", async () => {
      const date = "2026-01-19";

      // Create first standup
      const firstResult = await createStandupCore(
        { date, yesterday: "First standup" },
        testOwnerCtx,
        supabase,
      );
      expect(firstResult.ok).toBe(true);

      // Try to create second standup for same date
      const secondResult = await createStandupCore(
        { date, yesterday: "Second standup" },
        testOwnerCtx,
        supabase,
      );

      expect(secondResult.ok).toBe(false);
      if (!secondResult.ok) {
        expect(secondResult.error).toContain("already exists");
      }
    });
  });

  describe("Listing and Filtering", () => {
    it("should list standups with limit", async () => {
      // Create multiple standups
      for (let i = 20; i < 25; i++) {
        await createStandupCore(
          { date: `2026-01-${i}`, yesterday: `Standup ${i}` },
          testOwnerCtx,
          supabase,
        );
      }

      const result = await getStandupsCore(testOwnerCtx, supabase, {
        limit: 3,
      });
      expect(result.ok).toBe(true);
      if (!result.ok) return;

      expect(result.data.length).toBe(3);
    });

    it("should get unique standup dates", async () => {
      // Create standups on different dates
      await createStandupCore(
        { date: "2026-02-01", yesterday: "Feb 1" },
        testOwnerCtx,
        supabase,
      );
      await createStandupCore(
        { date: "2026-02-02", yesterday: "Feb 2" },
        testOwnerCtx,
        supabase,
      );
      await createStandupCore(
        { date: "2026-02-03", yesterday: "Feb 3" },
        testOwnerCtx,
        supabase,
      );

      // Member creates standup on same date
      await createStandupCore(
        { date: "2026-02-01", yesterday: "Feb 1" },
        testMemberCtx,
        supabase,
      );

      const result = await getStandupDatesCore(testOwnerCtx, supabase);
      expect(result.ok).toBe(true);
      if (!result.ok) return;

      // Should have 3 unique dates (not 4)
      const febDates = result.data.filter((d) => d.startsWith("2026-02"));
      expect(febDates.length).toBe(3);
    });

    it("should filter standups by person", async () => {
      // Owner creates standup
      await createStandupCore(
        { date: "2026-02-10", yesterday: "Owner standup" },
        testOwnerCtx,
        supabase,
      );

      // Member creates standup
      await createStandupCore(
        { date: "2026-02-10", yesterday: "Member standup" },
        testMemberCtx,
        supabase,
      );

      // Filter by owner
      const ownerResult = await getStandupsCore(testOwnerCtx, supabase, {
        personId: testOwnerCtx.personId ?? undefined,
      });
      expect(ownerResult.ok).toBe(true);
      if (!ownerResult.ok) return;

      const ownerStandups = ownerResult.data.filter(
        (s) => s.date === "2026-02-10",
      );
      expect(ownerStandups.length).toBe(1);
      expect(ownerStandups[0].yesterday).toBe("Owner standup");
    });
  });

  describe("Mood Tracking", () => {
    it("should track mood values 1-5", async () => {
      for (let mood = 1; mood <= 5; mood++) {
        const result = await createStandupCore(
          { date: `2026-03-0${mood}`, yesterday: `Mood ${mood}`, mood },
          testOwnerCtx,
          supabase,
        );
        expect(result.ok).toBe(true);
        if (!result.ok) continue;

        expect(result.data.mood).toBe(mood);
      }
    });
  });
});
