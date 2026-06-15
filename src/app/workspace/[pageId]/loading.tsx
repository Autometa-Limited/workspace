// Instant navigation feedback for /workspace/[pageId].
//
// The page's server component awaits several queries (page, ancestors,
// breadcrumbs, etc.), so without a loading boundary a click in the sidebar /
// page list left the OLD page on screen until the new RSC resolved — the
// navigation felt frozen ("jam"). This skeleton renders immediately into the
// main content area (the persistent sidebar + Liveblocks client stay mounted),
// then the real page swaps in. Matches the page's centered column + title so
// there's no layout jump.
export default function Loading() {
  return (
    <div className="flex h-full flex-col" aria-busy="true" aria-live="polite">
      {/* Header strip placeholder (breadcrumb row). */}
      <div className="flex h-11 items-center gap-2 border-b border-border/40 px-4">
        <div className="h-4 w-24 animate-pulse rounded bg-muted/50" />
        <div className="h-3 w-3 animate-pulse rounded bg-muted/40" />
        <div className="h-4 w-32 animate-pulse rounded bg-muted/50" />
      </div>

      {/* Centered content column — mirrors the page's max-w-4xl layout. */}
      <div className="flex-1 overflow-hidden">
        <div className="mx-auto max-w-4xl px-8 pt-16">
          <div className="h-10 w-2/3 animate-pulse rounded-md bg-muted/50" />
          <div className="mt-8 space-y-3">
            <div className="h-4 w-full animate-pulse rounded bg-muted/30" />
            <div className="h-4 w-11/12 animate-pulse rounded bg-muted/30" />
            <div className="h-4 w-4/5 animate-pulse rounded bg-muted/30" />
            <div className="h-4 w-3/4 animate-pulse rounded bg-muted/30" />
          </div>
        </div>
      </div>
    </div>
  );
}
