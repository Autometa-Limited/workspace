"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

// Fires a one-time, on-brand toast when the workspace has unresolved strays
// (orphaned / malformed pages tracked in workspace_strays). Nudges the user to
// the Strays teamspace. Shown once per tab session so navigation reloads don't
// nag. Renders nothing — it's a pure side-effect mount.
export function StrayAlert({
  count,
  href,
}: {
  count: number;
  href?: string;
}) {
  const router = useRouter();
  const fired = useRef(false);

  useEffect(() => {
    if (count <= 0 || fired.current) return;
    fired.current = true;

    const SEEN_KEY = "ws-strays-toast-seen";
    try {
      if (sessionStorage.getItem(SEEN_KEY)) return;
      sessionStorage.setItem(SEEN_KEY, "1");
    } catch {
      /* private mode — just show it */
    }

    const plural = count === 1 ? "" : "s";
    toast(
      `🧹 You have ${count} stray${plural} — page${plural} that lost their home. Check your Strays.`,
      {
        className: "rounded-2xl border-2 border-dashed border-border",
        duration: 8000,
        action: href
          ? { label: "View", onClick: () => router.push(href) }
          : undefined,
      },
    );
  }, [count, href, router]);

  return null;
}
