import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  isFlagEnabled,
  invalidateFlagCache,
  trackMigrationCall,
} from "../migration-flags";

vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: vi.fn(),
}));

import { createAdminClient } from "@/lib/supabase/server";

// Helper: build a one-row supabase mock for the flag lookup.
function flagSupabase(enabled: boolean | null) {
  return {
    from: vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          maybeSingle: vi
            .fn()
            .mockResolvedValue({
              data: enabled === null ? null : { enabled },
              error: null,
            }),
        }),
      }),
      insert: vi.fn().mockResolvedValue({ error: null }),
    }),
  };
}

describe("isFlagEnabled", () => {
  beforeEach(() => {
    invalidateFlagCache();
    vi.mocked(createAdminClient).mockReset();
  });

  it("returns true when the flag row is enabled", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(createAdminClient).mockResolvedValue(flagSupabase(true) as any);
    const result = await isFlagEnabled("WORKSPACE_READ_PAGE_BLOCKS");
    expect(result).toBe(true);
  });

  it("returns false when the flag row is disabled", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(createAdminClient).mockResolvedValue(flagSupabase(false) as any);
    const result = await isFlagEnabled("WORKSPACE_READ_DATABASE_ROWS");
    expect(result).toBe(false);
  });

  it("falls back to ENV when DB row missing", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(createAdminClient).mockResolvedValue(flagSupabase(null) as any);
    process.env.WORKSPACE_READ_SEARCH = "on";
    try {
      expect(await isFlagEnabled("WORKSPACE_READ_SEARCH")).toBe(true);
    } finally {
      delete process.env.WORKSPACE_READ_SEARCH;
    }
  });

  it("falls back to ENV with default OFF when env not set + DB missing", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(createAdminClient).mockResolvedValue(flagSupabase(null) as any);
    delete process.env.WORKSPACE_READ_BACKLINKS;
    expect(await isFlagEnabled("WORKSPACE_READ_BACKLINKS")).toBe(false);
  });

  it("caches the result for subsequent calls within TTL", async () => {
    const supabase = flagSupabase(true);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(createAdminClient).mockResolvedValue(supabase as any);
    await isFlagEnabled("WORKSPACE_READ_BLOCK_COMMENTS");
    await isFlagEnabled("WORKSPACE_READ_BLOCK_COMMENTS");
    // createAdminClient was called once — second call hit the cache.
    expect(vi.mocked(createAdminClient).mock.calls.length).toBe(1);
  });

  it("invalidateFlagCache for one flag forces re-read", async () => {
    const supabase = flagSupabase(true);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(createAdminClient).mockResolvedValue(supabase as any);
    await isFlagEnabled("WORKSPACE_READ_DATABASE_FKS");
    invalidateFlagCache("WORKSPACE_READ_DATABASE_FKS");
    await isFlagEnabled("WORKSPACE_READ_DATABASE_FKS");
    expect(vi.mocked(createAdminClient).mock.calls.length).toBe(2);
  });

  it("invalidateFlagCache() with no arg clears the entire cache", async () => {
    const supabase = flagSupabase(true);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(createAdminClient).mockResolvedValue(supabase as any);
    await isFlagEnabled("WORKSPACE_READ_BLOCK_COMMENTS");
    await isFlagEnabled("WORKSPACE_READ_DATABASE_ROWS");
    invalidateFlagCache(); // clear all
    await isFlagEnabled("WORKSPACE_READ_BLOCK_COMMENTS");
    expect(vi.mocked(createAdminClient).mock.calls.length).toBeGreaterThan(2);
  });

  it("falls back to ENV when DB lookup throws", async () => {
    const supabase = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi
              .fn()
              .mockResolvedValue({ data: null, error: new Error("nope") }),
          }),
        }),
      }),
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(createAdminClient).mockResolvedValue(supabase as any);
    process.env.WORKSPACE_READ_PAGE_BLOCKS = "on";
    try {
      expect(await isFlagEnabled("WORKSPACE_READe_PAGE_BLOCKS" as never)).toBe(
        false,
      );
      expect(await isFlagEnabled("WORKSPACE_READ_PAGE_BLOCKS")).toBe(true);
    } finally {
      delete process.env.WORKSPACE_READ_PAGE_BLOCKS;
    }
  });
});

describe("trackMigrationCall", () => {
  beforeEach(() => {
    vi.mocked(createAdminClient).mockReset();
  });
  afterEach(() => {
    invalidateFlagCache();
  });

  it("returns the wrapped fn's value on success", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(createAdminClient).mockResolvedValue(flagSupabase(true) as any);
    const result = await trackMigrationCall(
      "WORKSPACE_READ_SEARCH",
      true,
      "test-action",
      async () => "ok",
    );
    expect(result).toBe("ok");
  });

  it("re-throws when the wrapped fn throws", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(createAdminClient).mockResolvedValue(flagSupabase(true) as any);
    await expect(
      trackMigrationCall(
        "WORKSPACE_READ_SEARCH",
        true,
        "test-action",
        async () => {
          throw new Error("boom");
        },
      ),
    ).rejects.toThrow("boom");
  });

  it("metric write failures don't propagate (best-effort)", async () => {
    const supabase = {
      from: vi.fn().mockReturnValue({
        insert: vi.fn().mockRejectedValue(new Error("metric DB down")),
      }),
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(createAdminClient).mockResolvedValue(supabase as any);

    // Should still return cleanly.
    const value = await trackMigrationCall(
      "WORKSPACE_READ_SEARCH",
      false,
      "test",
      async () => 42,
    );
    expect(value).toBe(42);
  });
});
