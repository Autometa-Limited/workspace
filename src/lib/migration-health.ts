/**
 * Migration health check — drift parity + latency / error regression
 * detection across all six Phase 4 read switches.
 *
 * Run from any cron route (workspace-deadlines does it once daily) and
 * also exposed via /api/cron/migration-health for ad-hoc triggers.
 *
 * On any breach, emails maryam@autometa.dev with the specific failures.
 * Quiet runs (everything green) send no email.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { sendEmail } from "@/lib/email";

const ALERT_RECIPIENT = "maryam@autometa.dev";
const SLOW_P95_MS = 2000;
const ERROR_RATE_THRESHOLD = 0.02;

export interface DriftCheck {
  name: string;
  description: string;
  drift_count: number;
  query_ok: boolean;
  error?: string;
}

export interface LatencyCheck {
  flag_name: string;
  bucket: "ON" | "OFF";
  count: number;
  p95_ms: number;
  errors: number;
  status: "ok" | "slow" | "errors";
  reason?: string;
}

export interface HealthResult {
  status: "healthy" | "alerts_sent" | "alert_send_failed";
  drift: DriftCheck[];
  latency: LatencyCheck[];
  drift_alerts: number;
  latency_alerts: number;
  email_sent: boolean;
}

export async function runMigrationHealthCheck(): Promise<HealthResult> {
  const supabase = createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );

  const driftChecks = await runDriftChecks(supabase);
  const latencyChecks = await runLatencyChecks(supabase);

  const driftAlerts = driftChecks.filter(
    (c) => !c.query_ok || c.drift_count > 0,
  );
  const latencyAlerts = latencyChecks.filter((c) => c.status !== "ok");

  if (driftAlerts.length === 0 && latencyAlerts.length === 0) {
    return {
      status: "healthy",
      drift: driftChecks,
      latency: latencyChecks,
      drift_alerts: 0,
      latency_alerts: 0,
      email_sent: false,
    };
  }

  const sent = await sendAlertEmail(driftAlerts, latencyAlerts);
  return {
    status: sent ? "alerts_sent" : "alert_send_failed",
    drift: driftChecks,
    latency: latencyChecks,
    drift_alerts: driftAlerts.length,
    latency_alerts: latencyAlerts.length,
    email_sent: sent,
  };
}

// ── drift ──────────────────────────────────────────────────────────

// Drift checks delegate to the migration_drift_counts() Postgres
// function so we get exact counts instead of fighting PostgREST's
// 1000-row default. Each key here must match a key returned by the
// function's JSONB output. Migration 00112 added the *_orphan reverse
// checks; 00095 removed block_comments_missing (page_comments frozen).
const DRIFT_CHECK_DESCRIPTIONS: Record<string, string> = {
  database_rows_missing:
    "workspace_pages.page_type='database_row' rows with no database_rows mirror",
  database_rows_orphan:
    "database_rows entries with no workspace_pages mirror (UI invisible)",
  database_rows_org_mismatch: "workspace_pages.org_id != database_rows.org_id",
  workspace_databases_missing:
    "workspace_pages.page_type='database' with no workspace_databases mirror",
  workspace_databases_orphan:
    "workspace_databases entries with no workspace_pages mirror",
  blocks_lane_invalid: "workspace_blocks rows with invalid lane value",
  workspace_blocks_missing_for_pages:
    "non-empty page content with zero workspace_blocks rows under page_id",
  workspace_blocks_missing_for_rows:
    "non-empty database_row content with zero workspace_blocks rows under row_id",
};

async function runDriftChecks(supabase: any): Promise<DriftCheck[]> {
  try {
    const { data, error } = await supabase.rpc("migration_drift_counts");
    if (error) throw error;

    const counts = (data ?? {}) as Record<string, number>;
    return Object.entries(DRIFT_CHECK_DESCRIPTIONS).map(
      ([name, description]) => ({
        name,
        description,
        drift_count: typeof counts[name] === "number" ? counts[name] : 0,
        query_ok: true,
      }),
    );
  } catch (err) {
    // RPC failed — surface as a single failed check so the email
    // still fires. Better to alert on a broken health check than
    // silently report 0 drift.
    return Object.entries(DRIFT_CHECK_DESCRIPTIONS).map(
      ([name, description]) => ({
        name,
        description,
        drift_count: 0,
        query_ok: false,
        error: err instanceof Error ? err.message : String(err),
      }),
    );
  }
}

// ── latency ────────────────────────────────────────────────────────

async function runLatencyChecks(supabase: any): Promise<LatencyCheck[]> {
  // 24h window since this only runs daily.
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { data } = await supabase
    .from("workspace_migration_metrics")
    .select("flag_name, flag_value, duration_ms, success")
    .gte("created_at", since);

  type Bucket = { durations: number[]; errors: number };
  const buckets = new Map<string, { on: Bucket; off: Bucket }>();
  const blank = (): Bucket => ({ durations: [], errors: 0 });

  for (const r of (data ?? []) as Array<{
    flag_name: string;
    flag_value: boolean;
    duration_ms: number;
    success: boolean;
  }>) {
    const slot = buckets.get(r.flag_name) ?? { on: blank(), off: blank() };
    const target = r.flag_value ? slot.on : slot.off;
    target.durations.push(r.duration_ms);
    if (!r.success) target.errors++;
    buckets.set(r.flag_name, slot);
  }

  const checks: LatencyCheck[] = [];
  for (const [flagName, slot] of buckets) {
    for (const [key, bucket] of [
      ["ON", slot.on],
      ["OFF", slot.off],
    ] as const) {
      if (bucket.durations.length === 0) continue;
      const sorted = [...bucket.durations].sort((a, b) => a - b);
      const p95 = sorted[Math.floor((sorted.length - 1) * 0.95)] ?? 0;
      const errorRate = bucket.errors / bucket.durations.length;
      let status: LatencyCheck["status"] = "ok";
      let reason: string | undefined;
      if (errorRate > ERROR_RATE_THRESHOLD) {
        status = "errors";
        reason = `error rate ${(errorRate * 100).toFixed(1)}% > ${(
          ERROR_RATE_THRESHOLD * 100
        ).toFixed(0)}%`;
      } else if (p95 > SLOW_P95_MS) {
        status = "slow";
        reason = `p95 ${p95}ms > ${SLOW_P95_MS}ms`;
      }
      checks.push({
        flag_name: flagName,
        bucket: key,
        count: bucket.durations.length,
        p95_ms: p95,
        errors: bucket.errors,
        status,
        reason,
      });
    }
  }
  return checks;
}

// ── email ─────────────────────────────────────────────────────────

async function sendAlertEmail(
  drift: DriftCheck[],
  latency: LatencyCheck[],
): Promise<boolean> {
  const lines: string[] = [
    "Workspace migration health check failed.",
    "",
    "Dashboard: https://v2okr.vercel.app/org/ai-labs/settings/migration",
    "",
  ];

  if (drift.length > 0) {
    lines.push("=== DRIFT ===");
    for (const c of drift) {
      lines.push(
        c.query_ok
          ? `[X] ${c.name}: ${c.drift_count} mismatches — ${c.description}`
          : `[X] ${c.name}: query failed — ${c.error}`,
      );
    }
    lines.push("");
  }

  if (latency.length > 0) {
    lines.push("=== LATENCY / ERRORS (last 24h) ===");
    for (const c of latency) {
      lines.push(
        `[X] ${c.flag_name} [${c.bucket}]: ${c.reason}` +
          ` (count=${c.count}, p95=${c.p95_ms}ms, errors=${c.errors})`,
      );
    }
  }

  return sendEmail({
    to: ALERT_RECIPIENT,
    subject: "[v2okr] Migration health alert",
    text: lines.join("\n"),
  });
}
