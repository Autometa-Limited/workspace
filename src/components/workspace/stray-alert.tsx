"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Unlink, X } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { DashedCard } from "@/components/ui/dashed-card";

const MUTE_KEY = "ws-strays-toast-muted";

// Toast-style nudge shown when the workspace has unresolved strays (orphaned /
// malformed pages tracked in workspace_strays). Rendered as our own fixed,
// animated card rather than a sonner toast — a mount-fired sonner toast()
// silently never rendered in this app's setup, so we own the element to
// guarantee it appears. Slides in bottom-right on load and stays until the
// user acts (so it can't be missed). A "Don't show me again" checkbox mutes it
// permanently via localStorage; the persistent sidebar "Strays" entry remains
// the durable indicator even after muting.
export function StrayAlert({ count, href }: { count: number; href?: string }) {
  const router = useRouter();
  const [dismissed, setDismissed] = useState(false);
  // Start hidden until we've read the mute flag (avoids a flash for muted
  // users); reading it in an effect also gives a toast-like delayed entrance.
  const [muted, setMuted] = useState(true);

  useEffect(() => {
    try {
      setMuted(localStorage.getItem(MUTE_KEY) === "1");
    } catch {
      setMuted(false);
    }
  }, []);

  if (count <= 0 || dismissed || muted) return null;

  const plural = count === 1 ? "" : "s";

  // Checking the box persists the mute and closes the toast immediately, so it
  // never appears again on future loads. Unchecking (before closing) clears it.
  const onMuteToggle = (checked: boolean) => {
    try {
      if (checked) localStorage.setItem(MUTE_KEY, "1");
      else localStorage.removeItem(MUTE_KEY);
    } catch {
      /* private mode — best effort */
    }
    if (checked) setDismissed(true);
  };

  return (
    <DashedCard
      stitch
      role="status"
      className="fixed bottom-12 right-12 z-[60] flex max-w-sm items-start gap-3 p-4 shadow-lg animate-in fade-in slide-in-from-bottom-4 duration-300"
    >
      <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10">
        <Unlink className="h-4 w-4 text-primary" />
      </span>
      <div className="flex-1 text-sm leading-snug">
        <p>
          🧹 You have{" "}
          <span className="font-medium">
            {count} stray{plural}
          </span>{" "}
          — page{plural} that lost their home.
        </p>
        {href && (
          <button
            onClick={() => {
              setDismissed(true);
              router.push(href);
            }}
            className="mt-1 font-medium text-primary hover:underline"
          >
            Check your Strays →
          </button>
        )}
        <label className="mt-2 flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
          <Checkbox
            className="h-3.5 w-3.5"
            onCheckedChange={(c) => onMuteToggle(c === true)}
            aria-label="Don't show me again"
          />
          Don&rsquo;t show me again
        </label>
      </div>
      <button
        onClick={() => setDismissed(true)}
        aria-label="Dismiss"
        className="shrink-0 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
      >
        <X className="h-4 w-4" />
      </button>
    </DashedCard>
  );
}
