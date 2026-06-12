import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  getBlockerAge,
  getResolutionDeadline,
  BLOCKER_STATUS_CONFIG,
  BLOCKER_PRIORITY_CONFIG,
} from "../blockers";

describe("BLOCKER_STATUS_CONFIG / BLOCKER_PRIORITY_CONFIG", () => {
  it("covers every BlockerStatus", () => {
    expect(Object.keys(BLOCKER_STATUS_CONFIG).sort()).toEqual(
      ["cancelled", "in_progress", "open", "resolved"].sort(),
    );
  });

  it("covers every BlockerPriority", () => {
    expect(Object.keys(BLOCKER_PRIORITY_CONFIG).sort()).toEqual(
      ["critical", "high", "low", "medium"].sort(),
    );
  });
});

describe("getBlockerAge", () => {
  const NOW = new Date("2026-04-24T12:00:00Z");

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns 'Today' for a same-day createdAt", () => {
    expect(getBlockerAge(NOW.toISOString())).toEqual({
      days: 0,
      label: "Today",
    });
  });

  it("returns '1 day' after 24+ hours", () => {
    expect(getBlockerAge("2026-04-23T12:00:00Z")).toEqual({
      days: 1,
      label: "1 day",
    });
  });

  it("returns 'N days' for older blockers", () => {
    expect(getBlockerAge("2026-04-17T12:00:00Z")).toEqual({
      days: 7,
      label: "7 days",
    });
  });
});

describe("getResolutionDeadline", () => {
  // Use a fixed "today" so daysRemaining math is stable.
  const NOW = new Date("2026-04-24T12:00:00Z");

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns null when no target date is set", () => {
    expect(getResolutionDeadline(null)).toBeNull();
  });

  // The implementation snaps "now" to local midnight via setHours(0,0,0,0),
  // so targets written in UTC can drift by a day depending on the machine's
  // timezone. Helper: build a target that's N days *after local midnight* of
  // NOW, which is stable across timezones.
  const daysFromNow = (n: number): string => {
    const t = new Date(NOW);
    t.setHours(0, 0, 0, 0);
    t.setDate(t.getDate() + n);
    return t.toISOString();
  };

  it("returns overdue label when target is in the past", () => {
    const r = getResolutionDeadline(daysFromNow(-4));
    expect(r?.isOverdue).toBe(true);
    expect(r?.label).toMatch(/overdue$/);
  });

  it("returns 'Due today' when target is same day as now", () => {
    const r = getResolutionDeadline(daysFromNow(0));
    expect(r?.isOverdue).toBe(false);
    expect(r?.label).toBe("Due today");
  });

  it("returns 'Due tomorrow' one day out", () => {
    const r = getResolutionDeadline(daysFromNow(1));
    expect(r?.isOverdue).toBe(false);
    expect(r?.label).toBe("Due tomorrow");
  });

  it("returns 'Nd remaining' for dates further out", () => {
    const r = getResolutionDeadline(daysFromNow(6));
    expect(r?.isOverdue).toBe(false);
    expect(r?.label).toBe("6d remaining");
  });
});
