import { cn } from "@/lib/utils";

/**
 * A compact inline "pill" that shows the live progress of a multi-step action
 * (e.g. bulk delete/restore) — a spinner, a label with percentage and a
 * done/total count, and a thin progress bar. Reusable wherever a batch op runs
 * long enough to need feedback.
 */
export function ProgressPill({
  label,
  done,
  total,
  className,
}: {
  /** Present-tense verb, e.g. "Deleting" / "Restoring" / "Uploading". */
  label: string;
  done: number;
  total: number;
  className?: string;
}) {
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  return (
    <div
      role="progressbar"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={`${label} ${pct}%`}
      className={cn(
        "flex items-center gap-3 rounded-md border bg-muted px-3 py-2",
        className,
      )}
    >
      <span className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-muted-foreground/30 border-t-foreground" />
      <span className="text-sm text-muted-foreground">
        {label}… {pct}%{" "}
        <span className="tabular-nums text-muted-foreground/70">
          ({done}/{total})
        </span>
      </span>
      <div className="ml-auto h-1.5 w-32 shrink-0 overflow-hidden rounded-full bg-muted-foreground/15">
        <div
          className="h-full bg-foreground transition-[width] duration-500 ease-out"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
