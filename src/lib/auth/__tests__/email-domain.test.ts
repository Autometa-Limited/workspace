import { describe, it, expect } from "vitest";
import { parseAllowedDomains, isAllowedEmail } from "@/lib/auth/email-domain";

describe("parseAllowedDomains", () => {
  it("splits, trims, lowercases, drops blanks", () => {
    expect(parseAllowedDomains(" Autometa.dev, naxen.ai ,")).toEqual([
      "autometa.dev",
      "naxen.ai",
    ]);
  });
  it("returns [] for empty/unset", () => {
    expect(parseAllowedDomains(undefined)).toEqual([]);
    expect(parseAllowedDomains(null)).toEqual([]);
    expect(parseAllowedDomains("")).toEqual([]);
  });
});

describe("isAllowedEmail (fail-closed)", () => {
  const allowed = ["autometa.dev"];
  it("allows a matching domain (case-insensitive)", () => {
    expect(isAllowedEmail("a@autometa.dev", allowed)).toBe(true);
    expect(isAllowedEmail("A@AUTOMETA.DEV", allowed)).toBe(true);
  });
  it("rejects non-matching domain", () => {
    expect(isAllowedEmail("a@evil.com", allowed)).toBe(false);
  });
  it("rejects empty allowlist (fail-closed)", () => {
    expect(isAllowedEmail("a@autometa.dev", [])).toBe(false);
  });
  it("rejects null / malformed emails", () => {
    expect(isAllowedEmail(null, allowed)).toBe(false);
    expect(isAllowedEmail("no-at-sign", allowed)).toBe(false);
    expect(isAllowedEmail("trailing@", allowed)).toBe(false);
  });
});
