import { describe, it, expect } from "vitest";
import {
  parseDateValue,
  composeDateValue,
  formatDateValue,
  formatDateStart,
  toInputDate,
  toInputTime,
  fromInputs,
} from "../date-property";

describe("parseDateValue", () => {
  it("returns null for empty / undefined / null", () => {
    expect(parseDateValue(null)).toBeNull();
    expect(parseDateValue(undefined)).toBeNull();
    expect(parseDateValue("")).toBeNull();
  });

  it("parses legacy ISO string shape", () => {
    const v = parseDateValue("2026-05-17T14:30:00Z");
    expect(v).toEqual({ start: "2026-05-17T14:30:00Z" });
  });

  it("parses date-only legacy string", () => {
    const v = parseDateValue("2026-05-17");
    expect(v?.start).toBe("2026-05-17");
  });

  it("parses new object shape with all fields", () => {
    const v = parseDateValue({
      start: "2026-05-17",
      end: "2026-05-20",
      include_time: true,
      timezone: "Asia/Karachi",
    });
    expect(v).toEqual({
      start: "2026-05-17",
      end: "2026-05-20",
      include_time: true,
      timezone: "Asia/Karachi",
    });
  });

  it("parses object with only start", () => {
    const v = parseDateValue({ start: "2026-05-17" });
    expect(v?.start).toBe("2026-05-17");
    expect(v?.end).toBeNull();
  });

  it("treats empty-string end as null", () => {
    const v = parseDateValue({ start: "2026-05-17", end: "" });
    expect(v?.end).toBeNull();
  });

  it("treats empty-string timezone as null", () => {
    const v = parseDateValue({ start: "2026-05-17", timezone: "" });
    expect(v?.timezone).toBeNull();
  });

  it("returns null when start is missing in object", () => {
    expect(parseDateValue({ end: "2026-05-17" })).toBeNull();
    expect(parseDateValue({})).toBeNull();
  });

  it("returns null when start is empty string in object", () => {
    expect(parseDateValue({ start: "" })).toBeNull();
  });

  it("returns null for numbers / booleans / arrays", () => {
    expect(parseDateValue(123)).toBeNull();
    expect(parseDateValue(true)).toBeNull();
    // Arrays are typeof "object" so they hit the object branch but
    // .start is undefined → null.
    expect(parseDateValue(["2026-05-17"])).toBeNull();
  });

  it("ignores non-boolean include_time", () => {
    const v = parseDateValue({ start: "2026-05-17", include_time: "yes" });
    expect(v?.include_time).toBeUndefined();
  });
});

describe("composeDateValue", () => {
  it("returns null for null start", () => {
    expect(composeDateValue(null)).toBeNull();
    expect(composeDateValue("")).toBeNull();
  });

  it("returns bare string when no end / time / tz set", () => {
    // Keeps backwards-compat shape — no object bloat on simple values.
    expect(composeDateValue("2026-05-17")).toBe("2026-05-17");
  });

  it("returns object with end when end set", () => {
    expect(composeDateValue("2026-05-17", { end: "2026-05-20" })).toEqual({
      start: "2026-05-17",
      end: "2026-05-20",
    });
  });

  it("returns object with include_time when time enabled", () => {
    expect(composeDateValue("2026-05-17", { includeTime: true })).toEqual({
      start: "2026-05-17",
      include_time: true,
    });
  });

  it("returns object with timezone when tz set", () => {
    expect(
      composeDateValue("2026-05-17", { timezone: "Asia/Karachi" }),
    ).toEqual({
      start: "2026-05-17",
      timezone: "Asia/Karachi",
    });
  });

  it("combines end + time + tz into one object", () => {
    expect(
      composeDateValue("2026-05-17T14:00:00Z", {
        end: "2026-05-20T16:00:00Z",
        includeTime: true,
        timezone: "Asia/Karachi",
      }),
    ).toEqual({
      start: "2026-05-17T14:00:00Z",
      end: "2026-05-20T16:00:00Z",
      include_time: true,
      timezone: "Asia/Karachi",
    });
  });

  it("ignores empty options.end / timezone (treats as not-set)", () => {
    expect(
      composeDateValue("2026-05-17", { end: "", timezone: "" }),
    ).toBe("2026-05-17");
  });
});

