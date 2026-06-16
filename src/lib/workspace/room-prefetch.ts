// Pre-connect (pre-warm) manager for Liveblocks rooms on link hover.
//
// Why this exists: opening a workspace page reveals the editable editor only
// once its Liveblocks/Yjs room has SYNCED (block-editor gates reveal on
// `providerSynced`). That sync is the perceived ~1-2s wait. By calling
// `client.enterRoom(roomId)` when the user merely HOVERS a link, the room
// starts connecting/syncing over the already-open socket, so by click time it
// is (often) already synced and the editor reveals immediately. This is purely
// additive pre-warm — it does NOT touch the providerSynced gate or any editing
// logic.
//
// Lifetime / leak prevention: Liveblocks ref-counts rooms, so a prefetch
// `enterRoom` holds its OWN reference. When the real `RoomProvider` later mounts
// the same room it adds another reference; our later `leave()` only drops the
// prefetch reference and never disconnects the active room.
//
// We bound how many prefetched rooms we keep entered with a module-level LRU
// (not a per-link TTL): a global cap is simpler and more robust than scattering
// timers across component instances — it can't leak across unmounts, and it
// guarantees an absolute ceiling on sockets/rooms regardless of how fast the
// user fly-overs links. When the cap is exceeded we `leave()` the
// least-recently-warmed room. Re-warming an already-warmed room just refreshes
// its recency (no second enterRoom).

import type { Client } from "@liveblocks/client";

/** Max number of prefetched rooms kept entered at once. */
const MAX_PREFETCHED_ROOMS = 4;

type RoomHandle = { leave: () => void };

// roomId -> leave handle, in insertion order. A Map preserves insertion order,
// so the first key is the least-recently-warmed (LRU) entry.
const warmed = new Map<string, RoomHandle>();

/**
 * Enter a room to pre-warm it, capped by an LRU. Safe to call repeatedly for the
 * same room — only the first call enters; subsequent calls just bump recency.
 */
export function prefetchRoom(client: Client, roomId: string): void {
  if (warmed.has(roomId)) {
    // Bump recency: delete + re-insert moves it to the end (most recent).
    const handle = warmed.get(roomId)!;
    warmed.delete(roomId);
    warmed.set(roomId, handle);
    return;
  }

  const { leave } = client.enterRoom(roomId, { initialPresence: {} });
  warmed.set(roomId, { leave });

  // Evict the oldest while over cap.
  while (warmed.size > MAX_PREFETCHED_ROOMS) {
    const oldestKey = warmed.keys().next().value;
    if (oldestKey === undefined) break;
    releasePrefetchedRoom(oldestKey);
  }
}

/** Drop the prefetch reference for a room (no-op if not warmed). */
export function releasePrefetchedRoom(roomId: string): void {
  const handle = warmed.get(roomId);
  if (!handle) return;
  warmed.delete(roomId);
  handle.leave();
}

/** Test-only: number of currently-warmed rooms. */
export function _warmedCount(): number {
  return warmed.size;
}

/** Test-only: clear all warmed handles without calling leave (state reset). */
export function _resetWarmed(): void {
  warmed.clear();
}
