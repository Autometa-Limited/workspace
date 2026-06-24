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
    // Fire once per full page load (this component mounts fresh on every hard
    // load, incl. the post-login redirect, and persists across client-side
    // navigation — so it nudges on login/refresh but never nags mid-session).
    // We deliberately DON'T persist a "seen" flag in sessionStorage: that
    // survived logout→login in the same tab and silently swallowed the nudge.
    fired.current = true;

    const plural = count === 1 ? "" : "s";
    toast(
      `🧹 You have ${count} stray${plural} — page${plural} that lost their home. Check your Strays.`,
      {
        className: "rounded-2xl border-2 border-dashed border-border",
        duration: 10000,
        action: href
          ? { label: "View", onClick: () => router.push(href) }
          : undefined,
      },
    );
  }, [count, href, router]);

  return null;
}
