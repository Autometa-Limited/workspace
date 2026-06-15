import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { debounce } from "@/lib/debounce";

describe("debounce", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("invokes once after the wait, not per call", () => {
    const fn = vi.fn();
    const d = debounce(fn, 300);

    d();
    d();
    d();
    expect(fn).not.toHaveBeenCalled();

    vi.advanceTimersByTime(299);
    expect(fn).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("collapses a rapid burst into a single trailing call", () => {
    const fn = vi.fn();
    const d = debounce(fn, 100);

    for (let i = 0; i < 20; i++) {
      d();
      vi.advanceTimersByTime(50); // each call resets the timer (< wait)
    }
    expect(fn).not.toHaveBeenCalled();

    vi.advanceTimersByTime(100);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("uses the most recent arguments", () => {
    const fn = vi.fn();
    const d = debounce(fn, 100);

    d("a");
    d("b");
    d("c");
    vi.advanceTimersByTime(100);

    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith("c");
  });

  it("cancel() drops a pending invocation", () => {
    const fn = vi.fn();
    const d = debounce(fn, 100);

    d();
    d.cancel();
    vi.advanceTimersByTime(200);

    expect(fn).not.toHaveBeenCalled();
  });

  it("flush() runs the pending invocation immediately", () => {
    const fn = vi.fn();
    const d = debounce(fn, 100);

    d("x");
    d.flush();
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith("x");

    // The flushed timer must not fire again later.
    vi.advanceTimersByTime(200);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("flush() with nothing pending is a no-op", () => {
    const fn = vi.fn();
    const d = debounce(fn, 100);

    d.flush();
    expect(fn).not.toHaveBeenCalled();
  });

  it("allows a fresh invocation after the previous one fired", () => {
    const fn = vi.fn();
    const d = debounce(fn, 100);

    d();
    vi.advanceTimersByTime(100);
    expect(fn).toHaveBeenCalledTimes(1);

    d();
    vi.advanceTimersByTime(100);
    expect(fn).toHaveBeenCalledTimes(2);
  });
});
