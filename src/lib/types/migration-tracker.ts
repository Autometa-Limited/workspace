// Types and constants for the migration tracker dashboard.
// Pulled out of the server-actions file because "use server" only
// permits async function exports.

import type { MigrationFlagName } from "@/lib/migration-flags";

// Single-user gate for the migration tracker UI. Source of truth for
// who can read flags, toggle them, or view metrics. If the eng owner
// changes, update this constant and the cron alert recipient in
// src/lib/migration-health.ts.
export const MIGRATION_TRACKER_EMAIL = "maryam@autometa.dev";

export interface MigrationFlag {
  flag_name: MigrationFlagName;
  enabled: boolean;
  description: string | null;
  updated_at: string;
  updater_name?: string | null;
}

export interface FlagMetricBucket {
  flag_value: boolean;
  count: number;
  errors: number;
  p50: number;
  p95: number;
  p99: number;
  avg: number;
  max: number;
}

export interface FlagMetrics {
  flag_name: MigrationFlagName;
  on: FlagMetricBucket | null;
  off: FlagMetricBucket | null;
}

export interface RecentError {
  flag_name: string;
  flag_value: boolean;
  action_name: string;
  duration_ms: number;
  error_message: string | null;
  created_at: string;
}
