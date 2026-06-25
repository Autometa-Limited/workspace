import Link from "next/link";
import { Lock } from "lucide-react";

// Full-screen, theme-aware "you can't open this" view. Shown instead of a bare
// 404 when a page EXISTS but the viewer isn't allowed to open it — most often a
// stray (orphan page) which, by design, only its owner/creator can reach. The
// Strays surface lists a member's own strays; this page handles the case where
// a member follows a direct link to one they don't own.
//
// Visual: the OKR app's dotted-numeral motif, re-skinned onto workspace theme
// tokens (--background / --foreground / --primary) and the dashed house style
// so it inherits the active workspace theme instead of a hardcoded palette.
export function PageAccessDenied({ orphan = false }: { orphan?: boolean }) {
  return (
    <div className="relative flex min-h-svh flex-col overflow-hidden bg-background text-foreground">
      {/* status breadcrumb */}
      <div className="flex items-center gap-2 px-6 pt-8 font-mono text-[11px] tracking-widest text-muted-foreground sm:px-10">
        <span className="h-2 w-2 animate-pulse rounded-full bg-primary" />
        403 &middot; RESTRICTED &middot; OWNER_ONLY
      </div>

      <div className="relative z-10 flex flex-1 flex-col justify-center px-6 sm:px-10">
        <span className="mb-5 inline-flex h-12 w-12 items-center justify-center rounded-2xl border-2 border-dashed border-border/70 bg-card">
          <Lock className="h-5 w-5 text-primary" />
        </span>
        <h1 className="max-w-lg text-2xl font-bold leading-tight sm:text-4xl">
          {orphan
            ? "This page is visible to its owner only."
            : "You don’t have access to this page."}
        </h1>
        <p className="mt-4 max-w-md text-sm text-muted-foreground sm:text-base">
          {orphan
            ? "It’s a stray — a page that lost its home. Only the workspace owner can open it to file it back where it belongs. Ask them to share or restore it."
            : "It’s restricted to a teamspace or person you’re not part of. Ask the workspace owner to share it with you."}
        </p>
        <div className="mt-8">
          <Link
            href="/workspace"
            className="inline-flex items-center rounded-xl border-2 border-dashed border-border px-5 py-2.5 text-sm font-medium transition-colors hover:bg-muted"
          >
            Back to workspace
          </Link>
        </div>
      </div>

      {/* giant dotted 403, themed to the active workspace --primary */}
      <div className="pointer-events-none relative h-[30vh] w-full shrink-0 select-none sm:h-[40vh] lg:h-[45vh]">
        <svg
          viewBox="0 0 900 350"
          preserveAspectRatio="xMidYMid meet"
          className="absolute inset-0 h-full w-full"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <pattern
              id="access-dots"
              x="0"
              y="0"
              width="8"
              height="8"
              patternUnits="userSpaceOnUse"
            >
              <circle cx="4" cy="4" r="2" className="fill-primary" opacity="0.3" />
            </pattern>
            <mask id="access-text">
              <text
                x="50%"
                y="55%"
                textAnchor="middle"
                dominantBaseline="central"
                fontSize="320"
                fontWeight="900"
                fontFamily="system-ui, sans-serif"
                letterSpacing="-0.05em"
                fill="white"
              >
                403
              </text>
            </mask>
          </defs>
          <rect
            width="100%"
            height="100%"
            fill="url(#access-dots)"
            mask="url(#access-text)"
          />
        </svg>
      </div>
    </div>
  );
}
