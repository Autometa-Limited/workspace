"use client";

// Hover hook that pre-connects a page's Liveblocks room so the editor reveals
// instantly on click. Attach the returned handlers to any link/card that
// navigates to a workspace page:
//
//   const prefetch = useRoomPrefetch(pageId);
//   <Link href={...} {...prefetch}>…</Link>
//
// On hover (debounced 100ms, matching PrefetchLink's IDB-warm debounce so casual
// fly-overs don't spam) we enter the room over the already-open socket; the room
// starts syncing ahead of the click. See room-prefetch.ts for ref-count/LRU
// leak-prevention details. Purely additive — it does not change the
// providerSynced reveal gate or any editing logic.

import { useCallback, useRef } from "react";
import { useClient } from "@liveblocks/react";
import { prefetchRoom } from "@/lib/workspace/room-prefetch";

const HOVER_DEBOUNCE_MS = 100;

/** Room id for a workspace page — must match workspace-page-client.tsx. */
const roomIdFor = (pageId: string) => `workspace-${pageId}`;

export interface RoomPrefetchHandlers {
  onMouseEnter: () => void;
  onMouseLeave: () => void;
}

/**
 * Returns mouse handlers that pre-connect the page's Liveblocks room on hover.
 * Pass `null`/`undefined` for non-navigable rows (e.g. database rows) to get
 * inert handlers.
 */
export function useRoomPrefetch(
  pageId: string | null | undefined,
): RoomPrefetchHandlers {
  // useClient must be called at the top level (hooks rules), never inside the
  // debounce timer.
  const client = useClient();
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const onMouseEnter = useCallback(() => {
    if (!pageId) return;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      prefetchRoom(client, roomIdFor(pageId));
    }, HOVER_DEBOUNCE_MS);
  }, [client, pageId]);

  // Cancel a pending warm if the pointer leaves before the debounce fires. We
  // deliberately do NOT release an already-warmed room here: the LRU caps total
  // rooms and the whole point is to keep it ready for the imminent click.
  const onMouseLeave = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  return { onMouseEnter, onMouseLeave };
}
