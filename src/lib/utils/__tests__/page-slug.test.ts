import { describe, it, expect } from "vitest";
import {
  toUrlSlug,
  compactUuid,
  expandUuid,
  buildPageSlug,
  resolvePageId,
  workspacePageHref,
} from "../page-slug";

describe("toUrlSlug", () => {
  it("lowercases and hyphenates spaces", () => {
    expect(toUrlSlug("Content Pipeline")).toBe("content-pipeline");
  });

  it("strips characters outside [a-z 0-9 space hyphen]", () => {
    expect(toUrlSlug("Hello, World! 2026")).toBe("hello-world-2026");
  });

  it("collapses runs of whitespace into a single hyphen", () => {
    expect(toUrlSlug("Foo   Bar")).toBe("foo-bar");
  });

  it("collapses runs of hyphens", () => {
    expect(toUrlSlug("foo---bar")).toBe("foo-bar");
  });

  it("trims leading / trailing hyphens", () => {
    expect(toUrlSlug("---foo---")).toBe("foo");
  });

  it("falls back to 'untitled' for empty input", () => {
    expect(toUrlSlug("")).toBe("untitled");
    expect(toUrlSlug("   ")).toBe("untitled");
    expect(toUrlSlug(null)).toBe("untitled");
    expect(toUrlSlug(undefined)).toBe("untitled");
  });

  it("falls back to 'untitled' when every character is stripped", () => {
    expect(toUrlSlug("!!!")).toBe("untitled");
  });
});

describe("compactUuid", () => {
  it("strips every dash", () => {
    expect(compactUuid("a0000001-0000-0000-0000-000000000001")).toBe(
      "a0000001000000000000000000000001",
    );
  });

  it("is a no-op on an already-compact string", () => {
    expect(compactUuid("abcdef0123456789abcdef0123456789")).toBe(
      "abcdef0123456789abcdef0123456789",
    );
  });
});

describe("expandUuid", () => {
  it("inserts dashes in standard UUID positions", () => {
    expect(expandUuid("a0000001000000000000000000000001")).toBe(
      "a0000001-0000-0000-0000-000000000001",
    );
  });

  it("lowercases the result", () => {
    expect(expandUuid("ABCDEF0123456789ABCDEF0123456789")).toBe(
      "abcdef01-2345-6789-abcd-ef0123456789",
    );
  });

  it("returns null for non-hex input", () => {
    expect(expandUuid("not-a-compact-uuid")).toBeNull();
  });

  it("returns null for wrong length", () => {
    expect(expandUuid("abcd")).toBeNull();
    expect(expandUuid("a".repeat(31))).toBeNull();
    expect(expandUuid("a".repeat(33))).toBeNull();
  });
});

describe("buildPageSlug", () => {
  it("joins title slug and compact UUID with a hyphen", () => {
    expect(
      buildPageSlug("Content Pipeline", "a0000001-0000-0000-0000-000000000001"),
    ).toBe("content-pipeline-a0000001000000000000000000000001");
  });

  it("uses 'untitled' when title is null", () => {
    expect(buildPageSlug(null, "a0000001-0000-0000-0000-000000000001")).toBe(
      "untitled-a0000001000000000000000000000001",
    );
  });
});

describe("resolvePageId", () => {
  it("returns full UUID unchanged when segment is already a UUID", () => {
    const uuid = "a0000001-0000-0000-0000-000000000001";
    expect(resolvePageId(uuid)).toBe(uuid);
  });

  it("lowercases a mixed-case full UUID", () => {
    expect(resolvePageId("A0000001-0000-0000-0000-000000000001")).toBe(
      "a0000001-0000-0000-0000-000000000001",
    );
  });

  it("extracts and expands the trailing compact UUID from a Notion-style slug", () => {
    expect(
      resolvePageId("content-pipeline-a0000001000000000000000000000001"),
    ).toBe("a0000001-0000-0000-0000-000000000001");
  });

  it("returns null when the segment has no compact UUID suffix", () => {
    expect(resolvePageId("plain-text")).toBeNull();
  });

  it("returns null for empty input", () => {
    expect(resolvePageId("")).toBeNull();
  });
});

describe("workspacePageHref", () => {
  // The standalone workspace uses a clean /workspace/<slug> URL — the orgSlug
  // arg is kept for signature compatibility but no longer appears in the path.
  it("builds the clean workspace URL (no /org segment)", () => {
    expect(
      workspacePageHref("ai-labs", {
        id: "a0000001-0000-0000-0000-000000000001",
        title: "Content Pipeline",
      }),
    ).toBe(
      "/workspace/content-pipeline-a0000001000000000000000000000001",
    );
  });

  it("falls back to 'untitled' when title is missing", () => {
    expect(
      workspacePageHref("ai-labs", {
        id: "a0000001-0000-0000-0000-000000000001",
      }),
    ).toBe("/workspace/untitled-a0000001000000000000000000000001");
  });
});
