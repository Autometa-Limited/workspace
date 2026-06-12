"use client";

import { useState, useTransition } from "react";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  setMigrationFlag,
  runHealthCheckNow,
} from "@/lib/actions/migration-tracker";
import type {
  MigrationFlag,
  FlagMetrics,
  RecentError,
} from "@/lib/types/migration-tracker";
import type { HealthResult } from "@/lib/migration-health";
import { RefreshCw } from "lucide-react";

interface Props {
  flags: MigrationFlag[];
  metrics: FlagMetrics[];
  errors: RecentError[];
}

export function MigrationDashboard({ flags, metrics, errors }: Props) {
  const [optimisticFlags, setOptimisticFlags] =
    useState<MigrationFlag[]>(flags);
  const [pendingFlag, setPendingFlag] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const [healthRunning, setHealthRunning] = useState(false);
  const [healthResult, setHealthResult] = useState<HealthResult | null>(null);
  const [healthRanAt, setHealthRanAt] = useState<Date | null>(null);

  const runHealthCheck = async () => {
    setHealthRunning(true);
    try {
      const result = await runHealthCheckNow();
      setHealthResult(result);
      setHealthRanAt(new Date());
    } finally {
      setHealthRunning(false);
    }
  };

  const metricsByFlag = new Map(metrics.map((m) => [m.flag_name, m]));

  const onToggle = (flag: MigrationFlag, next: boolean) => {
    setPendingFlag(flag.flag_name);
    setOptimisticFlags((prev) =>
      prev.map((f) =>
        f.flag_name === flag.flag_name ? { ...f, enabled: next } : f,
      ),
    );
    startTransition(async () => {
      const ok = await setMigrationFlag(flag.flag_name, next);
      if (!ok) {
        // Rollback on failure.
        setOptimisticFlags((prev) =>
          prev.map((f) =>
            f.flag_name === flag.flag_name ? { ...f, enabled: !next } : f,
          ),
        );
      }
      setPendingFlag(null);
    });
  };

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Workspace Migration Tracker</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Toggle Phase 4 read switches and watch ON-vs-OFF performance live.
            DB-backed flags propagate within ~30 s of a flip — no redeploy
            needed.
          </p>
        </div>
        <Button
          onClick={runHealthCheck}
          disabled={healthRunning}
          variant="outline"
          className="shrink-0"
        >
          <RefreshCw
            className={`h-4 w-4 mr-2 ${healthRunning ? "animate-spin" : ""}`}
          />
          {healthRunning ? "Running…" : "Run Health Check"}
        </Button>
      </div>

      {healthResult && (
        <Card className="p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-semibold">
              Health Check Result{" "}
              <Badge
                variant={
                  healthResult.status === "healthy" ? "default" : "destructive"
                }
                className="text-[10px] ml-2"
              >
                {healthResult.status}
              </Badge>
            </h2>
            {healthRanAt && (
              <span className="text-xs text-muted-foreground">
                Last run {healthRanAt.toLocaleTimeString()}
                {healthResult.email_sent ? " — email sent" : ""}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
            <div>
              <h3 className="font-medium text-xs uppercase text-muted-foreground mb-2">
                Drift Checks
              </h3>
              <ul className="space-y-1">
                {healthResult.drift.map((d) => {
                  const bad = !d.query_ok || d.drift_count > 0;
                  return (
                    <li key={d.name} className="flex items-start gap-2">
                      <span
                        className={
                          bad
                            ? "text-destructive"
                            : "text-green-600 dark:text-green-400"
                        }
                      >
                        {bad ? "✗" : "✓"}
                      </span>
                      <span className="flex-1">
                        <code className="text-xs">{d.name}</code>
                        {d.query_ok ? (
                          <span
                            className={`ml-2 ${bad ? "text-destructive" : "text-muted-foreground"}`}
                          >
                            {d.drift_count} mismatches
                          </span>
                        ) : (
                          <span className="ml-2 text-destructive">
                            query failed: {d.error}
                          </span>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div>
              <h3 className="font-medium text-xs uppercase text-muted-foreground mb-2">
                Latency / Errors (last 24h)
              </h3>
              {healthResult.latency.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No traffic recorded in the window yet.
                </p>
              ) : (
                <ul className="space-y-1">
                  {healthResult.latency.map((l, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span
                        className={
                          l.status === "ok"
                            ? "text-green-600 dark:text-green-400"
                            : "text-destructive"
                        }
                      >
                        {l.status === "ok" ? "✓" : "✗"}
                      </span>
                      <span className="flex-1 text-xs">
                        <code>{l.flag_name}</code>{" "}
                        <span className="text-muted-foreground">
                          [{l.bucket}]
                        </span>
                        {" — "}
                        <span>
                          {l.count} calls, p95 {l.p95_ms}ms, {l.errors} errors
                        </span>
                        {l.reason && (
                          <span className="block text-destructive">
                            {l.reason}
                          </span>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </Card>
      )}

      <Card className="p-4">
        <h2 className="font-semibold mb-3">Phase 4 Read Switches</h2>
        <div className="space-y-3">
          {optimisticFlags.map((flag) => {
            const m = metricsByFlag.get(flag.flag_name);
            return (
              <FlagRow
                key={flag.flag_name}
                flag={flag}
                metrics={m}
                pending={pendingFlag === flag.flag_name}
                onToggle={(next) => onToggle(flag, next)}
              />
            );
          })}
        </div>
      </Card>

      <Card className="p-4">
        <h2 className="font-semibold mb-3">
          Recent Errors{" "}
          <span className="text-xs font-normal text-muted-foreground">
            (latest 20, all-time)
          </span>
        </h2>
        {errors.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No errors recorded. Healthy.
          </p>
        ) : (
          <div className="space-y-2">
            {errors.map((e, i) => (
              <div
                key={i}
                className="text-xs border-l-2 border-destructive pl-3 py-1"
              >
                <div className="flex items-center gap-2">
                  <Badge variant="outline">{e.action_name}</Badge>
                  <span
                    className={
                      e.flag_value
                        ? "text-blue-600 dark:text-blue-400"
                        : "text-muted-foreground"
                    }
                  >
                    flag={e.flag_value ? "ON" : "OFF"}
                  </span>
                  <span className="text-muted-foreground">
                    {new Date(e.created_at).toLocaleString()}
                  </span>
                  <span className="text-muted-foreground">
                    {e.duration_ms}ms
                  </span>
                </div>
                {e.error_message && (
                  <div className="font-mono text-[11px] mt-1 text-destructive">
                    {e.error_message}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

function FlagRow({
  flag,
  metrics,
  pending,
  onToggle,
}: {
  flag: MigrationFlag;
  metrics?: FlagMetrics;
  pending: boolean;
  onToggle: (next: boolean) => void;
}) {
  const onBucket = metrics?.on;
  const offBucket = metrics?.off;
  const phase = inferPhase(flag.flag_name);

  return (
    <div className="border rounded-md p-3">
      <div className="flex items-start justify-between gap-4">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <Badge variant="secondary" className="text-[10px]">
              {phase}
            </Badge>
            <code className="text-sm font-medium">{flag.flag_name}</code>
            <Badge
              variant={flag.enabled ? "default" : "outline"}
              className="text-[10px]"
            >
              {flag.enabled ? "ON" : "OFF"}
            </Badge>
          </div>
          {flag.description && (
            <p className="text-xs text-muted-foreground mt-1">
              {flag.description}
            </p>
          )}
          <p className="text-[11px] text-muted-foreground mt-1">
            Last changed {new Date(flag.updated_at).toLocaleString()}
            {flag.updater_name ? ` by ${flag.updater_name}` : ""}
          </p>
        </div>
        <Switch
          checked={flag.enabled}
          disabled={pending}
          onCheckedChange={onToggle}
        />
      </div>

      {(onBucket || offBucket) && (
        <div className="mt-3 grid grid-cols-2 gap-3 text-[11px]">
          <BucketCard label="ON (new schema)" bucket={onBucket} accent="blue" />
          <BucketCard label="OFF (legacy)" bucket={offBucket} accent="zinc" />
        </div>
      )}
    </div>
  );
}

function BucketCard({
  label,
  bucket,
  accent,
}: {
  label: string;
  bucket?: FlagMetrics["on"];
  accent: "blue" | "zinc";
}) {
  if (!bucket) {
    return (
      <div
        className={`border rounded p-2 ${
          accent === "blue"
            ? "border-blue-200 dark:border-blue-900"
            : "border-zinc-200 dark:border-zinc-800"
        }`}
      >
        <div className="font-medium">{label}</div>
        <div className="text-muted-foreground mt-1">No data in window</div>
      </div>
    );
  }
  return (
    <div
      className={`border rounded p-2 ${
        accent === "blue"
          ? "border-blue-200 dark:border-blue-900 bg-blue-50/30 dark:bg-blue-950/20"
          : "border-zinc-200 dark:border-zinc-800"
      }`}
    >
      <div className="font-medium">{label}</div>
      <div className="grid grid-cols-3 gap-1 mt-1">
        <Metric label="count" value={bucket.count.toString()} />
        <Metric label="errors" value={bucket.errors.toString()} />
        <Metric label="p50" value={`${bucket.p50}ms`} />
        <Metric label="p95" value={`${bucket.p95}ms`} />
        <Metric label="p99" value={`${bucket.p99}ms`} />
        <Metric label="max" value={`${bucket.max}ms`} />
      </div>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-mono">{value}</span>
    </div>
  );
}

function inferPhase(flagName: string): string {
  if (flagName.includes("BLOCK_COMMENTS")) return "4d";
  if (flagName.includes("DATABASE_ROWS")) return "4b";
  if (flagName.includes("DATABASE_FKS")) return "4c";
  if (flagName.includes("SEARCH")) return "4e";
  if (flagName.includes("BACKLINKS")) return "4f";
  if (flagName.includes("PAGE_BLOCKS")) return "4a";
  return "?";
}
