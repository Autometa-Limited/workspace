import Link from "next/link";

// One woven cloth patch: a base colour, a cross-hatch thread weave on top (so it
// reads as fabric, not a flat block), and an inset stitched (dashed) border so
// it looks hand-sewn onto the shirt. `weave` is the id of a <pattern> defined
// once in the parent svg.
function Patch({
  x,
  y,
  w,
  h,
  rot = 0,
  fill,
  fillOpacity = 1,
  weave,
  stitch = "stroke-foreground/45",
  children,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  rot?: number;
  fill: string;
  fillOpacity?: number;
  weave: string;
  stitch?: string;
  children?: React.ReactNode;
}) {
  const cx = x + w / 2;
  const cy = y + h / 2;
  return (
    <g transform={`rotate(${rot} ${cx} ${cy})`}>
      <rect x={x} y={y} width={w} height={h} rx={3.5} className={fill} fillOpacity={fillOpacity} />
      <rect x={x} y={y} width={w} height={h} rx={3.5} fill={`url(#${weave})`} />
      <rect
        x={x + 3}
        y={y + 3}
        width={w - 6}
        height={h - 6}
        rx={2}
        fill="none"
        className={stitch}
        strokeWidth={1.2}
        strokeDasharray="3 4"
      />
      {children}
    </g>
  );
}

// An anime-style BAGGY tee (oversized, dropped shoulders, boxy relaxed body)
// built from several woven cloth patches stitched together — and ONE patch in
// the standout accent colour (--primary, unmistakably different) carrying the
// "404". A literal take on the app's mending motif. All theme-token based.
function PatchworkShirt({ className }: { className?: string }) {
  // Baggy drop-shoulder tee: wide neck, low oversized sleeves, boxy body.
  const SHIRT_D =
    "M106 46 C100 47 95 49 90 52 L48 74 C42 78 41 85 46 90 L82 108 " +
    "C87 110 93 108 95 102 L95 118 L90 214 C90 219 94 223 100 223 " +
    "L172 223 C178 223 182 219 182 214 L177 118 L177 102 " +
    "C179 108 185 110 190 108 L226 90 C231 85 230 78 224 74 " +
    "L182 52 C177 49 172 47 166 46 C156 60 116 60 106 46 Z";

  return (
    <svg
      viewBox="0 0 272 250"
      className={className}
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <defs>
        <clipPath id="shirtClip">
          <path d={SHIRT_D} />
        </clipPath>
        {/* cross-hatch thread weave for the neutral cloth patches */}
        <pattern id="weaveNeutral" width="6" height="6" patternUnits="userSpaceOnUse">
          <path
            d="M0 1.5 H6 M0 4.5 H6 M1.5 0 V6 M4.5 0 V6"
            className="stroke-foreground"
            strokeOpacity={0.22}
            strokeWidth={0.8}
          />
        </pattern>
        {/* lighter weave for the dark/accent 404 patch (white-ish thread) */}
        <pattern id="weaveLight" width="6" height="6" patternUnits="userSpaceOnUse">
          <path
            d="M0 1.5 H6 M0 4.5 H6 M1.5 0 V6 M4.5 0 V6"
            className="stroke-background"
            strokeOpacity={0.45}
            strokeWidth={0.8}
          />
        </pattern>
      </defs>

      {/* base cloth */}
      <path d={SHIRT_D} className="fill-card" />

      {/* woven patchwork, clipped to the shirt */}
      <g clipPath="url(#shirtClip)">
        <Patch x={54} y={78} w={28} h={26} rot={-13} fill="fill-foreground" fillOpacity={0.13} weave="weaveNeutral" />
        <Patch x={92} y={74} w={34} h={32} rot={-6} fill="fill-foreground" fillOpacity={0.08} weave="weaveNeutral" />
        <Patch x={100} y={158} w={44} h={32} rot={4} fill="fill-foreground" fillOpacity={0.17} weave="weaveNeutral" />
        <Patch x={102} y={116} w={24} h={22} rot={-9} fill="fill-foreground" fillOpacity={0.11} weave="weaveNeutral" />

        {/* the odd one out: accent-coloured WOVEN 404 patch */}
        <Patch
          x={132}
          y={78}
          w={44}
          h={34}
          rot={8}
          fill="fill-primary"
          weave="weaveLight"
          stitch="stroke-background"
        >
          <g transform="rotate(8 154 95)">
            <text
              x={154}
              y={96}
              textAnchor="middle"
              dominantBaseline="central"
              className="fill-background"
              fontSize="18"
              fontWeight="800"
              fontFamily="system-ui, sans-serif"
              letterSpacing="0.04em"
            >
              404
            </text>
          </g>
        </Patch>

        {/* soft baggy folds */}
        <path
          d="M112 158 C120 178 120 198 116 218 M164 128 C164 160 162 190 158 216"
          className="stroke-muted-foreground/25"
          strokeWidth={1.4}
        />
      </g>

      {/* stitched outline + neckline */}
      <path d={SHIRT_D} className="stroke-muted-foreground/60" strokeWidth={2} strokeDasharray="5 6" />
      <path
        d="M107 45 C114 57 158 57 165 45"
        className="stroke-muted-foreground/50"
        strokeWidth={1.6}
        strokeDasharray="4 5"
      />
    </svg>
  );
}

// Themed 404 view. notion-clone shipped without a custom not-found.tsx, so any
// unknown route fell back to Next.js's bare "This page could not be found".
// Two-up: the baggy patchwork shirt on one side, the message on the other.
export function NotFoundView({ href = "/workspace" }: { href?: string }) {
  return (
    <div className="flex min-h-svh items-center justify-center bg-background px-6 py-12 text-foreground">
      <div className="grid w-full max-w-3xl items-center gap-10 sm:grid-cols-2">
        <div className="flex justify-center">
          <PatchworkShirt className="w-56 sm:w-64" />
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
