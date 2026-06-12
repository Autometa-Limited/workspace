import { describe, it, expect } from "vitest";
import {
  calculateKpiProgress,
  getKpiStatus,
  formatKpiValue,
  KPI_FREQUENCY_CONFIG,
  KPI_DIRECTION_CONFIG,
  KPI_SOURCE_CONFIG,
} from "../kpis";

describe("config constants", () => {
  it("KPI_FREQUENCY_CONFIG covers every frequency", () => {
    expect(Object.keys(KPI_FREQUENCY_CONFIG).sort()).toEqual([
      "daily",
      "monthly",
      "quarterly",
      "weekly",
    ]);
  });

  it("KPI_DIRECTION_CONFIG covers every direction", () => {
    expect(Object.keys(KPI_DIRECTION_CONFIG).sort()).toEqual([
      "higher_is_better",
      "lower_is_better",
      "target_is_best",
    ]);
  });

  it("KPI_SOURCE_CONFIG covers every source", () => {
    expect(Object.keys(KPI_SOURCE_CONFIG).sort()).toEqual([
      "calculated",
      "integration",
      "manual",
    ]);
  });
});

describe("calculateKpiProgress", () => {
  it("returns 0 when current value is null", () => {
    expect(calculateKpiProgress(null, 100, "higher_is_better")).toBe(0);
  });

  describe("higher_is_better", () => {
    it("computes percent of target", () => {
      expect(calculateKpiProgress(50, 100, "higher_is_better")).toBe(50);
      expect(calculateKpiProgress(75, 100, "higher_is_better")).toBe(75);
      expect(calculateKpiProgress(100, 100, "higher_is_better")).toBe(100);
    });

    it("caps at 100", () => {
      expect(calculateKpiProgress(150, 100, "higher_is_better")).toBe(100);
    });
  });

  describe("lower_is_better", () => {
    it("returns 100 when current is at or below target", () => {
      expect(calculateKpiProgress(50, 100, "lower_is_better")).toBe(100);
      expect(calculateKpiProgress(100, 100, "lower_is_better")).toBe(100);
    });

    it("decreases inversely as current exceeds target", () => {
      // current=150, target=100 → 1 - (50/100) = 50%.
      expect(calculateKpiProgress(150, 100, "lower_is_better")).toBe(50);
    });

    it("floors at 0 for 2x+ over target", () => {
      expect(calculateKpiProgress(200, 100, "lower_is_better")).toBe(0);
      expect(calculateKpiProgress(500, 100, "lower_is_better")).toBe(0);
    });
  });

  describe("target_is_best", () => {
    it("returns 100 when current equals target", () => {
      expect(calculateKpiProgress(100, 100, "target_is_best")).toBe(100);
    });

    it("decreases as current drifts from target", () => {
      // target=100, current=90, diff=10, maxDiff=50 → 1 - 10/50 = 80%.
      expect(calculateKpiProgress(90, 100, "target_is_best")).toBe(80);
    });

    it("floors at 0 beyond the 50% tolerance", () => {
      // target=100, current=200, diff=100, maxDiff=50 → 1 - 100/50 = -1 → clamp 0.
      expect(calculateKpiProgress(200, 100, "target_is_best")).toBe(0);
    });
  });
});

describe("getKpiStatus", () => {
  it("returns 'no_data' when current is null", () => {
    expect(getKpiStatus(null, 100, "higher_is_better")).toBe("no_data");
  });

  it("returns 'on_track' for progress >= 90", () => {
    expect(getKpiStatus(90, 100, "higher_is_better")).toBe("on_track");
    expect(getKpiStatus(100, 100, "higher_is_better")).toBe("on_track");
  });

  it("returns 'at_risk' for progress in [60, 90)", () => {
    expect(getKpiStatus(60, 100, "higher_is_better")).toBe("at_risk");
    expect(getKpiStatus(89, 100, "higher_is_better")).toBe("at_risk");
  });

  it("returns 'behind' for progress below 60", () => {
    expect(getKpiStatus(40, 100, "higher_is_better")).toBe("behind");
    expect(getKpiStatus(0, 100, "higher_is_better")).toBe("behind");
  });
});

describe("formatKpiValue", () => {
  it("returns em-dash placeholder for null values", () => {
    expect(formatKpiValue(null, "%")).toBe("—");
  });

  it("formats numbers with thousands separator", () => {
    expect(formatKpiValue(1000, null)).toBe("1,000");
    expect(formatKpiValue(1234567, null)).toBe("1,234,567");
  });

  it("supports common currency units", () => {
    expect(formatKpiValue(100, "$")).toBe("$100");
    expect(formatKpiValue(100, "USD")).toBe("$100");
    expect(formatKpiValue(100, "£")).toBe("£100");
    expect(formatKpiValue(100, "GBP")).toBe("£100");
    expect(formatKpiValue(100, "€")).toBe("€100");
    expect(formatKpiValue(100, "EUR")).toBe("€100");
  });

  it("renders percent with trailing %", () => {
    expect(formatKpiValue(42.5, "%")).toBe("42.5%");
  });

  it("falls back to 'value unit' format for other units", () => {
    expect(formatKpiValue(10, "users")).toBe("10 users");
    expect(formatKpiValue(3.14, "kg")).toBe("3.14 kg");
  });

  it("truncates to at most 2 decimal places", () => {
    expect(formatKpiValue(3.14159, "m")).toBe("3.14 m");
  });
});
