import { describe, it, expect } from "vitest";
import { getTagColor } from "@/lib/tag-color";

describe("getTagColor", () => {
  it("returns bg/border/fg as rgba/hex strings", () => {
    const c = getTagColor("feature");
    expect(c.fg).toBe("#0075ca");
    expect(c.bg).toBe("rgba(0, 117, 202, 0.18)");
    expect(c.border).toBe("rgba(0, 117, 202, 0.5)");
  });

  it("maps known tags case-insensitively and trims", () => {
    expect(getTagColor("BUG").fg).toBe("#d73a4a");
    expect(getTagColor("  bug  ").fg).toBe("#d73a4a");
    // aliases share a colour
    expect(getTagColor("error").fg).toBe(getTagColor("bug").fg);
    expect(getTagColor("docs").fg).toBe(getTagColor("documentation").fg);
  });

  it("is deterministic for unknown tags (same tag → same colour)", () => {
    const a = getTagColor("zzz-unknown-tag");
    const b = getTagColor("zzz-unknown-tag");
    expect(a.fg).toBe(b.fg);
    expect(a.fg).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it("derives rgba channels from the resolved hex", () => {
    // critical = #b60205 → r=182 g=2 b=5
    const c = getTagColor("critical");
    expect(c.bg).toBe("rgba(182, 2, 5, 0.18)");
  });

  it("handles empty string without throwing", () => {
    const c = getTagColor("");
    expect(c.fg).toMatch(/^#[0-9a-f]{6}$/i);
  });
});
