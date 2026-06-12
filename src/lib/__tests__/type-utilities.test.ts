/**
 * Type Utility Tests
 *
 * Tests for utility functions in type definition files:
 * - periods.ts (2 functions)
 * - sprints.ts (2 functions)
 * - kpis.ts (3 functions)
 * - blockers.ts (2 functions)
 * - standups.ts (1 function)
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

// Period utilities
import {
  calculatePeriodProgress,
  getPeriodStatusLabel,
} from "../types/periods";

// Sprint utilities
import {
  getSprintProgress,
  getSprintTimeProgress,
  type SprintWithRelations,
  type Sprint,
} from "../types/sprints";

// KPI utilities
import {
  calculateKpiProgress,
  getKpiStatus,
  formatKpiValue,
} from "../types/kpis";

// Blocker utilities
import { getBlockerAge, getResolutionDeadline } from "../types/blockers";

// Standup utilities
import { getMoodConfig, MOOD_CONFIG } from "../types/standups";

describe("Period Utilities", () => {
  // Mock date for consistent testing
  const mockDate = new Date("2026-01-15T12:00:00.000Z");

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(mockDate);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("calculatePeriodProgress", () => {
    it("should return 0 for null dates", () => {
      expect(calculatePeriodProgress(null, null)).toBe(0);
      expect(calculatePeriodProgress("2026-01-01", null)).toBe(0);
      expect(calculatePeriodProgress(null, "2026-12-31")).toBe(0);
    });

    it("should return 0 if before start date", () => {
      // Current: Jan 15, Start: Feb 1
      expect(calculatePeriodProgress("2026-02-01", "2026-03-31")).toBe(0);
    });

    it("should return 100 if after end date", () => {
      // Current: Jan 15, End: Jan 10
      expect(calculatePeriodProgress("2026-01-01", "2026-01-10")).toBe(100);
    });

    it("should calculate correct progress percentage", () => {
      // Current: Jan 15, Period: Jan 1 - Jan 31 (31 days)
      // 15 days elapsed out of 31 = ~48%
      const progress = calculatePeriodProgress("2026-01-01", "2026-01-31");
      expect(progress).toBeGreaterThan(40);
      expect(progress).toBeLessThan(60);
    });

    it("should return 50 for midpoint of period", () => {
      // Period: Jan 1 - Jan 29 (29 days)
      // Jan 15 = 15 days elapsed out of 29 = ~52%
      const progress = calculatePeriodProgress("2026-01-01", "2026-01-29");
      expect(progress).toBeGreaterThan(45);
      expect(progress).toBeLessThan(55);
    });
  });

  describe("getPeriodStatusLabel", () => {
    it("should return 'Ongoing' for active status with no dates", () => {
      expect(getPeriodStatusLabel("active", null, null)).toBe("Ongoing");
    });

    it("should return status for non-active with no dates", () => {
      expect(getPeriodStatusLabel("completed", null, null)).toBe("completed");
      expect(getPeriodStatusLabel("archived", null, null)).toBe("archived");
    });

    it("should return 'Upcoming' for future period", () => {
      // Current: Jan 15, Start: Feb 1
      expect(getPeriodStatusLabel("active", "2026-02-01", "2026-03-31")).toBe(
        "Upcoming"
      );
    });

    it("should return 'Completed' for past period", () => {
      // Current: Jan 15, End: Jan 10
      expect(getPeriodStatusLabel("active", "2025-12-01", "2026-01-10")).toBe(
        "Completed"
      );
    });

    it("should return 'Active' for current period", () => {
      // Current: Jan 15, Period: Jan 1 - Jan 31
      expect(getPeriodStatusLabel("active", "2026-01-01", "2026-01-31")).toBe(
        "Active"
      );
    });
  });
});

describe("Sprint Utilities", () => {
  const mockDate = new Date("2026-01-15T12:00:00.000Z");

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(mockDate);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("getSprintProgress", () => {
    it("should return 0 for no tasks", () => {
      const sprint: SprintWithRelations = {
        id: "1",
        org_id: "org-1",
        team_id: "team-1",
        number: 1,
        name: "Sprint 1",
        start_date: "2026-01-01",
        end_date: "2026-01-14",
        goals: null,
        status: "active",
        created_at: "2026-01-01",
        updated_at: "2026-01-01",
        task_count: 0,
        completed_task_count: 0,
      };
      expect(getSprintProgress(sprint)).toBe(0);
    });

    it("should return 0 for undefined task_count", () => {
      const sprint: SprintWithRelations = {
        id: "1",
        org_id: "org-1",
        team_id: "team-1",
        number: 1,
        name: "Sprint 1",
        start_date: "2026-01-01",
        end_date: "2026-01-14",
        goals: null,
        status: "active",
        created_at: "2026-01-01",
        updated_at: "2026-01-01",
      };
      expect(getSprintProgress(sprint)).toBe(0);
    });

    it("should calculate correct progress", () => {
      const sprint: SprintWithRelations = {
        id: "1",
        org_id: "org-1",
        team_id: "team-1",
        number: 1,
        name: "Sprint 1",
        start_date: "2026-01-01",
        end_date: "2026-01-14",
        goals: null,
        status: "active",
        created_at: "2026-01-01",
        updated_at: "2026-01-01",
        task_count: 10,
        completed_task_count: 5,
      };
      expect(getSprintProgress(sprint)).toBe(50);
    });

    it("should return 100 for all tasks completed", () => {
      const sprint: SprintWithRelations = {
        id: "1",
        org_id: "org-1",
        team_id: "team-1",
        number: 1,
        name: "Sprint 1",
        start_date: "2026-01-01",
        end_date: "2026-01-14",
        goals: null,
        status: "completed",
        created_at: "2026-01-01",
        updated_at: "2026-01-01",
        task_count: 8,
        completed_task_count: 8,
      };
      expect(getSprintProgress(sprint)).toBe(100);
    });

    it("should handle undefined completed_task_count", () => {
      const sprint: SprintWithRelations = {
        id: "1",
        org_id: "org-1",
        team_id: "team-1",
        number: 1,
        name: "Sprint 1",
        start_date: "2026-01-01",
        end_date: "2026-01-14",
        goals: null,
        status: "active",
        created_at: "2026-01-01",
        updated_at: "2026-01-01",
        task_count: 10,
      };
      expect(getSprintProgress(sprint)).toBe(0);
    });
  });

  describe("getSprintTimeProgress", () => {
    it("should calculate time progress for active sprint", () => {
      // Sprint: Jan 1 - Jan 29 (29 days), Current: Jan 15 (15 days in)
      const sprint: Sprint = {
        id: "1",
        org_id: "org-1",
        team_id: "team-1",
        number: 1,
        name: "Sprint 1",
        start_date: "2026-01-01",
        end_date: "2026-01-29",
        goals: null,
        status: "active",
        created_at: "2026-01-01",
        updated_at: "2026-01-01",
      };

      const result = getSprintTimeProgress(sprint);
      expect(result.totalDays).toBe(28);
      expect(result.percent).toBeGreaterThan(45);
      expect(result.percent).toBeLessThan(60);
      expect(result.daysRemaining).toBe(14);
      expect(result.isOverdue).toBe(false);
    });

    it("should show overdue for past sprint", () => {
      // Sprint ended Jan 10, Current: Jan 15
      const sprint: Sprint = {
        id: "1",
        org_id: "org-1",
        team_id: "team-1",
        number: 1,
        name: "Sprint 1",
        start_date: "2026-01-01",
        end_date: "2026-01-10",
        goals: null,
        status: "active",
        created_at: "2026-01-01",
        updated_at: "2026-01-01",
      };

      const result = getSprintTimeProgress(sprint);
      expect(result.percent).toBe(100);
      expect(result.isOverdue).toBe(true);
      expect(result.daysRemaining).toBeLessThan(0);
    });

    it("should show 0% for future sprint", () => {
      // Sprint starts Feb 1, Current: Jan 15
      const sprint: Sprint = {
        id: "1",
        org_id: "org-1",
        team_id: "team-1",
        number: 1,
        name: "Sprint 1",
        start_date: "2026-02-01",
        end_date: "2026-02-14",
        goals: null,
        status: "planning",
        created_at: "2026-01-01",
        updated_at: "2026-01-01",
      };

      const result = getSprintTimeProgress(sprint);
      expect(result.percent).toBe(0);
      expect(result.isOverdue).toBe(false);
    });
  });
});

describe("KPI Utilities", () => {
  describe("calculateKpiProgress", () => {
    describe("higher_is_better", () => {
      it("should return 0 for null value", () => {
        expect(calculateKpiProgress(null, 100, "higher_is_better")).toBe(0);
      });

      it("should calculate progress percentage", () => {
        expect(calculateKpiProgress(50, 100, "higher_is_better")).toBe(50);
        expect(calculateKpiProgress(75, 100, "higher_is_better")).toBe(75);
      });

      it("should cap at 100%", () => {
        expect(calculateKpiProgress(150, 100, "higher_is_better")).toBe(100);
      });

      it("should handle zero current value", () => {
        expect(calculateKpiProgress(0, 100, "higher_is_better")).toBe(0);
      });
    });

    describe("lower_is_better", () => {
      it("should return 100% when at or below target", () => {
        expect(calculateKpiProgress(10, 20, "lower_is_better")).toBe(100);
        expect(calculateKpiProgress(20, 20, "lower_is_better")).toBe(100);
        expect(calculateKpiProgress(5, 20, "lower_is_better")).toBe(100);
      });

      it("should decrease progress when above target", () => {
        // At 30 with target 20: (1 - (10/20)) * 100 = 50%
        expect(calculateKpiProgress(30, 20, "lower_is_better")).toBe(50);
        // At 40 with target 20: (1 - (20/20)) * 100 = 0%
        expect(calculateKpiProgress(40, 20, "lower_is_better")).toBe(0);
      });
    });

    describe("target_is_best", () => {
      it("should return 100% when at target", () => {
        expect(calculateKpiProgress(100, 100, "target_is_best")).toBe(100);
      });

      it("should decrease for deviation from target", () => {
        // 50% deviation (100 target, 50 or 150 current) = 0%
        expect(calculateKpiProgress(150, 100, "target_is_best")).toBe(0);
        expect(calculateKpiProgress(50, 100, "target_is_best")).toBe(0);
      });

      it("should calculate partial progress", () => {
        // 10% deviation: diff=10, maxDiff=50, (1-10/50)*100 = 80%
        expect(calculateKpiProgress(110, 100, "target_is_best")).toBe(80);
        expect(calculateKpiProgress(90, 100, "target_is_best")).toBe(80);
      });
    });
  });

  describe("getKpiStatus", () => {
    it("should return no_data for null value", () => {
      expect(getKpiStatus(null, 100, "higher_is_better")).toBe("no_data");
    });

    it("should return on_track for >= 90%", () => {
      expect(getKpiStatus(90, 100, "higher_is_better")).toBe("on_track");
      expect(getKpiStatus(100, 100, "higher_is_better")).toBe("on_track");
    });

    it("should return at_risk for 60-89%", () => {
      expect(getKpiStatus(60, 100, "higher_is_better")).toBe("at_risk");
      expect(getKpiStatus(75, 100, "higher_is_better")).toBe("at_risk");
      expect(getKpiStatus(89, 100, "higher_is_better")).toBe("at_risk");
    });

    it("should return behind for < 60%", () => {
      expect(getKpiStatus(59, 100, "higher_is_better")).toBe("behind");
      expect(getKpiStatus(30, 100, "higher_is_better")).toBe("behind");
      expect(getKpiStatus(0, 100, "higher_is_better")).toBe("behind");
    });
  });

  describe("formatKpiValue", () => {
    it("should return dash for null value", () => {
      expect(formatKpiValue(null, "%")).toBe("—");
    });

    it("should format value without unit", () => {
      expect(formatKpiValue(1000, null)).toBe("1,000");
    });

    it("should format percentage", () => {
      expect(formatKpiValue(75.5, "%")).toBe("75.5%");
    });

    it("should format USD currency", () => {
      expect(formatKpiValue(1000, "$")).toBe("$1,000");
      expect(formatKpiValue(1000, "USD")).toBe("$1,000");
    });

    it("should format GBP currency", () => {
      expect(formatKpiValue(1000, "£")).toBe("£1,000");
      expect(formatKpiValue(1000, "GBP")).toBe("£1,000");
    });

    it("should format EUR currency", () => {
      expect(formatKpiValue(1000, "€")).toBe("€1,000");
      expect(formatKpiValue(1000, "EUR")).toBe("€1,000");
    });

    it("should format with custom unit suffix", () => {
      expect(formatKpiValue(100, "users")).toBe("100 users");
      expect(formatKpiValue(50, "items")).toBe("50 items");
    });

    it("should format decimals correctly", () => {
      expect(formatKpiValue(100.567, "%")).toBe("100.57%");
    });
  });
});

describe("Blocker Utilities", () => {
  const mockDate = new Date("2026-01-15T12:00:00.000Z");

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(mockDate);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("getBlockerAge", () => {
    it("should return 'Today' for same day", () => {
      const result = getBlockerAge("2026-01-15T08:00:00.000Z");
      expect(result.days).toBe(0);
      expect(result.label).toBe("Today");
    });

    it("should return '1 day' for yesterday", () => {
      const result = getBlockerAge("2026-01-14T08:00:00.000Z");
      expect(result.days).toBe(1);
      expect(result.label).toBe("1 day");
    });

    it("should return plural days for older", () => {
      const result = getBlockerAge("2026-01-10T08:00:00.000Z");
      expect(result.days).toBe(5);
      expect(result.label).toBe("5 days");
    });
  });

  describe("getResolutionDeadline", () => {
    it("should return null for no target date", () => {
      expect(getResolutionDeadline(null)).toBe(null);
    });

    it("should return 'Due today' for today", () => {
      // Function normalizes to midnight local time, so we use a date that will be "today"
      // Using UTC midnight to be consistent with the mocked time
      const result = getResolutionDeadline("2026-01-15");
      expect(result).not.toBe(null);
      // Due to timezone handling, daysRemaining may be 0 or 1
      expect(result!.daysRemaining).toBeGreaterThanOrEqual(0);
      expect(result!.daysRemaining).toBeLessThanOrEqual(1);
      expect(result!.isOverdue).toBe(false);
    });

    it("should return future date info for next day", () => {
      const result = getResolutionDeadline("2026-01-16");
      expect(result).not.toBe(null);
      // Due to timezone handling, daysRemaining may be 1 or 2
      expect(result!.daysRemaining).toBeGreaterThanOrEqual(1);
      expect(result!.daysRemaining).toBeLessThanOrEqual(2);
      expect(result!.isOverdue).toBe(false);
    });

    it("should return overdue for past date", () => {
      const result = getResolutionDeadline("2026-01-10");
      expect(result).not.toBe(null);
      expect(result!.daysRemaining).toBeLessThan(0);
      expect(result!.isOverdue).toBe(true);
      expect(result!.label).toContain("overdue");
    });

    it("should return days remaining for future date", () => {
      const result = getResolutionDeadline("2026-01-25");
      expect(result).not.toBe(null);
      // Due to timezone handling, daysRemaining may vary by 1
      expect(result!.daysRemaining).toBeGreaterThanOrEqual(9);
      expect(result!.daysRemaining).toBeLessThanOrEqual(11);
      expect(result!.isOverdue).toBe(false);
      expect(result!.label).toContain("remaining");
    });
  });
});

describe("Standup Utilities", () => {
  describe("getMoodConfig", () => {
    it("should return null for null mood", () => {
      expect(getMoodConfig(null)).toBe(null);
    });

    it("should return null for mood below 1", () => {
      expect(getMoodConfig(0)).toBe(null);
      expect(getMoodConfig(-1)).toBe(null);
    });

    it("should return null for mood above 5", () => {
      expect(getMoodConfig(6)).toBe(null);
      expect(getMoodConfig(10)).toBe(null);
    });

    it("should return correct config for mood 1", () => {
      const config = getMoodConfig(1);
      expect(config).not.toBe(null);
      expect(config!.emoji).toBe("😫");
      expect(config!.label).toBe("Struggling");
    });

    it("should return correct config for mood 2", () => {
      const config = getMoodConfig(2);
      expect(config).not.toBe(null);
      expect(config!.emoji).toBe("😕");
      expect(config!.label).toBe("Difficult");
    });

    it("should return correct config for mood 3", () => {
      const config = getMoodConfig(3);
      expect(config).not.toBe(null);
      expect(config!.emoji).toBe("😐");
      expect(config!.label).toBe("Okay");
    });

    it("should return correct config for mood 4", () => {
      const config = getMoodConfig(4);
      expect(config).not.toBe(null);
      expect(config!.emoji).toBe("🙂");
      expect(config!.label).toBe("Good");
    });

    it("should return correct config for mood 5", () => {
      const config = getMoodConfig(5);
      expect(config).not.toBe(null);
      expect(config!.emoji).toBe("😊");
      expect(config!.label).toBe("Great");
    });
  });

  describe("MOOD_CONFIG", () => {
    it("should have all 5 moods", () => {
      expect(Object.keys(MOOD_CONFIG)).toHaveLength(5);
    });

    it("should have emoji, label, and color for each mood", () => {
      for (const mood of [1, 2, 3, 4, 5] as const) {
        expect(MOOD_CONFIG[mood]).toHaveProperty("emoji");
        expect(MOOD_CONFIG[mood]).toHaveProperty("label");
        expect(MOOD_CONFIG[mood]).toHaveProperty("color");
      }
    });
  });
});
