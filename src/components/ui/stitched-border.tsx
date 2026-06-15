import { cn } from "@/lib/utils";

/**
 * A "stitched" dashed boundary — spaced dashes with round caps (the look of
 * thread stitched onto cloth), not CSS `border-dashed` (which renders as tiny
 * dots). Used by the home illustration frame and the untitled page/db cards so
 * the stitch is identical everywhere.
 *
 * Renders as an absolutely-positioned overlay (the parent must be `relative`)
 * and is `pointer-events-none` so clicks fall through. `preserveAspectRatio
 * none` stretches the box to the parent while `non-scaling-stroke` keeps the
 * dash + stroke uniform regardless of the box's shape. Colour comes from the
 * `currentColor` of `className` (e.g. `text-foreground/35`).
 */
export function StitchedBorder({
  className,
  rx = 5,
  strokeWidth = 1.5,
  dash = "5 9",
}: {
  className?: string;
  /** Corner radius in the 0–100 viewBox space. */
  rx?: number;
  strokeWidth?: number;
  /** SVG strokeDasharray: "<dash> <gap>". */
  dash?: string;
}) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      className={cn("pointer-events-none absolute inset-0 h-full w-full", className)}
    >
      <rect
        x="1"
        y="1"
        width="98"
        height="98"
        rx={rx}
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeDasharray={dash}
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
