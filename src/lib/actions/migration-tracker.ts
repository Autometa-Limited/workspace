"use server";

import { createAdminClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/data/common";
import { revalidatePath } from "next/cache";
import {
  invalidateFlagCache,
  type MigrationFlagName,
} from "@/lib/migration-flags";
import {
  MIGRATION_TRACKER_EMAIL,
  type FlagMetricBucket,
  type FlagMetrics,
  type MigrationFlag,
  type RecentError,
} from "@/lib/types/migration-tracker";
import {
  runMigrationHealthCheck,
  type HealthResult,
} from "@/lib/migration-health";

async function authorise(): Promise<boolean> {
  const user = await getCurrentUser();
  return user?.email === MIGRATION_TRACKER_EMAIL;
}

export async function getMigrationFlags(): Promise<MigrationFlag[]> {
  if (!(await authorise())) return [];

  const supabase = await createAdminClient();
  const { data, error } = await supabase
    .from("workspace_feature_flags")
    .select("flag_name, enabled, description, updated_at, updated_by")
    .order("flag_name");

  if (error) {
    console.error("[migration-tracker] flags fetch failed:", error);
    return [];
  }

  // Resolve updater names in one query.
  const updaterIds = [
    ...new Set(
      (data ?? [])
        .map((f) => f.updated_by as string | null)
        .filter((id): id is string => !!id),
    ),
  ];
  const nameMap = new Map<string, string>();
  if (updaterIds.length > 0) {
    const { data: people } = await supabase
      .from("people")
      .select("id, name")
      .in("id", updaterIds);
    for (const p of people ?? []) {
      nameMap.set(p.id as string, p.name as string);
    }
  }

  return (data ?? []).map((f) => ({
    flag_name: f.flag_name as MigrationFlagName,
    enabled: f.enabled as boolean,
    description: f.description as string | null,
    updated_at: f.updated_at as string,
    updater_name: f.updated_by ? nameMap.get(f.updated_by as string) : null,
  }));
}

export async function setMigrationFlag(
  flagName: MigrationFlagName,
  enabled: boolean,
): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user || user.email !== MIGRATION_TRACKER_EMAIL) return false;

  const supabase = await createAdminClient();
  const { error } = await supabase
    .from("workspace_feature_flags")
    .update({ enabled, updated_by: user.id })
    .eq("flag_name", flagName);

  if (error) {
    console.error("[migration-tracker] flag set failed:", error);
    return false;
  }

  invalidateFlagCache(flagName);
  revalidatePath("/org");
  return true;
}

// p-percentile of a sorted array (0..1). Returns 0 if empty.
function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p));
  return sorted[idx];
}

export async function getMigrationMetrics(
  windowHours = 24,
): Promise<FlagMetrics[]> {
  if (!(await authorise())) return [];

  const supabase = await createAdminClient();
  const since = new Date(Date.now() - windowHours * 3600 * 1000).toISOString();

  // One scan over recent metrics, then bucket in JS. For 24 h of normal
  // traffic this stays cheap; if it grows, switch to a SQL aggregation.
  const { data, error } = await supabase
    .from("workspace_migration_metrics")
    .select("flag_name, flag_value, duration_ms, success")
    .gte("created_at", since);

  if (error) {
    console.error("[migration-tracker] metrics fetch failed:", error);
    return [];
  }

  // Bucket: flag_name -> { on: durations[], off: durations[] }
  type Bucket = { durations: number[]; errors: number };
  const buckets = new Map<string, { on: Bucket; off: Bucket }>();
  const blank = (): Bucket => ({ durations: [], errors: 0 });

  for (const row of data ?? []) {
    const name = row.flag_name as string;
    const slot = buckets.get(name) ?? { on: blank(), off: blank() };
    const target = row.flag_value ? slot.on : slot.off;
    target.durations.push(row.duration_ms as number);
    if (!row.success) target.errors += 1;
    buckets.set(name, slot);
  }

  const summarise = (b: Bucket): FlagMetricBucket | null => {
    if (b.durations.length === 0) return null;
    const sorted = [...b.durations].sort((a, b) => a - b);
    const sum = sorted.reduce((s, n) => s + n, 0);
    return {
      flag_value: false, // overwritten by caller
      count: sorted.length,
      errors: b.errors,
      p50: percentile(sorted, 0.5),
      p95: percentile(sorted, 0.95),
      p99: percentile(sorted, 0.99),
      avg: Math.round(sum / sorted.length),
      max: sorted[sorted.length - 1],
    };
  };

  const result: FlagMetrics[] = [];
  for (const [name, slot] of buckets) {
    const onSummary = summarise(slot.on);
    const offSummary = summarise(slot.off);
    result.push({
      flag_name: name as MigrationFlagName,
      on: onSummary ? { ...onSummary, flag_value: true } : null,
      off: offSummary ? { ...offSummary, flag_value: false } : null,
    });
  }

  // Stable order matching the flag list.
  result.sort((a, b) => a.flag_name.localeCompare(b.flag_name));
  return result;
}

export async function getRecentMigrationErrors(
  limit = 20,
): Promise<RecentError[]> {
  if (!(await authorise())) return [];

  const supabase = await createAdminClient();
  const { data, error } = await supabase
    .from("workspace_migration_metrics")
    .select(
      "flag_name, flag_value, action_name, duration_ms, error_message, created_at",
    )
    .eq("success", false)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    console.error("[migration-tracker] errors fetch failed:", error);
    return [];
  }
  return (data ?? []) as RecentError[];
}

// Manual on-demand health check from the dashboard button. Returns
// the same shape as the cron (drift counts + latency stats) and
// triggers the same email if anything breached. Email-gated.
export async function runHealthCheckNow(): Promise<HealthResult | null> {
  if (!(await authorise())) return null;
  return runMigrationHealthCheck();
}
