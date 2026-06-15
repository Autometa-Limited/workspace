"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Shared busy indicators. One place so loading UX is consistent everywhere
 * (home create buttons, sidebar rows, illustration upload, editor slash
 * commands) instead of each call site hand-rolling its own spinner.
 *
 * These actions are server round-trips with no real progress signal, so the
 * percentage is *simulated*: it climbs quickly, eases off, and parks at ~92%
 * until the work finishes and the indicator unmounts. It exists purely to
 * reassure — "something is happening" — not to report true progress.
 */

/** Simulated progress that climbs while mounted and slows as it nears the cap.
 *  Returns an integer 0–92. Because the busy indicators mount only for the
 *  duration of the work, the counter naturally disappears at completion (the
 *  caller swaps it out / navigates away). */
export function useFakeProgress(): number {
  const [pct, setPct] = useState(8);
  useEffect(() => {
    const id = setInterval(() => {
      setPct((p) => {
        if (p >= 92) return p;
        // Diminishing steps → fast at first, crawling near the cap.
        const step = p < 40 ? 9 : p < 70 ? 5 : 2;
        return Math.min(92, p + step);
      });
    }, 320);
    return () => clearInterval(id);
  }, []);
  return pct;
}

/** A spinning loader icon. Defaults to a 1rem icon; override size/colour via
 *  `className`. */
export function Spinner({ className }: { className?: string }) {
  return (
    <Loader2 className={cn("h-4 w-4 animate-spin", className)} aria-hidden />
  );
}

/** Inline busy content for buttons / rows: spinner + "<label>… NN%". Mounts
 *  only while busy, so it owns its own climbing counter. Render it as the
 *  child of the trigger (it's a fragment, no wrapper). */
export function BusyInline({ label }: { label: string }) {
  const pct = useFakeProgress();
  return (
    <>
      <Spinner className="mr-1.5" />
      {label}… {pct}%
    </>
  );
}

/** A full-cover overlay (the parent must be `relative`) that dims its container
 *  and shows a centered spinner + climbing percentage. */
export function BusyOverlay({
  label,
  className,
}: {
  label?: string;
  className?: string;
}) {
  const pct = useFakeProgress();
  return (
    <div
      className={cn(
        "absolute inset-0 z-20 flex items-center justify-center gap-2 bg-background/50 backdrop-blur-[1px]",
        className,
      )}
    >
      <Spinner className="h-5 w-5 text-muted-foreground" />
      <span className="text-sm font-medium text-muted-foreground">
        {label ? `${label}… ` : ""}
        {pct}%
      </span>
    </div>
  );
}

/** A floating pill (position it via `className`, e.g. `fixed bottom-6 …`) that
 *  shows a spinner + "<label>… NN%" for async work with no inline anchor —
 *  e.g. a slash-command insert that hits the server before the block appears. */
export function BusyPill({
  label,
  className,
}: {
  label: string;
  className?: string;
}) {
  const pct = useFakeProgress();
  return (
    <div
      role="status"
      className={cn(
        "flex items-center gap-2 rounded-full border border-border bg-background px-3 py-1.5 text-sm font-medium text-muted-foreground shadow-md",
        className,
      )}
    >
      <Spinner className="text-muted-foreground" />
      {label}… {pct}%
    </div>
  );
}
