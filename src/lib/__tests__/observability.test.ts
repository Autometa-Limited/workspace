import { describe, it, expect, vi, beforeEach } from "vitest";

const inserts: Record<string, unknown>[] = [];
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: vi.fn(async () => ({
    from: () => ({
      insert: (row: Record<string, unknown>) => {
        inserts.push(row);
        return Promise.resolve({ error: null });
      },
    }),
  })),
}));

import {
  instrument,
  logWarning,
  logError,
  logSlow,
} from "@/lib/observability";

// logEvent is fire-and-forget (void). Let microtasks flush so the insert lands.
const flush = () => new Promise((r) => setTimeout(r, 0));

describe("observability", () => {
  beforeEach(() => {
    inserts.length = 0;
  });

  it("instrument: fast success logs nothing and returns the value", async () => {
    const out = await instrument(
      { name: "fast", category: "db_read", slowMs: 10_000 },
      async () => 42,
    );
    expect(out).toBe(42);
    await flush();
    expect(inserts).toHaveLength(0);
  });

  it("instrument: slow success logs a 'slow' event", async () => {
    const out = await instrument(
      { name: "slowOp", category: "db_read", slowMs: 0 },
      async () => "ok",
    );
    expect(out).toBe("ok");
    await flush();
    expect(inserts).toHaveLength(1);
    expect(inserts[0].severity).toBe("slow");
    expect(inserts[0].source).toBe("slowOp");
    expect(inserts[0].duration_ms).toBeTypeOf("number");
  });

  it("instrument: throw logs an 'error' event and re-throws", async () => {
    await expect(
      instrument({ name: "boom", category: "db_write" }, async () => {
        throw new Error("kaboom");
      }),
    ).rejects.toThrow("kaboom");
    await flush();
    expect(inserts).toHaveLength(1);
    expect(inserts[0].severity).toBe("error");
    expect(inserts[0].message).toBe("kaboom");
  });

  it("logWarning / logError / logSlow insert their severities", async () => {
    logWarning({ name: "w", message: "warn" });
    logError({ name: "e", message: "err", category: "api_call" });
    logSlow({ name: "s", message: "slow", category: "db_read", durationMs: 900 });
    await flush();
    const sev = inserts.map((i) => i.severity).sort();
    expect(sev).toEqual(["error", "slow", "warning"]);
    const slowRow = inserts.find((i) => i.severity === "slow");
    expect(slowRow?.duration_ms).toBe(900);
  });
});
