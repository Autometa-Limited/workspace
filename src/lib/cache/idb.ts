// IndexedDB wrapper around `idb-keyval`. Adds:
//   - Automatic JSON envelope with `updatedAt` so callers can decide if a
//     cache entry is fresh enough without re-deriving timestamps.
//   - Safe-on-server: every export is a no-op when called outside a browser
//     (Next.js renders the same components on the server initially; touching
//     `indexedDB` there would throw).
//   - Swallowed errors: a corrupt IDB store should never break the app —
//     we log and fall through, the caller will then fetch from network.
//
// All writes are fire-and-forget from the caller's perspective (we await
// internally but the calling component doesn't need to). Reads return null
// on miss / error so the consumer can branch on a single check.

import { get as idbGet, set as idbSet, del as idbDel, clear as idbClear } from "idb-keyval";

export interface CacheEnvelope<T> {
  /** Server- or client-stamped value identity for staleness comparison. */
  version: string | number | null;
  /** Wall-clock when this envelope was written by the cache layer. */
  updatedAt: number;
  /** Actual cached payload. */
  data: T;
}

const isBrowser = typeof window !== "undefined" && typeof indexedDB !== "undefined";

export async function cacheGet<T>(key: string): Promise<CacheEnvelope<T> | null> {
  if (!isBrowser) return null;
  try {
    const raw = await idbGet<CacheEnvelope<T>>(key);
    return raw ?? null;
  } catch (err) {
    console.warn("[cache] idb get failed", key, err);
    return null;
  }
}

export async function cacheSet<T>(
  key: string,
  data: T,
  version: string | number | null = null,
): Promise<void> {
  if (!isBrowser) return;
  try {
    const envelope: CacheEnvelope<T> = {
      version,
      updatedAt: Date.now(),
      data,
    };
    await idbSet(key, envelope);
  } catch (err) {
    console.warn("[cache] idb set failed", key, err);
  }
}

export async function cacheDel(key: string): Promise<void> {
  if (!isBrowser) return;
  try {
    await idbDel(key);
  } catch (err) {
    console.warn("[cache] idb del failed", key, err);
  }
}

/** Drop everything in the workspace cache. Wired to a Settings → Storage
 * button so support can ask users to clear local cache without devtools. */
export async function clearWorkspaceCache(): Promise<void> {
  if (!isBrowser) return;
  try {
    await idbClear();
  } catch (err) {
    console.warn("[cache] idb clear failed", err);
  }
}

/** Has this entry expired? maxAgeMs measured against envelope.updatedAt. */
export function isExpired(
  envelope: CacheEnvelope<unknown> | null,
  maxAgeMs: number,
): boolean {
  if (!envelope) return true;
  return Date.now() - envelope.updatedAt > maxAgeMs;
}