describe("formatDateValue", () => {
  it("returns empty string for null", () => {
    expect(formatDateValue(null)).toBe("");
  });

  it("formats single date in en-US default", () => {
    const out = formatDateValue({ start: "2026-05-17T00:00:00Z" });
    expect(out).toMatch(/May 1[67], 2026/); // tz can shift by a day
  });

  it("formats range with arrow separator", () => {
    const out = formatDateValue({
      start: "2026-05-17T00:00:00Z",
      end: "2026-05-20T00:00:00Z",
    });
    expect(out).toContain("→");
    expect(out).toMatch(/2026/);
  });

  it("includes time when include_time set on value", () => {
    const out = formatDateValue({
      start: "2026-05-17T14:30:00Z",
      include_time: true,
    });
    // 2:30 or 14:30 depending on locale formatting — just confirm one
    // of them is present.
    expect(out).toMatch(/\d{1,2}:\d{2}/);
  });

  it("falls back to property options.include_time when value omits it", () => {
    const out = formatDateValue(
      { start: "2026-05-17T14:30:00Z" },
      { include_time: true },
    );
    expect(out).toMatch(/\d{1,2}:\d{2}/);
  });

  it("returns the raw iso when Date constructor produces NaN", () => {
    const out = formatDateValue({ start: "not-a-date" });
    expect(out).toBe("not-a-date");
  });
});

describe("formatDateStart", () => {
  it("returns empty for null / undefined", () => {
    expect(formatDateStart(null)).toBe("");
    expect(formatDateStart(undefined)).toBe("");
    expect(formatDateStart("")).toBe("");
  });

  it("formats legacy string into Jan 5, 2026 style", () => {
    const out = formatDateStart("2026-05-17T00:00:00Z");
    expect(out).toMatch(/May 1[67], 2026/);
  });

  it("formats new object shape using only the start", () => {
    const out = formatDateStart({
      start: "2026-05-17T00:00:00Z",
      end: "2026-05-20T00:00:00Z",
      include_time: true,
    });
    // No arrow even though end was set — formatDateStart deliberately
    // strips end / time / tz for compact chip rendering.
    expect(out).not.toContain("→");
    expect(out).not.toMatch(/\d{1,2}:\d{2}/);
  });
});

describe("toInputDate", () => {
  it("returns empty for null / undefined", () => {
    expect(toInputDate(null)).toBe("");
    expect(toInputDate(undefined)).toBe("");
    expect(toInputDate("")).toBe("");
  });

  it("returns YYYY-MM-DD for valid ISO", () => {
    expect(toInputDate("2026-05-17T14:30:00Z")).toBe("2026-05-17");
  });

  it("returns empty for unparseable input", () => {
    expect(toInputDate("garbage")).toBe("");
  });
});

describe("toInputTime", () => {
  it("returns HH:MM in UTC", () => {
    expect(toInputTime("2026-05-17T14:30:00Z")).toBe("14:30");
    expect(toInputTime("2026-05-17T01:05:00Z")).toBe("01:05");
  });

  it("returns 00:00 for date-only iso", () => {
    expect(toInputTime("2026-05-17T00:00:00Z")).toBe("00:00");
  });

  it("returns empty for null / undefined / unparseable", () => {
    expect(toInputTime(null)).toBe("");
    expect(toInputTime(undefined)).toBe("");
    expect(toInputTime("garbage")).toBe("");
  });
});

describe("fromInputs", () => {
  it("returns null when date is empty", () => {
    expect(fromInputs("", null)).toBeNull();
    expect(fromInputs("", "14:30")).toBeNull();
  });

  it("emits midnight UTC when time omitted", () => {
    expect(fromInputs("2026-05-17", null)).toBe("2026-05-17T00:00:00Z");
  });

  it("combines date + time into UTC iso", () => {
    expect(fromInputs("2026-05-17", "14:30")).toBe("2026-05-17T14:30:00Z");
  });

  it("treats empty-string time the same as midnight", () => {
    expect(fromInputs("2026-05-17", "")).toBe("2026-05-17T00:00:00Z");
  });
});

describe("round-trip: compose → parse", () => {
  it("legacy string survives unchanged", () => {
    const composed = composeDateValue("2026-05-17");
    const parsed = parseDateValue(composed);
    expect(parsed?.start).toBe("2026-05-17");
  });

  it("object shape survives unchanged", () => {
    const composed = composeDateValue("2026-05-17T14:00:00Z", {
      end: "2026-05-20T16:00:00Z",
      includeTime: true,
      timezone: "Asia/Karachi",
    });
    const parsed = parseDateValue(composed);
    expect(parsed).toEqual({
      start: "2026-05-17T14:00:00Z",
      end: "2026-05-20T16:00:00Z",
      include_time: true,
      timezone: "Asia/Karachi",
    });
  });
});
