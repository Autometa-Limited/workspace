import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  calculatePeriodProgress,
  getPeriodStatusLabel,
} from "../period-helpers";

describe("calculatePeriodProgress", () => {
  // Fixed "now" so the elapsed/total math is deterministic across environments.
  const FIXED_NOW = new Date("2026-02-15T12:00:00Z");

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(FIXED_NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns 0 when start date is missing", () => {
    expect(calculatePeriodProgress(null, "2026-03-31")).toBe(0);
  });

  it("returns 0 when end date is missing", () => {
    expect(calculatePeriodProgress("2026-01-01", null)).toBe(0);
  });

  it("returns 0 when both dates are missing", () => {
    expect(calculatePeriodProgress(null, null)).toBe(0);
  });

  it("returns 0 when now is before the start date", () => {
    expect(calculatePeriodProgress("2026-06-01", "2026-12-31")).toBe(0);
  });

  it("returns 100 when now is past the end date", () => {
    expect(calculatePeriodProgress("2025-01-01", "2025-12-31")).toBe(100);
  });

  it("returns a rounded percentage mid-period", () => {
    // Q1 2026 is 90 days; FIXED_NOW is ~45 days in → ~50%.
    const pct = calculatePeriodProgress("2026-01-01", "2026-03-31");
    expect(pct).toBeGreaterThan(40);
    expect(pct).toBeLessThan(60);
  });

  it("rounds (doesn't floor) the percentage", () => {
    // 1-day window, 12h elapsed → 50%.
    const pct = calculatePeriodProgress(
      "2026-02-15T00:00:00Z",
      "2026-02-16T00:00:00Z",
    );
    expect(pct).toBe(50);
  });
});

describe("getPeriodStatusLabel", () => {
  const FIXED_NOW = new Date("2026-02-15T12:00:00Z");

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(FIXED_NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns 'Ongoing' when status='active' and no dates are set", () => {
    expect(getPeriodStatusLabel("active", null, null)).toBe("Ongoing");
  });

  it("echoes a non-active status when dates are missing", () => {
    expect(getPeriodStatusLabel("archived", null, null)).toBe("archived");
    expect(getPeriodStatusLabel("draft", null, null)).toBe("draft");
  });

  it("returns 'Upcoming' when now is before the start date", () => {
    expect(getPeriodStatusLabel("active", "2026-06-01", "2026-12-31")).toBe(
      "Upcoming",
    );
  });

  it("returns 'Completed' when now is past the end date", () => {
    expect(getPeriodStatusLabel("active", "2025-01-01", "2025-12-31")).toBe(
      "Completed",
    );
  });

  it("returns 'Active' when now falls inside the range", () => {
    expect(getPeriodStatusLabel("active", "2026-01-01", "2026-03-31")).toBe(
      "Active",
    );
  });

  it("uses the date range over the input status for in-range periods", () => {
    // Even if status says draft, if today is within the window the UI label is Active.
    expect(getPeriodStatusLabel("draft", "2026-01-01", "2026-03-31")).toBe(
      "Active",
    );
  });
});
