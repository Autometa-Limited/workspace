import Link from "next/link";

// A little garment illustration: a plain shirt (neutral, card-toned, stitched
// outline) with a CONTRASTING patch sewn onto the chest — the patch is the
// theme accent (--primary), deliberately a different colour from the shirt, and
// carries the "404". A literal nod to the app's mending/stitch motif: a worn
// hole patched over. Theme-token based, so it adapts to the active theme.
function ShirtWithPatch({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 220 210"
      className={className}
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {/* shirt body — neutral fill + stitched dashed outline */}
      <path
        d="M96 30 C90 34 84 37 78 42 L44 60 L62 86 L82 74 L82 188 L138 188
           L138 74 L158 86 L176 60 L142 42 C136 37 130 34 124 30
           C118 42 102 42 96 30 Z"
        className="fill-card stroke-muted-foreground/55"
        strokeWidth={2}
        strokeDasharray="5 6"
      />
      {/* neckline rib */}
      <path
        d="M97 33 C103 43 117 43 123 33"
        className="stroke-muted-foreground/45"
        strokeWidth={1.6}
        strokeDasharray="4 5"
      />

      {/* the patch — contrasting accent colour, sewn on at an angle */}
      <g transform="rotate(-8 110 120)">
        <rect
          x="83"
          y="100"
          width="54"
          height="40"
          rx="4"
          className="fill-primary"
        />
        {/* tacking stitches around the patch (white thread) */}
        <rect
          x="87"
          y="104"
          width="46"
          height="32"
          rx="2"
          fill="none"
          className="stroke-background"
          strokeWidth={1.4}
          strokeDasharray="3 4"
        />
        <text
          x="110"
          y="121"
          textAnchor="middle"
          dominantBaseline="central"
          className="fill-background"
          fontSize="19"
          fontWeight="800"
          fontFamily="system-ui, sans-serif"
          letterSpacing="0.04em"
        >
          404
        </text>
      </g>
    </svg>
  );
}

// Themed 404 view. notion-clone shipped without a custom not-found.tsx, so any
// unknown route fell back to Next.js's bare "This page could not be found".
// Clean two-up layout: the patched shirt on one side, the message on the other.
// Rendered by both not-found.tsx files.
export function NotFoundView({ href = "/workspace" }: { href?: string }) {
  return (
    <div className="flex min-h-svh items-center justify-center bg-background px-6 py-12 text-foreground">
      <div className="grid w-full max-w-3xl items-center gap-10 sm:grid-cols-2">
        <div className="flex justify-center">
          <ShirtWithPatch className="w-52 sm:w-60" />
        </div>
        <div className="text-center sm:text-left">
          <p className="font-mono text-[11px] tracking-[0.2em] text-muted-foreground">
            404 &middot; PAGE NOT FOUND
          </p>
          <h1 className="mt-4 text-2xl font-bold leading-tight sm:text-3xl">
            This page wandered off.
          </h1>
          <p className="mx-auto mt-3 max-w-sm text-sm text-muted-foreground sm:mx-0">
            It doesn’t exist, was moved, or lost its way — so we patched a 404
            over the hole. Let’s stitch you back to where things make sense.
          </p>
          <Link
            href={href}
            className="mt-6 inline-flex items-center rounded-xl border-2 border-dashed border-border px-5 py-2.5 text-sm font-medium transition-colors hover:bg-muted"
          >
            Back to workspace
          </Link>
        </div>
      </div>
    </div>
  );
}
