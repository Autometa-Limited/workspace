// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";

// idb.ts evaluates `isBrowser` at module-load time, gated on
// `typeof indexedDB !== "undefined"`. jsdom doesn't ship indexedDB —
// stub it BEFORE the dynamic import below using vi.hoisted so the
// global is set before any import that could read it.
vi.hoisted(() => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (globalThis as any).indexedDB = {};
});

vi.mock("idb-keyval", () => ({
  get: vi.fn(),
  set: vi.fn(),
  del: vi.fn(),
  clear: vi.fn(),
}));

import * as idbKeyval from "idb-keyval";
import {
  cacheGet,
  cacheSet,
  cacheDel,
  clearWorkspaceCache,
  isExpired,
} from "../idb";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("cacheGet", () => {
  it("returns the envelope when idb-keyval returns one", async () => {
    const env = { version: "v1", updatedAt: 1, data: { x: 1 } };
    vi.mocked(idbKeyval.get).mockResolvedValue(env);
    expect(await cacheGet("k")).toBe(env);
    expect(idbKeyval.get).toHaveBeenCalledWith("k");
  });

  it("returns null when idb-keyval returns undefined", async () => {
    vi.mocked(idbKeyval.get).mockResolvedValue(undefined);
    expect(await cacheGet("k")).toBeNull();
  });

  it("swallows errors and warns (corrupt store must not break the app)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.mocked(idbKeyval.get).mockRejectedValue(new Error("DOMException"));
    expect(await cacheGet("k")).toBeNull();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe("cacheSet", () => {
  it("wraps the data in a CacheEnvelope and writes it", async () => {
    vi.mocked(idbKeyval.set).mockResolvedValue(undefined);
    const before = Date.now();
    await cacheSet("k", { hello: "world" }, "v2");
    const arg = vi.mocked(idbKeyval.set).mock.calls[0];
    expect(arg[0]).toBe("k");
    const env = arg[1] as {
      version: string;
      updatedAt: number;
      data: { hello: string };
    };
    expect(env.version).toBe("v2");
    expect(env.data).toEqual({ hello: "world" });
    expect(env.updatedAt).toBeGreaterThanOrEqual(before);
  });

  it("defaults version to null when omitted", async () => {
    vi.mocked(idbKeyval.set).mockResolvedValue(undefined);
    await cacheSet("k", "x");
    const arg = vi.mocked(idbKeyval.set).mock.calls[0];
    const env = arg[1] as { version: unknown };
    expect(env.version).toBeNull();
  });

  it("swallows errors silently (writes are fire-and-forget)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.mocked(idbKeyval.set).mockRejectedValue(new Error("QuotaExceeded"));
    await expect(cacheSet("k", "x")).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe("cacheDel", () => {
  it("delegates to idb-keyval.del with the key", async () => {
    vi.mocked(idbKeyval.del).mockResolvedValue(undefined);
    await cacheDel("k");
    expect(idbKeyval.del).toHaveBeenCalledWith("k");
  });

  it("swallows errors", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.mocked(idbKeyval.del).mockRejectedValue(new Error("boom"));
    await expect(cacheDel("k")).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe("clearWorkspaceCache", () => {
  it("delegates to idb-keyval.clear", async () => {
    vi.mocked(idbKeyval.clear).mockResolvedValue(undefined);
    await clearWorkspaceCache();
    expect(idbKeyval.clear).toHaveBeenCalled();
  });

  it("swallows errors", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.mocked(idbKeyval.clear).mockRejectedValue(new Error("boom"));
    await expect(clearWorkspaceCache()).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe("isExpired", () => {
  it("treats null as expired (no envelope = miss)", () => {
    expect(isExpired(null, 1000)).toBe(true);
  });

  it("returns true when older than maxAgeMs", () => {
    const env = {
      version: null,
      updatedAt: Date.now() - 60_000,
      data: 1,
    };
    expect(isExpired(env, 30_000)).toBe(true);
  });

  it("returns false when within maxAgeMs", () => {
    const env = {
      version: null,
      updatedAt: Date.now() - 1_000,
      data: 1,
    };
    expect(isExpired(env, 30_000)).toBe(false);
  });

  it("treats exactly-at-the-boundary as not-yet-expired", () => {
    const now = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(now);
    const env = { version: null, updatedAt: now - 1000, data: 1 };
    // age (1000) > maxAge (1000) is false → not expired.
    expect(isExpired(env, 1000)).toBe(false);
    vi.restoreAllMocks();
  });
});
