import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  createRateLimiter,
  mcpRateLimiter,
  agentRateLimiter,
} from "../rate-limit";

describe("createRateLimiter", () => {
  const FIXED_START = new Date("2026-04-24T12:00:00Z");

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(FIXED_START);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("allows requests up to maxRequests within the window", () => {
    // Use a unique limiter name per test so the module-level store doesn't
    // leak state from other tests.
    const limiter = createRateLimiter("rlt-basic", {
      maxRequests: 3,
      windowMs: 1_000,
    });

    expect(limiter.check("key-a").allowed).toBe(true);
    expect(limiter.check("key-a").allowed).toBe(true);
    expect(limiter.check("key-a").allowed).toBe(true);
  });

  it("rejects the (maxRequests + 1)th request inside the window", () => {
    const limiter = createRateLimiter("rlt-exhaust", {
      maxRequests: 2,
      windowMs: 5_000,
    });

    limiter.check("k");
    limiter.check("k");

    const result = limiter.check("k");
    expect(result.allowed).toBe(false);
    expect(result.remaining).toBe(0);
    expect(result.resetMs).toBeGreaterThan(0);
    expect(result.resetMs).toBeLessThanOrEqual(5_000);
  });

  it("returns decreasing `remaining` as the window fills up", () => {
    const limiter = createRateLimiter("rlt-remaining", {
      maxRequests: 3,
      windowMs: 1_000,
    });

    expect(limiter.check("k").remaining).toBe(2);
    expect(limiter.check("k").remaining).toBe(1);
    expect(limiter.check("k").remaining).toBe(0);
  });

  it("scopes counts per key (two keys don't interfere)", () => {
    const limiter = createRateLimiter("rlt-per-key", {
      maxRequests: 1,
      windowMs: 1_000,
    });

    expect(limiter.check("alice").allowed).toBe(true);
    expect(limiter.check("bob").allowed).toBe(true);

    // Each key has now used its single slot.
    expect(limiter.check("alice").allowed).toBe(false);
    expect(limiter.check("bob").allowed).toBe(false);
  });

  it("prunes timestamps that fell outside the sliding window", () => {
    const limiter = createRateLimiter("rlt-sliding", {
      maxRequests: 2,
      windowMs: 1_000,
    });

    // Fill the window.
    limiter.check("k");
    limiter.check("k");
    expect(limiter.check("k").allowed).toBe(false);

    // Advance past the window — old timestamps should be pruned and the
    // caller gets a fresh quota.
    vi.advanceTimersByTime(1_100);
    expect(limiter.check("k").allowed).toBe(true);
    expect(limiter.check("k").allowed).toBe(true);
    expect(limiter.check("k").allowed).toBe(false);
  });

  it("partially refills as the oldest timestamp ages out", () => {
    const limiter = createRateLimiter("rlt-partial", {
      maxRequests: 2,
      windowMs: 1_000,
    });

    limiter.check("k"); // t=0
    vi.advanceTimersByTime(600);
    limiter.check("k"); // t=600
    expect(limiter.check("k").allowed).toBe(false); // window is full

    // Advance until the first timestamp (t=0) is past the window (windowMs=1_000).
    vi.advanceTimersByTime(500); // now at t=1_100
    // The t=0 entry should be pruned, leaving one slot open.
    expect(limiter.check("k").allowed).toBe(true);
  });

  it("keeps counters across separate limiter instances when the name matches", () => {
    // The module stores state by name, so re-creating with the same name
    // shares the bucket. Intentional for reuse across files; test locks it in.
    const a = createRateLimiter("rlt-shared", {
      maxRequests: 1,
      windowMs: 10_000,
    });
    const b = createRateLimiter("rlt-shared", {
      maxRequests: 1,
      windowMs: 10_000,
    });

    expect(a.check("same-key").allowed).toBe(true);
    expect(b.check("same-key").allowed).toBe(false);
  });
});

describe("pre-configured limiters", () => {
  it("mcpRateLimiter exposes a check() function", () => {
    expect(typeof mcpRateLimiter.check).toBe("function");
  });

  it("agentRateLimiter exposes a check() function", () => {
    expect(typeof agentRateLimiter.check).toBe("function");
  });
});
