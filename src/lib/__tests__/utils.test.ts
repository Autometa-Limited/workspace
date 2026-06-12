import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { cn, formatDistanceToNow } from "../utils";

describe("cn (className merger)", () => {
  it("concatenates plain class strings", () => {
    expect(cn("foo", "bar")).toBe("foo bar");
  });

  it("drops falsy entries", () => {
    expect(cn("foo", undefined, null, false && "hidden", "bar")).toBe(
      "foo bar",
    );
  });

  it("supports the clsx conditional object shape", () => {
    expect(cn("base", { active: true, disabled: false })).toBe("base active");
  });

  it("tailwind-merges conflicting utilities (last wins)", () => {
    // p-2 and p-4 both target padding; twMerge should keep the last.
    expect(cn("p-2", "p-4")).toBe("p-4");
  });

  it("returns an empty string when given nothing", () => {
    expect(cn()).toBe("");
  });
});

describe("formatDistanceToNow", () => {
  const FIXED_NOW = new Date("2026-04-24T12:00:00Z");

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(FIXED_NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns 'just now' for anything under a minute", () => {
    expect(formatDistanceToNow("2026-04-24T11:59:30Z")).toBe("just now");
    expect(formatDistanceToNow(FIXED_NOW.toISOString())).toBe("just now");
  });

  it("formats whole minutes with 'm ago'", () => {
    expect(formatDistanceToNow("2026-04-24T11:55:00Z")).toBe("5m ago");
    expect(formatDistanceToNow("2026-04-24T11:01:00Z")).toBe("59m ago");
  });

  it("formats whole hours with 'h ago'", () => {
    expect(formatDistanceToNow("2026-04-24T10:00:00Z")).toBe("2h ago");
    expect(formatDistanceToNow("2026-04-23T13:00:00Z")).toBe("23h ago");
  });

  it("formats whole days with 'd ago'", () => {
    expect(formatDistanceToNow("2026-04-22T12:00:00Z")).toBe("2d ago");
    // 29 days back still rendered in days.
    expect(formatDistanceToNow("2026-03-26T12:00:00Z")).toBe("29d ago");
  });

  it("formats 30+ days with 'mo ago'", () => {
    // 60 days before → ~2 months ago.
    const sixtyDaysBack = new Date(
      FIXED_NOW.getTime() - 60 * 24 * 60 * 60 * 1000,
    ).toISOString();
    expect(formatDistanceToNow(sixtyDaysBack)).toBe("2mo ago");
  });
});
