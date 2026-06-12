/**
 * DB-backed feature flag store + per-action timing tracker.
 *
 * Replaces the ENV-flag pattern used during Phase 4 of the workspace
 * migration. Flips happen by updating workspace_feature_flags in the
 * DB, no redeploy needed.
 *
 * Reads are cached per-process for 30 s so a hot read path doesn't
 * hammer the DB. The cache is intentionally short — a flag flip should
 * be visible system-wide within ~30 s without a server restart.
 *
 * trackMigrationCall wraps any async function with timing + error
 * capture, writing one row to workspace_migration_metrics per call.
 * Failures here are swallowed — a metrics write must never break the
 * user-facing request path.
 */

import { createAdminClient } from "@/lib/supabase/server";

export type MigrationFlagName =
  | "WORKSPACE_READ_BLOCK_COMMENTS"
  | "WORKSPACE_READ_DATABASE_ROWS"
  | "WORKSPACE_READ_DATABASE_FKS"
  | "WORKSPACE_READ_SEARCH"
  | "WORKSPACE_READ_BACKLINKS"
  | "WORKSPACE_READ_PAGE_BLOCKS";

interface CacheEntry {
  enabled: boolean;
  expiresAt: number;
}

const CACHE_TTL_MS = 30_000;
const cache = new Map<MigrationFlagName, CacheEntry>();

export async function isFlagEnabled(
  flagName: MigrationFlagName,
): Promise<boolean> {
  const now = Date.now();
  const cached = cache.get(flagName);
  if (cached && cached.expiresAt > now) return cached.enabled;

  let enabled: boolean;
  try {
    const supabase = await createAdminClient();
    const { data, error } = await supabase
      .from("workspace_feature_flags")
      .select("enabled")
      .eq("flag_name", flagName)
      .maybeSingle();

    if (error) throw error;
    if (data) {
      enabled = data.enabled as boolean;
    } else {
      // Fallback to ENV during the brief window where the migration
      // ran but the seed row hasn't propagated. Matches the legacy
      // "process.env.X === 'on'" semantics.
      enabled = process.env[flagName] === "on";
    }
  } catch (err) {
    // DB unreachable — fall back to ENV. The flag should default to
    // its safest value (OFF for new paths) under any error condition.
    console.error(`[migration-flags] DB lookup failed for ${flagName}:`, err);
    enabled = process.env[flagName] === "on";
  }

  cache.set(flagName, { enabled, expiresAt: now + CACHE_TTL_MS });
  return enabled;
}

// Force-refresh after a flag toggle so the next request sees the new
// value without waiting out the TTL. Called by the admin toggle action.
export function invalidateFlagCache(flagName?: MigrationFlagName): void {
  if (flagName) {
    cache.delete(flagName);
  } else {
    cache.clear();
  }
}

export async function trackMigrationCall<T>(
  flagName: MigrationFlagName,
  flagValue: boolean,
  actionName: string,
  fn: () => Promise<T>,
  ctx?: { orgId?: string },
): Promise<T> {
  const start = performance.now();
  let success = true;
  let errorMessage: string | null = null;
  try {
    return await fn();
  } catch (err) {
    success = false;
    errorMessage = err instanceof Error ? err.message : String(err);
    throw err;
  } finally {
    const duration = Math.round(performance.now() - start);
    // Fire-and-forget — never block the user response on metrics.
    void recordMetric(
      flagName,
      flagValue,
      actionName,
      duration,
      success,
      errorMessage,
      ctx?.orgId,
    );
  }
}

async function recordMetric(
  flagName: MigrationFlagName,
  flagValue: boolean,
  actionName: string,
  durationMs: number,
  success: boolean,
  errorMessage: string | null,
  orgId?: string,
): Promise<void> {
  try {
    const supabase = await createAdminClient();
    await supabase.from("workspace_migration_metrics").insert({
      flag_name: flagName,
      flag_value: flagValue,
      action_name: actionName,
      duration_ms: durationMs,
      success,
      error_message: errorMessage,
      org_id: orgId ?? null,
    });
  } catch (err) {
    // Metrics writes are best-effort. A failure here just means we
    // lose one data point — never propagate.
    console.error("[migration-flags] metric write failed:", err);
  }
}
