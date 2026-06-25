import Link from "next/link";
import { Lock } from "lucide-react";
import { DashedCard } from "@/components/ui/dashed-card";

// Full-screen, theme-aware "you can't open this" view. Shown instead of a bare
// 404 when a page EXISTS but the viewer isn't allowed to open it — most often a
// stray (orphan page) which, by design, only its owner/creator can reach. The
// Strays surface lists a member's own strays; this handles the case where a
// member follows a direct link to one they don't own.
//
// Same clean stitch house-style as NotFoundView: one centred stitched
// DashedCard, no busy motifs, fully theme-token based.
export function PageAccessDenied({ orphan = false }: { orphan?: boolean }) {
  return (
    <div className="flex min-h-svh items-center justify-center bg-background px-6 py-10 text-foreground">
      <DashedCard stitch className="w-full max-w-md px-8 py-10 text-center">
        <p className="font-mono text-[11px] tracking-[0.2em] text-muted-foreground">
          403 &middot; RESTRICTED
        </p>
        <span className="mx-auto mt-6 inline-flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
          <Lock className="h-5 w-5 text-primary" />
        </span>
        <h1 className="mt-5 text-xl font-semibold">
          {orphan
            ? "Visible to its owner only"
            : "You don’t have access to this page"}
        </h1>
        <p className="mx-auto mt-2 max-w-xs text-sm text-muted-foreground">
          {orphan
            ? "It’s a stray — a page that lost its home. Only the workspace owner can open it to file it back. Ask them to share or restore it."
            : "It’s restricted to a teamspace or person you’re not part of. Ask the workspace owner to share it with you."}
        </p>
        <Link
          href="/workspace"
          className="mt-7 inline-flex items-center rounded-xl border-2 border-dashed border-border px-5 py-2.5 text-sm font-medium transition-colors hover:bg-muted"
        >
          Back to workspace
        </Link>
      </DashedCard>
    </div>
  );
}
