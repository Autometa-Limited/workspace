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

// An anime-style VERY BAGGY tee (oversized, dropped shoulders, long boxy relaxed
// body) built from many woven cloth patches stitched together — and ONE patch in
// the standout accent colour (--primary) carrying the "404". A literal take on
// the app's mending motif. All theme-token based.
function PatchworkShirt({ className }: { className?: string }) {
  const SHIRT_D =
    "M112 50 C104 51 97 54 90 58 L44 86 C38 90 37 98 43 103 L88 122 " +
    "C93 124 99 122 101 115 L101 130 C99 142 96 156 95 176 L92 252 " +
    "C92 258 97 262 104 262 L176 262 C183 262 188 258 188 252 L185 176 " +
    "C184 156 181 142 179 130 L179 115 C181 122 187 124 192 122 L237 103 " +
    "C243 98 242 90 236 86 L190 58 C183 54 176 51 168 50 " +
    "C158 66 122 66 112 50 Z";

  return (
    <svg
      viewBox="0 0 280 278"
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
        <pattern id="weaveNeutral" width="6" height="6" patternUnits="userSpaceOnUse">
          <path
            d="M0 1.5 H6 M0 4.5 H6 M1.5 0 V6 M4.5 0 V6"
            className="stroke-foreground"
            strokeOpacity={0.22}
            strokeWidth={0.8}
          />
        </pattern>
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

      {/* woven patchwork (more grey patches), clipped to the shirt */}
      <g clipPath="url(#shirtClip)">
        <Patch x={50} y={92} w={26} h={24} rot={-14} fill="fill-foreground" fillOpacity={0.13} weave="weaveNeutral" />
        <Patch x={98} y={80} w={36} h={32} rot={-6} fill="fill-foreground" fillOpacity={0.08} weave="weaveNeutral" />
        <Patch x={100} y={128} w={24} h={22} rot={-9} fill="fill-foreground" fillOpacity={0.16} weave="weaveNeutral" />
        <Patch x={108} y={176} w={48} h={36} rot={4} fill="fill-foreground" fillOpacity={0.11} weave="weaveNeutral" />
        <Patch x={150} y={206} w={30} h={26} rot={7} fill="fill-foreground" fillOpacity={0.17} weave="weaveNeutral" />
        <Patch x={202} y={94} w={26} h={24} rot={13} fill="fill-foreground" fillOpacity={0.1} weave="weaveNeutral" />
        <Patch x={96} y={206} w={28} h={24} rot={-7} fill="fill-foreground" fillOpacity={0.14} weave="weaveNeutral" />

        {/* the odd one out: accent-coloured WOVEN 404 patch */}
        <Patch
          x={142}
          y={86}
          w={48}
          h={36}
          rot={8}
          fill="fill-primary"
          weave="weaveLight"
          stitch="stroke-background"
        >
          <g transform="rotate(8 166 104)">
            <text
              x={166}
              y={105}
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
        </Patch>

        {/* soft baggy folds */}
        <path
          d="M114 176 C122 200 122 226 118 252 M170 142 C170 184 168 222 164 254"
          className="stroke-muted-foreground/25"
          strokeWidth={1.4}
        />
      </g>

      {/* stitched outline + neckline */}
      <path d={SHIRT_D} className="stroke-muted-foreground/60" strokeWidth={2} strokeDasharray="5 6" />
      <path
        d="M111 49 C118 61 162 61 169 49"
        className="stroke-muted-foreground/50"
        strokeWidth={1.6}
        strokeDasharray="4 5"
      />
    </svg>
  );
}

// Themed 404 view. notion-clone shipped without a custom not-found.tsx, so any
// unknown route fell back to Next.js's bare "This page could not be found".
// Rendered by the app-level not-found.tsx — deliberately OUTSIDE the workspace
// layout, so the 404 is a clean full-screen takeover with no sidebar. Because
// it sits outside that layout it doesn't inherit the per-user wsp-theme wrapper,
// so the caller passes `themeClass` (wsp-theme-<id> [dark]) to re-apply the
// active workspace palette — keeping --primary etc. on-theme.
export function NotFoundView({
  href = "/workspace",
  themeClass = "",
}: {
  href?: string;
  themeClass?: string;
}) {
  return (
    <div
      className={`${themeClass} flex min-h-svh items-center justify-center bg-background px-6 py-12 text-foreground`}
    >
      <div className="grid w-full max-w-3xl items-center gap-10 sm:grid-cols-2">
        <div className="flex justify-center">
          <PatchworkShirt className="w-56 sm:w-64" />
        </div>
        <div className="text-center sm:text-left">
          <p className="font-mono text-[11px] tracking-[0.2em] text-muted-foreground">
            404 &middot; PAGE NOT FOUND
          </p>
          <blockquote className="mt-4 text-2xl font-bold italic leading-snug sm:text-3xl">
            “If you fit in, it doesn’t mean you belong here.”
          </blockquote>
          <p className="mx-auto mt-3 max-w-sm text-sm text-muted-foreground sm:mx-0">
            This page slipped through the seams — it doesn’t exist, was moved, or
            lost its way. Let’s stitch you back to where you belong.
          </p>
          {/* plain anchor (not next/link): guarantees navigation even from a
              not-found boundary where the client router context can be absent */}
          <a
            href={href}
            className="mt-6 inline-flex items-center rounded-xl border-2 border-dashed border-border px-5 py-2.5 text-sm font-medium transition-colors hover:bg-muted"
          >
            Back to workspace
          </a>
        </div>
      </div>
    </div>
  );
}
