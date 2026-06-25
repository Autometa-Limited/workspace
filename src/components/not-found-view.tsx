import Link from "next/link";
import { DashedCard } from "@/components/ui/dashed-card";

// Themed 404 view. notion-clone shipped without a custom not-found.tsx, so any
// unknown route fell back to Next.js's bare "This page could not be found".
//
// Built in the app's house style: a single stitched DashedCard (which carries
// the StitchedBorder boundary) with the corner mending-patch — a deliberate nod
// to the 404 itself, a lost page stitched back where it belongs. Kept clean and
// centred (one card, no busy motifs) and fully theme-token based so it inherits
// the active workspace theme. Rendered by both not-found.tsx files.
export function NotFoundView({ href = "/workspace" }: { href?: string }) {
  return (
    <div className="flex min-h-svh items-center justify-center bg-background px-6 py-10 text-foreground">
      <DashedCard stitch className="w-full max-w-md px-8 py-10 text-center">
        <p className="font-mono text-[11px] tracking-[0.2em] text-muted-foreground">
          404 &middot; PAGE NOT FOUND
        </p>
        <p className="mt-6 text-7xl font-black leading-none tracking-tight text-primary sm:text-8xl">
          404
        </p>
        <h1 className="mt-6 text-xl font-semibold">This page wandered off.</h1>
        <p className="mx-auto mt-2 max-w-xs text-sm text-muted-foreground">
          It doesn’t exist, was moved, or lost its way. Let’s stitch you back to
          where things make sense.
        </p>
        <Link
          href={href}
          className="mt-7 inline-flex items-center rounded-xl border-2 border-dashed border-border px-5 py-2.5 text-sm font-medium transition-colors hover:bg-muted"
        >
          Back to workspace
        </Link>
      </DashedCard>
    </div>
  );
}
