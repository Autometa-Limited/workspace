// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";

vi.mock("@/lib/cache/idb", () => ({
  cacheGet: vi.fn(),
  cacheSet: vi.fn(),
}));

import * as idb from "@/lib/cache/idb";
import { useCachedData, readCache } from "../useCachedData";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("useCachedData", () => {
  it("renders initialData synchronously and primes the cache with it", async () => {
    const cacheSet = vi.mocked(idb.cacheSet);
    cacheSet.mockResolvedValue(undefined as never);

    // Hoist the prop reference — renderHook's callback runs on every
    // render, and the hook's priming effect re-fires whenever
    // initialData changes by identity. Inline `{ count: 7 }` would loop
    // forever (OOM the worker). Stable reference = single effect fire.
    const stable = { count: 7 };
    const { result } = renderHook(() =>
      useCachedData({ key: "k1", initialData: stable, version: "v1" }),
    );

    expect(result.current.data).toEqual({ count: 7 });

    await waitFor(() =>
      expect(cacheSet).toHaveBeenCalledWith("k1", stable, "v1"),
    );
  });

  it("refresh() runs the fetcher, writes IDB, and swaps state", async () => {
    const cacheSet = vi.mocked(idb.cacheSet);
    cacheSet.mockResolvedValue(undefined as never);

    const stable = { count: 1 };
    const fresh = { count: 99 };
    const fetcher = vi.fn().mockResolvedValue(fresh);
    const { result } = renderHook(() =>
      useCachedData({
        key: "k2",
        initialData: stable,
        version: 42,
        fetcher,
      }),
    );

    await act(async () => {
      await result.current.refresh();
    });

    expect(fetcher).toHaveBeenCalled();
    expect(result.current.data).toBe(fresh);
    expect(cacheSet).toHaveBeenCalledWith("k2", fresh, 42);
  });

  it("refresh() with no fetcher resolves silently and leaves data alone", async () => {
    const stable = "untouched";
    const { result } = renderHook(() =>
      useCachedData({ key: "k3", initialData: stable }),
    );

    await act(async () => {
      await result.current.refresh();
    });

    expect(result.current.data).toBe("untouched");
  });

  it("refresh() catches fetcher errors and keeps the previous value", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetcher = vi.fn().mockRejectedValue(new Error("network down"));
    const stable = { count: 5 };
    const { result } = renderHook(() =>
      useCachedData({
        key: "k4",
        initialData: stable,
        fetcher,
      }),
    );

    await act(async () => {
      await result.current.refresh();
    });

    // Old value still there — failed refresh must NOT clobber state.
    expect(result.current.data).toBe(stable);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("re-primes when version changes (stable initialData reference)", async () => {
    const cacheSet = vi.mocked(idb.cacheSet);
    cacheSet.mockResolvedValue(undefined as never);

    const stable = { count: 1 };
    const { rerender } = renderHook(
      (props: { ver: number }) =>
        useCachedData({ key: "k5", initialData: stable, version: props.ver }),
      { initialProps: { ver: 1 } },
    );

    rerender({ ver: 2 });

    await waitFor(() => {
      expect(cacheSet).toHaveBeenCalledWith("k5", stable, 2);
    });
  });
});

describe("readCache", () => {
  it("delegates to cacheGet and returns whatever it resolves with", async () => {
    const cacheGet = vi.mocked(idb.cacheGet);
    cacheGet.mockResolvedValue({
      data: { hello: "world" },
      version: "v1",
    } as never);

    const env = await readCache<{ hello: string }>("some-key");

    expect(cacheGet).toHaveBeenCalledWith("some-key");
    expect(env?.data).toEqual({ hello: "world" });
  });

  it("returns null when nothing is in cache", async () => {
    vi.mocked(idb.cacheGet).mockResolvedValue(null);
    expect(await readCache("missing")).toBeNull();
  });
});
