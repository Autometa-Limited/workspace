/**
 * Progress Helpers Tests
 *
 * Tests for progress calculation and status utilities.
 */

import { describe, it, expect } from "vitest";
import {
  calculateProgress,
  getProgressStatus,
  getStatusColor,
  getStatusBgColor,
  getStatusLabel,
  calculateKRProgress,
  getKRStatusInfo,
  formatNumber,
  formatValueWithUnit,
  calculateKRProgressFromTasks,
  calculateOKRProgressFromKRs,
} from "../utils/progress-helpers";

describe("Progress Helpers", () => {
  describe("calculateProgress", () => {
    describe("higher_is_better (default)", () => {
      it("should calculate progress percentage", () => {
        expect(calculateProgress(50, 100)).toBe(50);
        expect(calculateProgress(75, 100)).toBe(75);
        expect(calculateProgress(100, 100)).toBe(100);
      });

      it("should cap at 100%", () => {
        expect(calculateProgress(150, 100)).toBe(100);
        expect(calculateProgress(200, 100)).toBe(100);
      });

      it("should handle zero and null values", () => {
        expect(calculateProgress(null, 100)).toBe(0);
        expect(calculateProgress(50, 0)).toBe(0);
        expect(calculateProgress(0, 100)).toBe(0);
      });

      it("should round to nearest integer", () => {
        expect(calculateProgress(33, 100)).toBe(33);
        expect(calculateProgress(66, 100)).toBe(66);
      });
    });

    describe("lower_is_better", () => {
      it("should return 100% when at or below target", () => {
        expect(calculateProgress(10, 20, "lower_is_better")).toBe(100);
        expect(calculateProgress(20, 20, "lower_is_better")).toBe(100);
        expect(calculateProgress(5, 20, "lower_is_better")).toBe(100);
      });

      it("should decrease progress when above target", () => {
        // At 30 with target 20 = 1 - (10/20) = 50%
        expect(calculateProgress(30, 20, "lower_is_better")).toBe(50);
        // At 40 with target 20 = 1 - (20/20) = 0%
        expect(calculateProgress(40, 20, "lower_is_better")).toBe(0);
      });
    });

    describe("target_is_best", () => {
      it("should return 100% when at target", () => {
        expect(calculateProgress(100, 100, "target_is_best")).toBe(100);
      });

      it("should decrease progress when deviating from target", () => {
        // 25% deviation from 100 = 50 points, maxDiff = 50, so 0%
        expect(calculateProgress(150, 100, "target_is_best")).toBe(0);
        expect(calculateProgress(50, 100, "target_is_best")).toBe(0);
      });

      it("should return partial progress for partial deviation", () => {
        // 10% deviation = 50% progress (since maxDiff = 50%)
        expect(calculateProgress(110, 100, "target_is_best")).toBe(80);
        expect(calculateProgress(90, 100, "target_is_best")).toBe(80);
      });
    });
  });

  describe("getProgressStatus", () => {
    it("should return on_track for >= 90%", () => {
      expect(getProgressStatus(90)).toBe("on_track");
      expect(getProgressStatus(95)).toBe("on_track");
      expect(getProgressStatus(100)).toBe("on_track");
    });

    it("should return at_risk for 60-89%", () => {
      expect(getProgressStatus(60)).toBe("at_risk");
      expect(getProgressStatus(75)).toBe("at_risk");
      expect(getProgressStatus(89)).toBe("at_risk");
    });

    it("should return behind for < 60%", () => {
      expect(getProgressStatus(59)).toBe("behind");
      expect(getProgressStatus(30)).toBe("behind");
      expect(getProgressStatus(0)).toBe("behind");
    });

    it("should return no_data for null", () => {
      expect(getProgressStatus(null)).toBe("no_data");
    });

    it("should respect custom thresholds", () => {
      expect(getProgressStatus(80, { onTrack: 80 })).toBe("on_track");
      expect(getProgressStatus(50, { atRisk: 50 })).toBe("at_risk");
      expect(getProgressStatus(40, { atRisk: 50 })).toBe("behind");
    });
  });

  describe("getStatusColor", () => {
    it("should return green for on_track", () => {
      expect(getStatusColor("on_track")).toBe("text-green-600");
    });

    it("should return amber for at_risk", () => {
      expect(getStatusColor("at_risk")).toBe("text-amber-600");
    });

    it("should return red for behind", () => {
      expect(getStatusColor("behind")).toBe("text-red-600");
    });

    it("should return muted for no_data", () => {
      expect(getStatusColor("no_data")).toBe("text-muted-foreground");
    });
  });

  describe("getStatusBgColor", () => {
    it("should return green background for on_track", () => {
      expect(getStatusBgColor("on_track")).toBe("bg-green-500");
    });

    it("should return amber background for at_risk", () => {
      expect(getStatusBgColor("at_risk")).toBe("bg-amber-500");
    });

    it("should return red background for behind", () => {
      expect(getStatusBgColor("behind")).toBe("bg-red-500");
    });

    it("should return gray background for no_data", () => {
      expect(getStatusBgColor("no_data")).toBe("bg-gray-300");
    });
  });

  describe("getStatusLabel", () => {
    it("should return human-readable labels", () => {
      expect(getStatusLabel("on_track")).toBe("On Track");
      expect(getStatusLabel("at_risk")).toBe("At Risk");
      expect(getStatusLabel("behind")).toBe("Behind");
      expect(getStatusLabel("no_data")).toBe("No Data");
    });
  });

  describe("calculateKRProgress", () => {
    it("should calculate progress from start to target", () => {
      expect(calculateKRProgress(50, 100, 0)).toBe(50);
      expect(calculateKRProgress(75, 100, 50)).toBe(50); // 50% of the way from 50 to 100
      expect(calculateKRProgress(100, 100, 0)).toBe(100);
    });

    it("should default start to 0", () => {
      expect(calculateKRProgress(50, 100)).toBe(50);
    });

    it("should cap at 0% and 100%", () => {
      expect(calculateKRProgress(150, 100, 0)).toBe(100);
      expect(calculateKRProgress(-10, 100, 0)).toBe(0);
    });

    it("should handle target equal to start", () => {
      expect(calculateKRProgress(100, 100, 100)).toBe(100);
      expect(calculateKRProgress(50, 100, 100)).toBe(0);
    });
  });

  describe("getKRStatusInfo", () => {
    it("should return complete status info for on_track", () => {
      const info = getKRStatusInfo(95);
      expect(info.status).toBe("on_track");
      expect(info.color).toBe("text-green-600");
      expect(info.bgColor).toBe("bg-green-500");
      expect(info.label).toBe("On Track");
    });

    it("should return complete status info for at_risk", () => {
      const info = getKRStatusInfo(75);
      expect(info.status).toBe("at_risk");
      expect(info.color).toBe("text-amber-600");
      expect(info.bgColor).toBe("bg-amber-500");
      expect(info.label).toBe("At Risk");
    });

    it("should return complete status info for behind", () => {
      const info = getKRStatusInfo(30);
      expect(info.status).toBe("behind");
      expect(info.color).toBe("text-red-600");
      expect(info.bgColor).toBe("bg-red-500");
      expect(info.label).toBe("Behind");
    });
  });

  describe("formatNumber", () => {
    it("should format numbers with thousands separators", () => {
      expect(formatNumber(1000)).toBe("1,000");
      expect(formatNumber(1000000)).toBe("1,000,000");
    });

    it("should format with specified decimal places", () => {
      expect(formatNumber(100.5, 2)).toBe("100.50");
      expect(formatNumber(100.567, 2)).toBe("100.57");
    });

    it("should default to 0 decimal places", () => {
      expect(formatNumber(100.5)).toBe("101");
    });
  });

  describe("formatValueWithUnit", () => {
    it("should return dash for null value", () => {
      expect(formatValueWithUnit(null, "%")).toBe("—");
    });

    it("should format value without unit", () => {
      expect(formatValueWithUnit(100, null)).toBe("100.00");
    });

    it("should format currency values", () => {
      expect(formatValueWithUnit(1000, "$")).toBe("$1,000.00");
      expect(formatValueWithUnit(1000, "USD")).toBe("$1,000.00");
      expect(formatValueWithUnit(1000, "£")).toBe("£1,000.00");
      expect(formatValueWithUnit(1000, "GBP")).toBe("£1,000.00");
      expect(formatValueWithUnit(1000, "€")).toBe("€1,000.00");
      expect(formatValueWithUnit(1000, "EUR")).toBe("€1,000.00");
    });

    it("should format percentage values", () => {
      expect(formatValueWithUnit(75.5, "%")).toBe("75.50%");
    });

    it("should format values with custom units", () => {
      expect(formatValueWithUnit(100, "users")).toBe("100.00 users");
      expect(formatValueWithUnit(50, "items")).toBe("50.00 items");
    });
  });

  describe("calculateKRProgressFromTasks", () => {
    it("returns zeroed progress when tasks array is null", () => {
      expect(calculateKRProgressFromTasks(null)).toEqual({
        progress: 0,
        done: 0,
        total: 0,
      });
    });

    it("returns zeroed progress when tasks array is undefined", () => {
      expect(calculateKRProgressFromTasks(undefined)).toEqual({
        progress: 0,
        done: 0,
        total: 0,
      });
    });

    it("returns zeroed progress for an empty tasks array", () => {
      expect(calculateKRProgressFromTasks([])).toEqual({
        progress: 0,
        done: 0,
        total: 0,
      });
    });

    it("returns 100% when every task is done", () => {
      expect(
        calculateKRProgressFromTasks([{ status: "done" }, { status: "done" }]),
      ).toEqual({ progress: 100, done: 2, total: 2 });
    });

    it("rounds the percentage", () => {
      // 2 of 3 done → 66.66…% → 67
      expect(
        calculateKRProgressFromTasks([
          { status: "done" },
          { status: "done" },
          { status: "in_progress" },
        ]),
      ).toEqual({ progress: 67, done: 2, total: 3 });
    });

    it("counts tasks in non-done statuses as not-done", () => {
      expect(
        calculateKRProgressFromTasks([
          { status: "backlog" },
          { status: "todo" },
          { status: "in_progress" },
        ]),
      ).toEqual({ progress: 0, done: 0, total: 3 });
    });
  });

  describe("calculateOKRProgressFromKRs", () => {
    it("returns 0 when the KR list is null", () => {
      expect(calculateOKRProgressFromKRs(null)).toBe(0);
    });

    it("returns 0 when the KR list is undefined", () => {
      expect(calculateOKRProgressFromKRs(undefined)).toBe(0);
    });

    it("returns 0 for an empty KR list", () => {
      expect(calculateOKRProgressFromKRs([])).toBe(0);
    });

    it("averages task-based progress across KRs when they have tasks", () => {
      // KR 1: 100%, KR 2: 0% → average 50%.
      expect(
        calculateOKRProgressFromKRs([
          { tasks: [{ status: "done" }] },
          { tasks: [{ status: "todo" }] },
        ]),
      ).toBe(50);
    });

    it("falls back to value-based progress when a KR has no tasks", () => {
      // (current - start) / (target - start) * 100 = (5 / 10) * 100 = 50.
      expect(
        calculateOKRProgressFromKRs([
          { current_value: 5, target_value: 10, start_value: 0 },
        ]),
      ).toBe(50);
    });

    it("mixes task-based and value-based KRs in the same OKR", () => {
      // KR 1 (tasks): 100%. KR 2 (value): 50%. Average → 75%.
      expect(
        calculateOKRProgressFromKRs([
          { tasks: [{ status: "done" }] },
          { current_value: 50, target_value: 100, start_value: 0 },
        ]),
      ).toBe(75);
    });

    it("rounds the average", () => {
      // 3 KRs at 100/100/0 → average 66.66… → 67.
      expect(
        calculateOKRProgressFromKRs([
          { tasks: [{ status: "done" }] },
          { tasks: [{ status: "done" }] },
          { tasks: [{ status: "todo" }] },
        ]),
      ).toBe(67);
    });

    it("treats an empty tasks array as 'no tasks' and uses value-based fallback", () => {
      // tasks=[] means hasTasks=false → value fallback.
      // current=8, target=10, start=0 → 80%.
      expect(
        calculateOKRProgressFromKRs([
          { tasks: [], current_value: 8, target_value: 10, start_value: 0 },
        ]),
      ).toBe(80);
    });
  });
});
