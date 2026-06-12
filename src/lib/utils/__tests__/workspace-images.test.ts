import { describe, it, expect } from "vitest";
import { dedupeImageBlocks } from "../workspace-images";

// The "Reference an image" picker enumerates org images from workspace_blocks
// image rows. The same file can back many blocks, so the list must dedupe by
// URL while preserving the (newest-first) input order.

const row = (url: unknown, name?: unknown, created_at = "2026-06-01T00:00:00Z") => ({
  properties: url === undefined ? null : { url, name },
  created_at,
});

describe("dedupeImageBlocks", () => {
  it("maps url + name and preserves input order", () => {
    const out = dedupeImageBlocks([
      row("https://x/a.png", "A.png", "2026-06-03T00:00:00Z"),
      row("https://x/b.png", "B.png", "2026-06-02T00:00:00Z"),
    ]);
    expect(out).toEqual([
      { url: "https://x/a.png", name: "A.png", createdAt: "2026-06-03T00:00:00Z" },
      { url: "https://x/b.png", name: "B.png", createdAt: "2026-06-02T00:00:00Z" },
    ]);
  });

  it("collapses duplicate URLs, keeping the first (newest) occurrence", () => {
    const out = dedupeImageBlocks([
      row("https://x/a.png", "newest.png", "2026-06-03T00:00:00Z"),
      row("https://x/a.png", "older-copy.png", "2026-05-01T00:00:00Z"),
      row("https://x/b.png", "B.png"),
    ]);
    expect(out.map((i) => i.url)).toEqual(["https://x/a.png", "https://x/b.png"]);
    expect(out[0].name).toBe("newest.png");
  });

  it("falls back to 'Untitled image' for missing/blank names", () => {
    expect(dedupeImageBlocks([row("https://x/a.png")])[0].name).toBe(
      "Untitled image",
    );
    expect(dedupeImageBlocks([row("https://x/a.png", "  ")])[0].name).toBe(
      "Untitled image",
    );
  });

  it("skips rows without a usable string url", () => {
    const out = dedupeImageBlocks([
      row(undefined),
      row(""),
      row(42),
      row("https://x/ok.png", "ok.png"),
    ]);
    expect(out).toEqual([
      { url: "https://x/ok.png", name: "ok.png", createdAt: "2026-06-01T00:00:00Z" },
    ]);
  });

  it("respects the limit", () => {
    const rows = Array.from({ length: 150 }, (_, i) => row(`https://x/${i}.png`, `${i}`));
    expect(dedupeImageBlocks(rows, 100)).toHaveLength(100);
  });

  it("tolerates a null/empty created_at", () => {
    const out = dedupeImageBlocks([{ properties: { url: "https://x/a.png" } }]);
    expect(out[0].createdAt).toBe("");
  });
});
