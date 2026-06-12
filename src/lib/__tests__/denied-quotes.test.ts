import { describe, it, expect, vi } from "vitest";
import { deniedQuotes, randomDenied } from "../denied-quotes";

describe("deniedQuotes", () => {
  it("has at least one quote (shouldn't accidentally ship empty)", () => {
    expect(deniedQuotes.length).toBeGreaterThan(0);
  });

  it("every quote is a non-empty string", () => {
    for (const q of deniedQuotes) {
      expect(typeof q).toBe("string");
      expect(q.length).toBeGreaterThan(0);
    }
  });
});

describe("randomDenied", () => {
  it("returns a string from the quotes list", () => {
    const result = randomDenied();
    expect(deniedQuotes).toContain(result);
  });

  it("picks by index via Math.random (reproducible with stubbed RNG)", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    expect(randomDenied()).toBe(deniedQuotes[0]);

    vi.spyOn(Math, "random").mockReturnValue(0.999);
    expect(randomDenied()).toBe(deniedQuotes[deniedQuotes.length - 1]);

    vi.restoreAllMocks();
  });
});
