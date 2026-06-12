import { createAdminClient } from "@/lib/supabase/server";

type EventCategory =
  | "db_read"
  | "db_write"
  | "api_call"
  | "business_logic"
  | "migration"
  | "background_job";

type EventSeverity = "error" | "slow" | "warning";

interface BaseEventOptions {
  name: string;
  orgId?: string | null;
  personId?: string | null;
  payload?: Record<string, unknown>;
}

interface InstrumentOptions extends BaseEventOptions {
  category: EventCategory;
  slowMs?: number;
}

/**
 * Wrap an async operation with structured logging.
 *
 * On throw: logs an `error` event with stack, re-throws original error.
 * On success past `slowMs`: logs a `slow` event with `duration_ms`.
 * Log writes are fire-and-forget; they never block the wrapped operation.
 *
 * Example:
 *   return instrument(
 *     { name: "getSprintsCore", category: "db_read", slowMs: 500, orgId: ctx.orgId },
 *     async () => { ... },
 *   );
 */
export async function instrument<T>(
  opts: InstrumentOptions,
  fn: () => Promise<T>,
): Promise<T> {
  const start = Date.now();
  const slowMs = opts.slowMs ?? defaultSlowMs(opts.category);

  try {
    const result = await fn();
    const elapsed = Date.now() - start;
    if (elapsed >= slowMs) {
      void logEvent({
        name: opts.name,
        category: opts.category,
        severity: "slow",
        message: `${opts.name} took ${elapsed}ms (threshold ${slowMs}ms)`,
        orgId: opts.orgId,
        personId: opts.personId,
        payload: { ...(opts.payload ?? {}), duration_ms: elapsed },
        durationMs: elapsed,
      });
    }
    return result;
  } catch (err) {
    const elapsed = Date.now() - start;
    void logEvent({
      name: opts.name,
      category: opts.category,
      severity: "error",
      message: err instanceof Error ? err.message : String(err),
      orgId: opts.orgId,
      personId: opts.personId,
      payload: {
        ...(opts.payload ?? {}),
        duration_ms: elapsed,
        error_name: err instanceof Error ? err.name : undefined,
        error_stack: err instanceof Error ? err.stack : undefined,
      },
      durationMs: elapsed,
    });
    throw err;
  }
}

/**
 * Log a logical warning — operation succeeded but something is suspicious.
 * Use sparingly: warnings should be rare; if every call logs one, raise the bar.
 */
export function logWarning(opts: BaseEventOptions & {
  message: string;
  category?: EventCategory;
}): void {
  void logEvent({
    name: opts.name,
    category: opts.category ?? "business_logic",
    severity: "warning",
    message: opts.message,
    orgId: opts.orgId,
    personId: opts.personId,
    payload: opts.payload,
  });
}

/**
 * Log an error event directly. Most code should use `instrument` instead;
 * use this only when wrapping a function isn't feasible.
 */
export function logError(opts: BaseEventOptions & {
  message: string;
  category: EventCategory;
}): void {
  void logEvent({
    name: opts.name,
    category: opts.category,
    severity: "error",
    message: opts.message,
    orgId: opts.orgId,
    personId: opts.personId,
    payload: opts.payload,
  });
}

/**
 * Log a slow event directly. Same caveat as logError — prefer `instrument`.
 */
export function logSlow(opts: BaseEventOptions & {
  message: string;
  category: EventCategory;
  durationMs: number;
}): void {
  void logEvent({
    name: opts.name,
    category: opts.category,
    severity: "slow",
    message: opts.message,
    orgId: opts.orgId,
    personId: opts.personId,
    payload: { ...(opts.payload ?? {}), duration_ms: opts.durationMs },
    durationMs: opts.durationMs,
  });
}

/**
 * Low-level event logger. Used internally by instrument / logError / logSlow / logWarning.
 * Failures are swallowed (log to console) — the observability layer must never break callers.
 */
async function logEvent(opts: {
  name: string;
  category: EventCategory;
  severity: EventSeverity;
  message: string;
  orgId?: string | null;
  personId?: string | null;
  payload?: Record<string, unknown>;
  durationMs?: number;
}): Promise<void> {
  try {
    const supabase = await createAdminClient();
    const { error } = await supabase.from("system_events").insert({
      org_id: opts.orgId ?? null,
      person_id: opts.personId ?? null,
      category: opts.category,
      source: opts.name,
      severity: opts.severity,
      message: opts.message,
      payload: opts.payload ?? {},
      duration_ms: opts.durationMs ?? null,
    });
    if (error) {
      console.error("[observability] failed to insert system_event:", error);
    }
  } catch (err) {
    console.error("[observability] log threw:", err);
  }
}

function defaultSlowMs(category: EventCategory): number {
  switch (category) {
    case "db_read":
      return 500;
    case "db_write":
      return 800;
    case "api_call":
      return 2000;
    case "business_logic":
      return 1000;
    case "migration":
      return 5000;
    case "background_job":
      return 10000;
  }
}
