import { DashedCard } from "@/components/ui/dashed-card";
import { ScratchCard } from "@/components/ui/scratch-card";
import { AccessDeniedStamp } from "@/components/ui/access-denied-stamp";

// Full-screen, theme-aware "you can't open this" view. Shown instead of a bare
// 404 when a page EXISTS but the viewer isn't allowed to open it — most often a
// stray (orphan page) which, by design, only its owner/creator can reach. The
// Strays surface lists a member's own strays; this handles the case where a
// member follows a direct link to one they don't own.
//
// The ENTIRE card — including its stitched (dotted) boundary — sits UNDER a
// hand-torn scratch-off foil ("Scratch to find more"). The foil wraps the
// DashedCard (the card is padded in from the foil edge) so the torn edge falls
// OUTSIDE the dotted border, hiding it until you scratch. Drag to scratch the
// foil away and the 403 · RESTRICTED card is revealed underneath.
export function PageAccessDenied({ orphan = false }: { orphan?: boolean }) {
  return (
    <div className="flex min-h-svh items-center justify-center bg-background px-6 py-10 text-foreground">
      <ScratchCard
        className="w-full max-w-md p-3"
        hint="Scratch to find more"
        subHint="one does not simply NOT scratch this"
        revealAt={0.45}
        edge="rough"
      >
        <DashedCard stitch className="w-full px-8 py-10 text-center">
          {/* the charcoal "ACCESS DENIED" stamp is the hero of the reveal */}
          <AccessDeniedStamp className="mx-auto w-40 text-foreground/75" />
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
          <a
            href="/workspace"
            className="mt-7 inline-flex items-center rounded-xl border-2 border-dashed border-border px-5 py-2.5 text-sm font-medium transition-colors hover:bg-muted"
          >
            Back to workspace
          </a>
        </DashedCard>
      </ScratchCard>
    </div>
  );
}
