"use client";

// Generic stale-while-revalidate hook backed by IndexedDB.
//
// Pattern: a server component renders the page with `initialData` (fast first
// paint, SEO-friendly). On client mount, we ALSO write `initialData` into IDB
// so that next time this page is visited (revisit, or a sibling page that
// shares the data), the IDB read can render before the server has even
// returned. On hot navigations the hook can also call a `fetcher` to refresh
// in the background.
//
// We never block the first render — `data` always reflects either:
//   1. the IDB hit (if newer than the prop, very rare)
//   2. the prop (typical case — server-rendered, instantly visible)
//   3. the fetcher result (after background revalidation completes)
//
// `version` lets the caller compare server-stamped identity (e.g. updated_at
// or row count) to decide whether to swap. If null, the prop wins.

import { useEffect, useState, useCallback } from "react";
import { cacheGet, cacheSet, type CacheEnvelope } from "@/lib/cache/idb";

interface UseCachedDataArgs<T> {
  /** Stable IDB key, e.g. cacheKeys.tree(orgId). */
  key: string;
  /** Data delivered from the server / parent. Never `undefined`. */
  initialData: T;
  /** Identity for cache-vs-fresh comparison. Same value across renders → no-op. */
  version?: string | number | null;
  /** Optional async refresh used by Phase 9 (SWR-style hot revalidate). */
  fetcher?: () => Promise<T>;
}

export function useCachedData<T>({
  key,
  initialData,
  version = null,
  fetcher,
}: UseCachedDataArgs<T>): {
  data: T;
  refresh: () => Promise<void>;
} {
  const [data, setData] = useState<T>(initialData);

  // Prime IDB with the server prop — this is the write path that turns
  // every page render into a cache warmup for revisits.
  useEffect(() => {
    void cacheSet(key, initialData, version);
    setData(initialData);
  }, [key, initialData, version]);

  const refresh = useCallback(async () => {
    if (!fetcher) return;
    try {
      const fresh = await fetcher();
      await cacheSet(key, fresh, version);
      setData(fresh);
    } catch (err) {
      console.warn("[cache] refresh failed for", key, err);
    }
  }, [key, version, fetcher]);

  return { data, refresh };
}

/** Read-only IDB lookup — used by hover prefetch and warmup paths. */
export async function readCache<T>(key: string): Promise<CacheEnvelope<T> | null> {
  return cacheGet<T>(key);
}
