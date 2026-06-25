import Link from "next/link";

// One small reusable patch: a rounded, slightly-rotated cloth square with an
// inset stitched (dashed) border so it reads as hand-sewn onto the shirt.
function Patch({
  x,
  y,
  w,
  h,
  rot = 0,
  fill,
  fillOpacity = 1,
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
  stitch?: string;
  children?: React.ReactNode;
}) {
  const cx = x + w / 2;
  const cy = y + h / 2;
  return (
    <g transform={`rotate(${rot} ${cx} ${cy})`}>
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx={3.5}
        className={fill}
        fillOpacity={fillOpacity}
      />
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

// An anime-style patchwork shirt: a soft tee built up from a few mismatched
// cloth patches stitched together, and ONE patch in the standout accent colour
// (--primary, unmistakably different from the rest) carrying the "404". A
// literal take on the app's mending motif. All theme-token based.
function PatchworkShirt({ className }: { className?: string }) {
  const SHIRT_D =
    "M104 34 C96 38 90 41 84 47 L48 66 C44 69 44 74 47 78 L66 92 " +
    "C70 95 76 93 78 88 L86 80 L86 196 C86 200 89 203 93 203 L147 203 " +
    "C151 203 154 200 154 196 L154 80 L162 88 C166 93 172 95 176 92 " +
    "L193 78 C196 74 196 69 192 66 L156 47 C150 41 144 38 136 34 " +
    "C130 45 110 45 104 34 Z";

  return (
    <svg
      viewBox="0 0 240 232"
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
      </defs>

      {/* base cloth */}
      <path d={SHIRT_D} className="fill-card" />

      {/* patchwork — clipped to the shirt so patches never spill over the edge.
          Neutral cloth patches are varied grey tints (foreground over the card
          base) so each is clearly visible; only the 404 patch is the accent
          colour, making it the unmistakable odd-one-out. */}
      <g clipPath="url(#shirtClip)">
        <Patch x={50} y={58} w={26} h={24} rot={-13} fill="fill-foreground" fillOpacity={0.14} />
        <Patch x={86} y={70} w={32} h={30} rot={-6} fill="fill-foreground" fillOpacity={0.08} />
        <Patch x={92} y={150} w={40} h={30} rot={4} fill="fill-foreground" fillOpacity={0.18} />
        <Patch x={96} y={108} w={22} h={20} rot={-9} fill="fill-foreground" fillOpacity={0.11} />

        {/* the odd one out: accent-coloured 404 patch */}
        <Patch
          x={122}
          y={74}
          w={40}
          h={32}
          rot={8}
          fill="fill-primary"
          stitch="stroke-background"
        >
          <g transform="rotate(8 142 90)">
            <text
              x={142}
              y={91}
              textAnchor="middle"
              dominantBaseline="central"
              className="fill-background"
              fontSize="17"
              fontWeight="800"
              fontFamily="system-ui, sans-serif"
              letterSpacing="0.04em"
            >
              404
            </text>
          </g>
        </Patch>

        {/* soft fabric folds for an anime-ish read */}
        <path
          d="M104 150 C112 168 112 186 108 200 M150 120 C150 150 148 178 144 198"
          className="stroke-muted-foreground/25"
          strokeWidth={1.4}
        />
      </g>

      {/* stitched outline over everything */}
      <path
        d={SHIRT_D}
        className="stroke-muted-foreground/60"
        strokeWidth={2}
        strokeDasharray="5 6"
      />
      {/* neckline rib */}
      <path
        d="M97 33 C103 44 117 44 123 33"
        className="stroke-muted-foreground/50"
        strokeWidth={1.6}
        strokeDasharray="4 5"
      />
    </svg>
  );
}

// Themed 404 view. notion-clone shipped without a custom not-found.tsx, so any
// unknown route fell back to Next.js's bare "This page could not be found".
// Two-up: the patchwork shirt on one side, the message on the other. Rendered
// by both not-found.tsx files.
export function NotFoundView({ href = "/workspace" }: { href?: string }) {
  return (
    <div className="flex min-h-svh items-center justify-center bg-background px-6 py-12 text-foreground">
      <div className="grid w-full max-w-3xl items-center gap-10 sm:grid-cols-2">
        <div className="flex justify-center">
          <PatchworkShirt className="w-52 sm:w-60" />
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
