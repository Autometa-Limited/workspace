import * as React from "react";
import { cn } from "@/lib/utils";
import { StitchedBorder } from "@/components/ui/stitched-border";

// A little fabric "patch" tucked INSIDE the card's bottom-right corner (clear
// of the top-right close button) — a plaid cloth square sewn on with a stitched
// (dashed) edge, echoing the whole point of Strays: patching a lost page back
// where it belongs. Decorative only — pointer-events-none, colour from
// currentColor. Shown when `stitch` is on.
function StitchPatch() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 40 40"
      className="pointer-events-none absolute bottom-2 right-2 h-10 w-10 -rotate-6"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {/* green cloth square (theme accent) sewn onto the card */}
      <rect
        x="11"
        y="11"
        width="18"
        height="18"
        rx="1.5"
        className="fill-primary opacity-30"
        stroke="none"
      />
      <rect
        x="11"
        y="11"
        width="18"
        height="18"
        rx="1.5"
        className="stroke-foreground opacity-30"
        strokeWidth={0.8}
      />
      {/* black tacking stitches around all four edges (hand-sewn) */}
      <path
        className="stroke-foreground"
        strokeWidth={1.5}
        d="M13.5 8 L13 14.5 M18 7.7 L18.5 14.5 M22.5 8 L22 14.5 M27 7.7 L27 14.5
           M13.5 25.5 L13 32 M18 25.5 L18.5 32.3 M22.5 25.5 L22 32 M27 25.5 L27 32.3
           M8 13.5 L14.5 13 M7.7 18 L14.5 18.5 M8 22.5 L14.5 22 M7.7 27 L14.5 27
           M25.5 13.5 L32 13 M25.5 18 L32.3 18.5 M25.5 22.5 L32 22 M25.5 27 L32.3 27"
      />
    </svg>
  );
}

// Shared hand-drawn "stitched" card — the app's house style for the login
// stamp card, toasts, and framed nudges. Uses the same StitchedBorder overlay
// the login page uses (proper thread stitches, not faint CSS `border-dashed`
// dots) so the look is identical everywhere from one source of truth.
//
// Parent is `relative` so the absolute StitchedBorder overlay can stretch to
// it; the subtle solid `border-border/60` gives the rounded clip its edge while
// the stitch sits on top. Pass `className` to position/size it. Set `stitch`
// to add a cross-stitch mending patch in the corner.
export const DashedCard = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & { stitch?: boolean }
>(function DashedCard({ className, children, stitch = false, ...props }, ref) {
  return (
    <div
      ref={ref}
      className={cn(
        "relative rounded-2xl border border-border/60 bg-card",
        className,
      )}
      {...props}
    >
      <StitchedBorder className="text-foreground/60" rx={6} strokeWidth={2} />
      {stitch && <StitchPatch />}
      {children}
    </div>
  );
});
