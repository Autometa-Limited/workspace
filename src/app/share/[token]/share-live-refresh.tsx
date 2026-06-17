"use client";

/**
 * Keeps a public shared page "live": periodically soft-refreshes the server
 * component so the viewer sees the owner's saved edits without manually
 * reloading. We poll a lightweight version probe (max updated_at across the
 * page's blocks) and only call router.refresh() when it actually changes, so
 * an idle page costs one cheap query per tick and never flickers.
 *
 * Polling pauses while the tab is hidden and resumes (with an immediate check)
 * on focus — a backgrounded share link shouldn't hammer the server.
 */

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { getSharePageVersion } from "@/lib/actions/page-share-links";

const POLL_MS = 7000;

export function ShareLiveRefresh({
  token,
  initialVersion,
}: {
  token: string;
  initialVersion: string | null;
}) {
  const router = useRouter();
  const versionRef = useRef<string | null>(initialVersion);

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;

    const check = async () => {
      if (typeof document !== "undefined" && document.hidden) return;
      try {
        const next = await getSharePageVersion(token);
        // next === null → link gone/expired; refresh so the server component
        // can render the proper "link not available" state.
        if (next !== versionRef.current) {
          versionRef.current = next;
          router.refresh();
        }
      } catch {
        // Network blip — ignore, try again next tick.
      }
    };

    const start = () => {
      if (timer) return;
      timer = setInterval(check, POLL_MS);
    };
    const stop = () => {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
    };

    const onVisibility = () => {
      if (document.hidden) {
        stop();
      } else {
        void check();
        start();
      }
    };

    start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [token, router]);

  return null;
}
