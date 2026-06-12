/**
 * In-memory sliding window rate limiter.
 * No external dependencies (Redis, Upstash, etc.) required.
 *
 * Each key (API key or user ID) gets a fixed number of requests
 * within a rolling time window. Oldest entries are pruned on every check.
 *
 * NOTE: This is per-process. In a multi-instance deployment (e.g. Vercel
 * serverless) each cold start gets its own window, so effective limits
 * are higher than configured. For stricter enforcement, swap this for
 * an Upstash/Redis-backed limiter later.
 */

interface RateLimitEntry {
  timestamps: number[];
}

interface RateLimitConfig {
  /** Maximum requests allowed within the window */
  maxRequests: number;
  /** Window duration in milliseconds */
  windowMs: number;
}

const stores = new Map<string, Map<string, RateLimitEntry>>();

function getStore(name: string): Map<string, RateLimitEntry> {
  let store = stores.get(name);
  if (!store) {
    store = new Map();
    stores.set(name, store);
  }
  return store;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetMs: number;
}

/**
 * Create a named rate limiter with the given config.
 *
 * Usage:
 * ```ts
 * const limiter = createRateLimiter("mcp-api", { maxRequests: 100, windowMs: 60_000 });
 * const { allowed, remaining } = limiter.check(apiKey);
 * ```
 */
export function createRateLimiter(name: string, config: RateLimitConfig) {
  const store = getStore(name);

  return {
    check(key: string): RateLimitResult {
      const now = Date.now();
      const windowStart = now - config.windowMs;

      let entry = store.get(key);
      if (!entry) {
        entry = { timestamps: [] };
        store.set(key, entry);
      }

      // Prune timestamps outside the window
      entry.timestamps = entry.timestamps.filter((t) => t > windowStart);

      if (entry.timestamps.length >= config.maxRequests) {
        const oldestInWindow = entry.timestamps[0];
        return {
          allowed: false,
          remaining: 0,
          resetMs: oldestInWindow + config.windowMs - now,
        };
      }

      entry.timestamps.push(now);
      return {
        allowed: true,
        remaining: config.maxRequests - entry.timestamps.length,
        resetMs: config.windowMs,
      };
    },
  };
}

// ── Pre-configured limiters ──────────────────────────────────────────

/** MCP API: 100 requests per minute per API key */
export const mcpRateLimiter = createRateLimiter("mcp-api", {
  maxRequests: 100,
  windowMs: 60_000,
});

/** Agent API: 20 requests per minute per user (AI calls are expensive) */
export const agentRateLimiter = createRateLimiter("agent-api", {
  maxRequests: 20,
  windowMs: 60_000,
});
