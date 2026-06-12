/**
 * Date Formatting Utility Tests
 *
 * Tests for the date formatting functions.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  formatDate,
  formatDateRange,
  getRelativeDate,
  getDaysUntil,
  isOverdue,
  getDaysSince,
  getTodayISO,
} from "../utils/date-formatting";

describe("Date Formatting Utilities", () => {
  // Mock date for consistent testing
  const mockDate = new Date("2026-01-15T12:00:00.000Z");

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(mockDate);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("formatDate", () => {
    it("should format date in short format by default", () => {
      const result = formatDate("2026-03-15");
      expect(result).toBe("Mar 15");
    });

    it("should format date in long format", () => {
      const result = formatDate("2026-03-15", "long");
      expect(result).toBe("March 15, 2026");
    });

    it("should format date in ISO format", () => {
      const result = formatDate("2026-03-15T10:30:00Z", "iso");
      expect(result).toBe("2026-03-15");
    });

    it("should format date in relative format", () => {
      // Today
      const today = formatDate("2026-01-15", "relative");
      expect(today).toBe("Today");

      // Yesterday
      const yesterday = formatDate("2026-01-14", "relative");
      expect(yesterday).toBe("Yesterday");

      // Tomorrow
      const tomorrow = formatDate("2026-01-16", "relative");
      expect(tomorrow).toBe("Tomorrow");
    });

    it("should handle Date objects", () => {
      const dateObj = new Date("2026-06-20");
      expect(formatDate(dateObj, "short")).toBe("Jun 20");
    });

    it("should return 'Invalid date' for invalid input", () => {
      expect(formatDate("not-a-date")).toBe("Invalid date");
      expect(formatDate("")).toBe("Invalid date");
    });
  });

  describe("formatDateRange", () => {
    it("should format range in same month", () => {
      const result = formatDateRange("2026-03-01", "2026-03-15");
      expect(result).toBe("Mar 1 - 15");
    });

    it("should format range in different months same year", () => {
      const result = formatDateRange("2026-01-15", "2026-03-20");
      expect(result).toBe("Jan 15 - Mar 20");
    });

    it("should format range in different years", () => {
      const result = formatDateRange("2025-12-15", "2026-01-20");
      expect(result).toBe("December 15, 2025 - January 20, 2026");
    });

    it("should handle Date objects", () => {
      const start = new Date("2026-06-01");
      const end = new Date("2026-06-30");
      expect(formatDateRange(start, end)).toBe("Jun 1 - 30");
    });
  });

  describe("getRelativeDate", () => {
    it("should return 'Today' for today", () => {
      expect(getRelativeDate("2026-01-15")).toBe("Today");
    });

    it("should return 'Yesterday' for yesterday", () => {
      expect(getRelativeDate("2026-01-14")).toBe("Yesterday");
    });

    it("should return 'Tomorrow' for tomorrow", () => {
      expect(getRelativeDate("2026-01-16")).toBe("Tomorrow");
    });

    it("should return '3d ago' for 3 days ago", () => {
      expect(getRelativeDate("2026-01-12")).toBe("3d ago");
    });

    it("should return 'In 3d' for 3 days from now", () => {
      expect(getRelativeDate("2026-01-18")).toBe("In 3d");
    });

    it("should return formatted date for older dates", () => {
      expect(getRelativeDate("2025-12-01")).toBe("Dec 1");
    });

    it("should return formatted date for far future dates", () => {
      expect(getRelativeDate("2026-03-01")).toBe("Mar 1");
    });
  });

  describe("getDaysUntil", () => {
    it("should return overdue status for past dates", () => {
      const result = getDaysUntil("2026-01-10");
      expect(result.days).toBe(-5);
      expect(result.label).toBe("5d overdue");
      expect(result.isOverdue).toBe(true);
      expect(result.color).toBe("text-red-500");
    });

    it("should return 'Due today' for today", () => {
      const result = getDaysUntil("2026-01-15");
      expect(result.days).toBe(0);
      expect(result.label).toBe("Due today");
      expect(result.isOverdue).toBe(false);
      expect(result.color).toBe("text-amber-500");
    });

    it("should return 'Due tomorrow' for tomorrow", () => {
      const result = getDaysUntil("2026-01-16");
      expect(result.days).toBe(1);
      expect(result.label).toBe("Due tomorrow");
      expect(result.isOverdue).toBe(false);
      expect(result.color).toBe("text-amber-500");
    });

    it("should return amber color for 2-3 days remaining", () => {
      const result = getDaysUntil("2026-01-17");
      expect(result.days).toBe(2);
      expect(result.label).toBe("2d remaining");
      expect(result.color).toBe("text-amber-500");
    });

    it("should return muted color for more than 3 days", () => {
      const result = getDaysUntil("2026-01-25");
      expect(result.days).toBe(10);
      expect(result.label).toBe("10d remaining");
      expect(result.color).toBe("text-muted-foreground");
    });
  });

  describe("isOverdue", () => {
    it("should return true for past dates", () => {
      expect(isOverdue("2026-01-10")).toBe(true);
      expect(isOverdue("2025-12-31")).toBe(true);
    });

    it("should return false for today", () => {
      expect(isOverdue("2026-01-15")).toBe(false);
    });

    it("should return false for future dates", () => {
      expect(isOverdue("2026-01-20")).toBe(false);
      expect(isOverdue("2027-01-01")).toBe(false);
    });

    it("should handle Date objects", () => {
      expect(isOverdue(new Date("2026-01-10"))).toBe(true);
      expect(isOverdue(new Date("2026-01-20"))).toBe(false);
    });
  });

  describe("getDaysSince", () => {
    it("should return 0 days for today", () => {
      const result = getDaysSince("2026-01-15");
      expect(result.days).toBe(0);
      expect(result.label).toBe("Today");
    });

    it("should return 1 day for yesterday", () => {
      const result = getDaysSince("2026-01-14");
      expect(result.days).toBe(1);
      expect(result.label).toBe("1 day");
    });

    it("should return plural days for older dates", () => {
      const result = getDaysSince("2026-01-10");
      expect(result.days).toBe(5);
      expect(result.label).toBe("5 days");
    });

    it("should handle Date objects", () => {
      const result = getDaysSince(new Date("2026-01-12"));
      expect(result.days).toBe(3);
      expect(result.label).toBe("3 days");
    });
  });

  describe("getTodayISO", () => {
    it("should return today in ISO format", () => {
      const result = getTodayISO();
      expect(result).toBe("2026-01-15");
    });

    it("should return YYYY-MM-DD format", () => {
      const result = getTodayISO();
      expect(result).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });
  });
});
