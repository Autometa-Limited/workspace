import { describe, it, expect } from "vitest";
import {
  formatDate,
  formatDateRange,
  getRelativeDate,
  getDaysUntil,
  isOverdue,
  getDaysSince,
  getTodayISO,
} from "@/lib/utils/date-formatting";

// Build a date offset from "now" by whole days so the relative helpers are
// deterministic regardless of when the suite runs.
function daysFromNow(n: number): Date {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d;
}

describe("formatDate", () => {
  it("returns 'Invalid date' for unparseable input", () => {
    expect(formatDate("not-a-date")).toBe("Invalid date");
  });
  it("formats short / long / iso", () => {
    expect(formatDate("2026-03-05", "short")).toMatch(/Mar/);
    expect(formatDate("2026-03-05", "long")).toMatch(/March.*2026/);
    expect(formatDate("2026-03-05T10:00:00Z", "iso")).toBe("2026-03-05");
  });
  it("accepts a Date object", () => {
    expect(formatDate(new Date("2026-01-15"), "iso")).toBe("2026-01-15");
  });
});

describe("formatDateRange", () => {
  it("same month → 'Mon d - d'", () => {
    expect(formatDateRange("2026-03-01", "2026-03-15")).toBe("Mar 1 - 15");
  });
  it("same year, different month → 'Mon d - Mon d'", () => {
    expect(formatDateRange("2026-01-01", "2026-02-15")).toBe("Jan 1 - Feb 15");
  });
  it("different year → full long dates", () => {
    const out = formatDateRange("2025-12-20", "2026-01-05");
    expect(out).toMatch(/December.*2025.*January.*2026/);
  });
});

describe("getRelativeDate", () => {
  it("labels today / yesterday / tomorrow", () => {
    expect(getRelativeDate(daysFromNow(0))).toBe("Today");
    expect(getRelativeDate(daysFromNow(-1))).toBe("Yesterday");
    expect(getRelativeDate(daysFromNow(1))).toBe("Tomorrow");
  });
  it("uses 'Nd ago' / 'In Nd' within a week", () => {
    expect(getRelativeDate(daysFromNow(-3))).toBe("3d ago");
    expect(getRelativeDate(daysFromNow(4))).toBe("In 4d");
  });
  it("falls back to short date beyond a week", () => {
    expect(getRelativeDate(daysFromNow(-30))).not.toMatch(/ago|Today/);
  });
});

describe("getDaysUntil", () => {
  it("overdue past date", () => {
    const r = getDaysUntil(daysFromNow(-2));
    expect(r.isOverdue).toBe(true);
    expect(r.label).toMatch(/overdue/);
    expect(r.days).toBeLessThan(0);
  });
  it("due today / tomorrow", () => {
    expect(getDaysUntil(daysFromNow(0)).label).toBe("Due today");
    expect(getDaysUntil(daysFromNow(1)).label).toBe("Due tomorrow");
  });
  it("remaining within and beyond 3 days", () => {
    expect(getDaysUntil(daysFromNow(2)).label).toBe("2d remaining");
    const far = getDaysUntil(daysFromNow(10));
    expect(far.label).toBe("10d remaining");
    expect(far.color).toBe("text-muted-foreground");
  });
});

describe("isOverdue", () => {
  it("true for past, false for today/future", () => {
    expect(isOverdue(daysFromNow(-1))).toBe(true);
    expect(isOverdue(daysFromNow(0))).toBe(false);
    expect(isOverdue(daysFromNow(1))).toBe(false);
  });
});

describe("getDaysSince", () => {
  it("today / 1 day / N days", () => {
    expect(getDaysSince(daysFromNow(0)).label).toBe("Today");
    expect(getDaysSince(daysFromNow(-1)).label).toBe("1 day");
    expect(getDaysSince(daysFromNow(-5)).label).toBe("5 days");
  });
});

describe("getTodayISO", () => {
  it("returns YYYY-MM-DD", () => {
    expect(getTodayISO()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
