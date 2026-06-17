"use client";

/**
 * Keeps a public shared page live via Supabase Realtime — NO polling. We
 * subscribe to a broadcast channel (`page-updates:<pageId>`) that the server
 * pushes to whenever the page's content/title (or a row in a shared database)
 * is saved. On an event we soft-refresh the server component so the viewer
 * sees the owner's edit within a beat. Broadcast channels don't run table RLS,
 * so this works for an anonymous viewer with no session.
 *
 * We also refresh on re-subscription (socket dropped and came back) to catch
 * any event missed while offline. The channel stays idle — zero requests —
 * until the server actually broadcasts.
 */

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export function ShareLiveRefresh({ pageId }: { pageId: string }) {
  const router = useRouter();
  const subscribedOnceRef = useRef(false);

  useEffect(() => {
    if (!pageId) return;
    const supabase = createClient();
    const channel = supabase.channel(`page-updates:${pageId}`, {
      config: { broadcast: { self: false } },
    });

    channel
      .on("broadcast", { event: "updated" }, () => {
        router.refresh();
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          // First subscribe: SSR is already fresh, nothing to do. A later
          // re-subscribe means we were disconnected — pull any missed edits.
          if (subscribedOnceRef.current) {
            router.refresh();
          } else {
            subscribedOnceRef.current = true;
          }
        }
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [pageId, router]);

  return null;
}
