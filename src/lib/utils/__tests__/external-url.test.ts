import { describe, it, expect } from "vitest";
import { normalizeExternalUrl } from "../external-url";

describe("normalizeExternalUrl", () => {
  it("returns empty string for null / undefined / blank input", () => {
    expect(normalizeExternalUrl(null)).toBe("");
    expect(normalizeExternalUrl(undefined)).toBe("");
    expect(normalizeExternalUrl("")).toBe("");
    expect(normalizeExternalUrl("   ")).toBe("");
  });

  it("prepends https:// to bare hosts (the database 'url' field bug)", () => {
    expect(normalizeExternalUrl("www.abc.com")).toBe("https://www.abc.com");
    expect(normalizeExternalUrl("example.com")).toBe("https://example.com");
    expect(normalizeExternalUrl("autometa.dev/blog")).toBe(
      "https://autometa.dev/blog",
    );
  });

  it("leaves already-prefixed http(s) URLs untouched", () => {
    expect(normalizeExternalUrl("http://example.com")).toBe(
      "http://example.com",
    );
    expect(normalizeExternalUrl("https://example.com/path?q=1")).toBe(
      "https://example.com/path?q=1",
    );
  });

  it("leaves other schemes (mailto, tel, ftp, ws, file) alone", () => {
    expect(normalizeExternalUrl("mailto:a@b.com")).toBe("mailto:a@b.com");
    expect(normalizeExternalUrl("tel:+12025550100")).toBe("tel:+12025550100");
    expect(normalizeExternalUrl("ftp://files.example.com")).toBe(
      "ftp://files.example.com",
    );
    expect(normalizeExternalUrl("ws://socket.example.com")).toBe(
      "ws://socket.example.com",
    );
    expect(normalizeExternalUrl("file:///c:/x.txt")).toBe("file:///c:/x.txt");
  });

  it("leaves in-app paths and fragments alone", () => {
    expect(normalizeExternalUrl("/org/ai-labs/workspace/123")).toBe(
      "/org/ai-labs/workspace/123",
    );
    expect(normalizeExternalUrl("#section")).toBe("#section");
  });

  it("trims surrounding whitespace before classifying", () => {
    expect(normalizeExternalUrl("  www.abc.com  ")).toBe("https://www.abc.com");
    expect(normalizeExternalUrl(" https://x.com ")).toBe("https://x.com");
  });

  it("coerces non-string values defensively", () => {
    expect(normalizeExternalUrl(42)).toBe("https://42");
    expect(normalizeExternalUrl({ toString: () => "ex.com" })).toBe(
      "https://ex.com",
    );
  });
});
