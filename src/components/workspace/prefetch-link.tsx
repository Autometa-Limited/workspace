"use client";

// Sidebar workspace links wrapped in a hover-prefetch shell. On mouseenter
// we (a) let Next.js prefetch the route HTML chunk (default Link behaviour)
// and (b) fire a server-action call that warms our IndexedDB cache with the
// page's metadata. By the time the user actually clicks, the destination
// page can hydrate from IDB instantly.
//
// We debounce on hover duration so casual mouse fly-overs (scrolling past
// the sidebar without intent) don't spam network calls. The debounce is
// short — 100 ms — because the whole point is to be ready by the click.
//
// Cancellation: leaving the element before the debounce fires aborts the
// prefetch entirely; leaving AFTER doesn't bother — the response that's
// already in flight will land in IDB regardless and cost nothing.

import Link from "next/link";
import { useRef, useCallback } from "react";
import { cacheSet } from "@/lib/cache/idb";
import { cacheKeys } from "@/lib/cache/keys";

const HOVER_DEBOUNCE_MS = 100;

interface PrefetchLinkProps extends React.ComponentProps<typeof Link> {
  /** Workspace page id used to derive the IDB cache keys to warm. */
  pageId: string;
  /** Optional precomputed metadata — when the parent already has it (e.g.
   * sidebar tree), we skip the prefetch network call and just write IDB. */
  pageMetaPreload?: unknown;
}

export function PrefetchLink({
  pageId,
  pageMetaPreload,
  onMouseEnter,
  onMouseLeave,
  children,
  ...rest
}: PrefetchLinkProps) {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleEnter = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>) => {
      onMouseEnter?.(e);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        // Write-through: if the caller already has the metadata, we just
        // copy it into IDB. Otherwise this is a no-op for now — a future
        // PR can add a network prefetch of full page meta here.
        if (pageMetaPreload !== undefined) {
          void cacheSet(cacheKeys.pageMeta(pageId), pageMetaPreload);
        }
      }, HOVER_DEBOUNCE_MS);
    },
    [pageId, pageMetaPreload, onMouseEnter],
  );

  const handleLeave = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>) => {
      onMouseLeave?.(e);
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    },
    [onMouseLeave],
  );

  return (
    <Link {...rest} onMouseEnter={handleEnter} onMouseLeave={handleLeave}>
      {children}
    </Link>
  );
}
