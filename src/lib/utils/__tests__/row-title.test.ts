import { describe, it, expect } from "vitest";
import { defaultRowTitle } from "../row-title";

// New database rows must default to "New Page", never "Untitled" — the
// placeholder "Untitled" (used as the optimistic title while navigating) is
// treated the same as no title at all.

describe("defaultRowTitle", () => {
  it("keeps a real user-supplied title", () => {
    expect(defaultRowTitle("Q3 Launch Plan")).toBe("Q3 Launch Plan");
  });

  it('replaces the placeholder "Untitled" with "New Page"', () => {
    expect(defaultRowTitle("Untitled")).toBe("New Page");
  });

  it("defaults empty / missing titles to New Page", () => {
    expect(defaultRowTitle("")).toBe("New Page");
    expect(defaultRowTitle(null)).toBe("New Page");
    expect(defaultRowTitle(undefined)).toBe("New Page");
  });

  it("uses the template-name fallback when one is given (from-template path)", () => {
    expect(defaultRowTitle("Untitled", "Bug Report")).toBe("Bug Report");
    expect(defaultRowTitle("", "Bug Report")).toBe("Bug Report");
  });

  it("a real title still wins over the template fallback", () => {
    expect(defaultRowTitle("My Custom Row", "Bug Report")).toBe(
      "My Custom Row",
    );
  });
});
