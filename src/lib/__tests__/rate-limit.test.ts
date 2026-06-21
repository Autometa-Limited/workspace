import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createRateLimiter } from "@/lib/rate-limit";

describe("createRateLimiter", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("allows up to maxRequests then blocks", () => {
    const l = createRateLimiter("t-block", { maxRequests: 3, windowMs: 1000 });
    expect(l.check("k").allowed).toBe(true);
    expect(l.check("k").allowed).toBe(true);
    const third = l.check("k");
    expect(third.allowed).toBe(true);
    expect(third.remaining).toBe(0);
    const fourth = l.check("k");
    expect(fourth.allowed).toBe(false);
    expect(fourth.remaining).toBe(0);
    expect(fourth.resetMs).toBeGreaterThan(0);
  });

  it("decrements remaining as requests are made", () => {
    const l = createRateLimiter("t-rem", { maxRequests: 5, windowMs: 1000 });
    expect(l.check("k").remaining).toBe(4);
    expect(l.check("k").remaining).toBe(3);
  });

  it("tracks keys independently", () => {
    const l = createRateLimiter("t-keys", { maxRequests: 1, windowMs: 1000 });
    expect(l.check("a").allowed).toBe(true);
    expect(l.check("a").allowed).toBe(false);
    expect(l.check("b").allowed).toBe(true);
  });

  it("frees the window once timestamps age out", () => {
    const l = createRateLimiter("t-window", { maxRequests: 1, windowMs: 1000 });
    expect(l.check("k").allowed).toBe(true);
    expect(l.check("k").allowed).toBe(false);
    vi.advanceTimersByTime(1001);
    expect(l.check("k").allowed).toBe(true);
  });
});
