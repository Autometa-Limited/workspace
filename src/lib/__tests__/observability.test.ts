import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { instrument, logWarning, logError, logSlow } from "../observability";

// Shape of the row passed to `.insert(...)`. Typing the spy's parameter
// (rather than leaving vi.fn() with a zero-arg implementation) gives
// `insertSpy.mock.calls[i][0]` a real type instead of an empty tuple, so
// the assertions below can read `row.severity`, `row.payload.*`, etc.
type EventRow = {
  category: string;
  severity: string;
  source: string;
  message: string;
  org_id: string | null;
  payload: Record<string, unknown>;
  [key: string]: unknown;
};
const insertSpy = vi.fn(async (_row: EventRow) => ({ error: null }));
const fromSpy = vi.fn(() => ({ insert: insertSpy }));

vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: vi.fn(async () => ({ from: fromSpy })),
}));

beforeEach(() => {
  insertSpy.mockClear();
  fromSpy.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
});

// logEvent is fire-and-forget (`void`) so we need to let the microtask
// queue drain before asserting on the insert spy.
const flushAsync = async () => {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
};

describe("instrument", () => {
  it("returns the function's resolved value on success", async () => {
    const out = await instrument(
      { name: "fast", category: "db_read" },
      async () => 42,
    );
    expect(out).toBe(42);
  });

  it("does NOT log when the call finishes under the slow threshold", async () => {
    await instrument(
      { name: "fast", category: "db_read", slowMs: 10_000 },
      async () => 1,
    );
    await flushAsync();
    // No insert should have been called for a fast op.
    expect(insertSpy).not.toHaveBeenCalled();
  });

  it("logs a 'slow' event when the call exceeds the threshold", async () => {
    await instrument(
      { name: "slowOp", category: "db_read", slowMs: 0, orgId: "o1" },
      async () => "ok",
    );
    await flushAsync();
    expect(fromSpy).toHaveBeenCalledWith("system_events");
    expect(insertSpy).toHaveBeenCalledTimes(1);
    const row = insertSpy.mock.calls[0]![0];
    expect(row.severity).toBe("slow");
    expect(row.source).toBe("slowOp");
    expect(row.org_id).toBe("o1");
  });

  it("logs an 'error' event and re-throws when the function throws", async () => {
    await expect(
      instrument({ name: "boomOp", category: "db_write" }, async () => {
        throw new Error("kaboom");
      }),
    ).rejects.toThrow("kaboom");
    await flushAsync();
    expect(insertSpy).toHaveBeenCalledTimes(1);
    const row = insertSpy.mock.calls[0]![0];
    expect(row.severity).toBe("error");
    expect(row.message).toBe("kaboom");
    expect(row.payload.error_name).toBe("Error");
  });

  it("coerces non-Error throws to a string message", async () => {
    await expect(
      instrument({ name: "thrownStr", category: "api_call" }, async () => {
        throw "plain string error";
      }),
    ).rejects.toBe("plain string error");
    await flushAsync();
    const row = insertSpy.mock.calls[0]![0];
    expect(row.message).toBe("plain string error");
  });

  it("uses the per-category default slowMs when not explicitly set", async () => {
    // We can't easily verify the threshold without timer mocking, but
    // we can at least confirm the function works without slowMs and
    // doesn't crash on the default-resolution path.
    const out = await instrument(
      { name: "default-threshold", category: "migration" },
      async () => "done",
    );
    expect(out).toBe("done");
  });

  it("swallows supabase insert errors without breaking the caller", async () => {
    insertSpy.mockResolvedValueOnce({
      error: { message: "db down" },
    } as never);
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    await instrument(
      { name: "ok-but-log-fails", category: "db_read", slowMs: 0 },
      async () => 1,
    );
    await flushAsync();
    expect(consoleSpy).toHaveBeenCalled();
    consoleSpy.mockRestore();
  });
});

describe("logWarning / logError / logSlow — direct emitters", () => {
  it("logWarning writes a 'warning' row", async () => {
    logWarning({ name: "w", message: "uh oh" });
    await flushAsync();
    expect(insertSpy).toHaveBeenCalledTimes(1);
    expect(insertSpy.mock.calls[0]![0].severity).toBe("warning");
  });

  it("logWarning defaults category to 'business_logic'", async () => {
    logWarning({ name: "w", message: "msg" });
    await flushAsync();
    expect(insertSpy.mock.calls[0]![0].category).toBe("business_logic");
  });

  it("logWarning respects an explicit category", async () => {
    logWarning({ name: "w", message: "msg", category: "migration" });
    await flushAsync();
    expect(insertSpy.mock.calls[0]![0].category).toBe("migration");
  });

  it("logError writes an 'error' row with the given category", async () => {
    logError({ name: "e", message: "bad", category: "api_call" });
    await flushAsync();
    const row = insertSpy.mock.calls[0]![0];
    expect(row.severity).toBe("error");
    expect(row.category).toBe("api_call");
  });

  it("logSlow writes a 'slow' row with duration_ms in payload", async () => {
    logSlow({
      name: "s",
      message: "slow op",
      category: "db_write",
      durationMs: 1234,
    });
    await flushAsync();
    const row = insertSpy.mock.calls[0]![0];
    expect(row.severity).toBe("slow");
    expect(row.duration_ms).toBe(1234);
    expect(row.payload.duration_ms).toBe(1234);
  });
});
