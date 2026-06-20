import { describe, it, expect, vi, beforeEach } from "vitest";

// Control the mocked supabase responses per test.
let rpcResult: { data: unknown; error: unknown } = { data: {}, error: null };
let metricsRows: unknown[] = [];
const sendEmail = vi.fn(async () => true);

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    rpc: () => Promise.resolve(rpcResult),
    from: () => ({
      select: () => ({
        gte: () => Promise.resolve({ data: metricsRows, error: null }),
      }),
    }),
  }),
}));
vi.mock("@/lib/email", () => ({ sendEmail: (...a: unknown[]) => sendEmail(...a) }));

import { runMigrationHealthCheck } from "@/lib/migration-health";

beforeEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://x.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "svc";
  rpcResult = { data: {}, error: null };
  metricsRows = [];
  sendEmail.mockClear();
  sendEmail.mockResolvedValue(true);
});

describe("runMigrationHealthCheck", () => {
  it("healthy when no drift and no metrics — sends no email", async () => {
    const r = await runMigrationHealthCheck();
    expect(r.status).toBe("healthy");
    expect(r.email_sent).toBe(false);
    expect(r.drift_alerts).toBe(0);
    expect(r.latency_alerts).toBe(0);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("alerts when the drift RPC reports mismatches", async () => {
    rpcResult = { data: { database_rows_missing: 5 }, error: null };
    const r = await runMigrationHealthCheck();
    expect(r.drift_alerts).toBe(1);
    expect(r.status).toBe("alerts_sent");
    expect(r.email_sent).toBe(true);
    expect(sendEmail).toHaveBeenCalledOnce();
  });

  it("treats an RPC error as a failed check (alerts)", async () => {
    rpcResult = { data: null, error: new Error("rpc down") };
    const r = await runMigrationHealthCheck();
    // every drift check marked query_ok=false → all alert
    expect(r.drift_alerts).toBeGreaterThan(0);
    expect(r.status).toBe("alerts_sent");
  });

  it("flags slow p95 in the latency buckets", async () => {
    metricsRows = Array.from({ length: 10 }, () => ({
      flag_name: "WORKSPACE_READ_DATABASE_ROWS",
      flag_value: true,
      duration_ms: 5000,
      success: true,
    }));
    const r = await runMigrationHealthCheck();
    expect(r.latency_alerts).toBeGreaterThan(0);
    const slow = r.latency.find((c) => c.status === "slow");
    expect(slow?.reason).toMatch(/p95/);
  });

  it("flags high error rate in a bucket", async () => {
    metricsRows = Array.from({ length: 10 }, (_, i) => ({
      flag_name: "WORKSPACE_READ_SEARCH",
      flag_value: false,
      duration_ms: 100,
      success: i > 0, // 1/10 = 10% errors > 2% threshold
    }));
    const r = await runMigrationHealthCheck();
    const errs = r.latency.find((c) => c.status === "errors");
    expect(errs?.reason).toMatch(/error rate/);
  });

  it("reports alert_send_failed when the email fails", async () => {
    rpcResult = { data: { database_rows_missing: 1 }, error: null };
    sendEmail.mockResolvedValueOnce(false);
    const r = await runMigrationHealthCheck();
    expect(r.status).toBe("alert_send_failed");
    expect(r.email_sent).toBe(false);
  });
});
