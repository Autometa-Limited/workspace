import { describe, it, expect } from "vitest";
import { getTagColor } from "../tag-color";

describe("getTagColor", () => {
  it("returns an object with bg, border, and fg fields", () => {
    const colors = getTagColor("bug");
    expect(colors).toHaveProperty("bg");
    expect(colors).toHaveProperty("border");
    expect(colors).toHaveProperty("fg");
  });

  it("normalises tag to lowercase + trimmed before lookup", () => {
    // "  Bug  " should map to the known "bug" colour (#d73a4a).
    expect(getTagColor("  Bug  ").fg).toBe("#d73a4a");
  });

  it("returns the declared hex for known tags", () => {
    expect(getTagColor("feature").fg).toBe("#0075ca");
    expect(getTagColor("docs").fg).toBe("#0e8a16");
    expect(getTagColor("critical").fg).toBe("#b60205");
  });

  it("collapses aliases to the same colour", () => {
    // bug / error / crash all map to #d73a4a.
    expect(getTagColor("bug").fg).toBe(getTagColor("error").fg);
    expect(getTagColor("error").fg).toBe(getTagColor("crash").fg);
    // ui / ux / design all map to #d4c5f9.
    expect(getTagColor("ui").fg).toBe(getTagColor("ux").fg);
    expect(getTagColor("ux").fg).toBe(getTagColor("design").fg);
  });

  it("returns a deterministic palette colour for unknown tags", () => {
    // Same input → same colour across calls.
    const first = getTagColor("completely-custom-tag");
    const again = getTagColor("completely-custom-tag");
    expect(first.fg).toBe(again.fg);
  });

  it("returns the bg / border as rgba() strings derived from the fg", () => {
    const { bg, border, fg } = getTagColor("feature"); // fg = #0075ca
    expect(bg).toMatch(/^rgba\(\d+, \d+, \d+, 0\.18\)$/);
    expect(border).toMatch(/^rgba\(\d+, \d+, \d+, 0\.5\)$/);
    // Hex → rgb: 0075ca → (0, 117, 202)
    expect(bg).toBe("rgba(0, 117, 202, 0.18)");
    expect(border).toBe("rgba(0, 117, 202, 0.5)");
    expect(fg).toBe("#0075ca");
  });
});
