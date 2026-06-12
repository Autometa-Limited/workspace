import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Stub supabase env vars so the createSupabaseClient call inside the
// module doesn't barf. The mock below replaces the actual client so
// the URL/key are never used at runtime — they're only checked for
// presence.
const ORIGINAL_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ORIGINAL_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

vi.mock("@supabase/supabase-js", () => ({
  createClient: vi.fn(),
}));

vi.mock("@/lib/email", () => ({
  sendEmail: vi.fn(),
}));

import * as supabaseJs from "@supabase/supabase-js";
import { sendEmail } from "@/lib/email";
import { runMigrationHealthCheck } from "../migration-health";

beforeEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "http://localhost";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-key";
  vi.clearAllMocks();
});

afterEach(() => {
  if (ORIGINAL_URL === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  else process.env.NEXT_PUBLIC_SUPABASE_URL = ORIGINAL_URL;
  if (ORIGINAL_KEY === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  else process.env.SUPABASE_SERVICE_ROLE_KEY = ORIGINAL_KEY;
});

interface MetricRow {
  flag_name: string;
  flag_value: boolean;
  duration_ms: number;
  success: boolean;
}

function setUpClient({
  driftCounts,
  driftError,
  metrics = [],
}: {
  driftCounts?: Record<string, number>;
  driftError?: { message: string };
  metrics?: MetricRow[];
}) {
  const metricsQuery = {
    select: vi.fn().mockReturnThis(),
    gte: vi.fn().mockResolvedValue({ data: metrics, error: null }),
  };
  const client = {
    rpc: vi.fn().mockResolvedValue({
      data: driftError ? null : driftCounts ?? {},
      error: driftError ?? null,
    }),
    from: vi.fn(() => metricsQuery),
  };
  vi.mocked(supabaseJs.createClient).mockReturnValue(client as never);
  return { client, metricsQuery };
}

describe("runMigrationHealthCheck", () => {
  it("returns 'healthy' and sends no email when nothing is wrong", async () => {
    setUpClient({ driftCounts: {}, metrics: [] });
    const out = await runMigrationHealthCheck();
    expect(out.status).toBe("healthy");
    expect(out.email_sent).toBe(false);
    expect(out.drift_alerts).toBe(0);
    expect(out.latency_alerts).toBe(0);
    expect(sendEmail).not.toHaveBeenCalled();
    // Drift summary still includes every known check, all at 0.
    expect(out.drift.length).toBeGreaterThan(0);
    expect(out.drift.every((c) => c.drift_count === 0 && c.query_ok)).toBe(
      true,
    );
  });

  it("alerts when drift counts are non-zero", async () => {
    setUpClient({
      driftCounts: { database_rows_missing: 5, blocks_lane_invalid: 2 },
    });
    vi.mocked(sendEmail).mockResolvedValue(true);
    const out = await runMigrationHealthCheck();
    expect(out.status).toBe("alerts_sent");
    expect(out.email_sent).toBe(true);
    expect(out.drift_alerts).toBe(2);
    const dispatched = vi.mocked(sendEmail).mock.calls[0][0] as {
      subject: string;
      text: string;
      to: string;
    };
    expect(dispatched.to).toBe("maryam@autometa.dev");
    expect(dispatched.text).toContain("DRIFT");
    expect(dispatched.text).toContain("database_rows_missing");
    expect(dispatched.text).toContain("blocks_lane_invalid");
  });

  it("alerts when the drift RPC itself fails (better noisy than silently green)", async () => {
    // Supabase returns a POJO error in real use, but the catch unwraps
    // via `String(err)`; an Error instance gives the cleanest message.
    setUpClient({
      driftError: Object.assign(new Error("RPC missing in this env"), {}),
    });
    vi.mocked(sendEmail).mockResolvedValue(true);
    const out = await runMigrationHealthCheck();
    expect(out.status).toBe("alerts_sent");
    expect(out.drift.every((c) => c.query_ok === false)).toBe(true);
    expect(out.drift[0].error).toContain("RPC missing in this env");
  });

  it("alerts on slow p95 (latency above SLOW_P95_MS)", async () => {
    // Every metric over the threshold guarantees p95 is slow regardless
    // of the index calculation specifics (sorted[floor(99*0.95)]=
    // sorted[94] still hits a 5000ms entry).
    const metrics: MetricRow[] = Array.from({ length: 100 }, () => ({
      flag_name: "WORKSPACE_READ_PAGE_BLOCKS",
      flag_value: true,
      duration_ms: 5000,
      success: true,
    }));
    setUpClient({ metrics });
    vi.mocked(sendEmail).mockResolvedValue(true);
    const out = await runMigrationHealthCheck();
    expect(out.latency_alerts).toBeGreaterThan(0);
    const slow = out.latency.find((c) => c.status === "slow");
    expect(slow).toBeDefined();
    expect(slow?.flag_name).toBe("WORKSPACE_READ_PAGE_BLOCKS");
    expect(slow?.reason).toContain("p95");
  });

  it("alerts on high error rate (errors trump slow)", async () => {
    const metrics: MetricRow[] = Array.from({ length: 100 }, (_, i) => ({
      flag_name: "WORKSPACE_READ_DATABASE_ROWS",
      flag_value: false,
      duration_ms: 100,
      success: i % 20 !== 0, // 5% error rate (> 2% threshold)
    }));
    setUpClient({ metrics });
    vi.mocked(sendEmail).mockResolvedValue(true);
    const out = await runMigrationHealthCheck();
    const errsCheck = out.latency.find((c) => c.status === "errors");
    expect(errsCheck).toBeDefined();
    expect(errsCheck?.bucket).toBe("OFF");
    expect(errsCheck?.reason).toContain("error rate");
  });

  it("splits ON/OFF buckets per flag_name", async () => {
    const metrics: MetricRow[] = [
      { flag_name: "F1", flag_value: true, duration_ms: 100, success: true },
      { flag_name: "F1", flag_value: false, duration_ms: 100, success: true },
    ];
    setUpClient({ metrics });
    const out = await runMigrationHealthCheck();
    const buckets = out.latency
      .filter((c) => c.flag_name === "F1")
      .map((c) => c.bucket)
      .sort();
    expect(buckets).toEqual(["OFF", "ON"]);
  });

  it("returns alert_send_failed when sendEmail rejects", async () => {
    setUpClient({ driftCounts: { database_rows_missing: 1 } });
    vi.mocked(sendEmail).mockResolvedValue(false);
    const out = await runMigrationHealthCheck();
    expect(out.status).toBe("alert_send_failed");
    expect(out.email_sent).toBe(false);
  });
});
