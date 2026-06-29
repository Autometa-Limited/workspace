import { SketchFilter } from "@/components/ui/sketch-doodles";

/**
 * A hand-stamped "ACCESS DENIED" rubber stamp, drawn in `currentColor` and run
 * through the sketch filter so the rings + lettering wobble like a pencil/ink
 * press rather than a crisp vector. Curved labels around the rim, the code in
 * the middle. Tilted, because a stamp is never perfectly straight.
 *
 * Colour comes from the parent text colour (e.g. `text-foreground/75`); size
 * from the `className` width (it's a square viewBox).
 */
export function AccessDeniedStamp({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 240 240" className={className} fill="none" aria-hidden>
      <defs>
        {/* a touch heavier than the doodle filter so it reads at stamp scale */}
        <SketchFilter id="sketch-stamp" baseFrequency={0.03} scale={3.4} seed={11} />
        {/* top label rides left→right over the top. Radius sits the cap-height
            band in the MIDDLE of the rim (between r=74 and r=112) — glyphs
            extend outward, so too large a radius pushes them past the outer
            ring (looked "stuck to the line"). */}
        <path id="adTop" d="M 35 120 A 85 85 0 0 1 205 120" fill="none" />
        {/* bottom label continues clockwise under the bottom (stays upright) */}
        <path id="adBot" d="M 208 120 A 88 88 0 0 1 32 120" fill="none" />
      </defs>

      <g
        filter="url(#sketch-stamp)"
        transform="rotate(-7 120 120)"
        stroke="currentColor"
        fill="currentColor"
      >
        {/* double rim */}
        <circle cx="120" cy="120" r="112" fill="none" strokeWidth="3.5" />
        <circle cx="120" cy="120" r="74" fill="none" strokeWidth="2.5" />

        {/* curved labels */}
        <text
          fontSize="23"
          fontWeight="800"
          letterSpacing="4"
          fontFamily="system-ui, sans-serif"
          stroke="none"
          style={{ textTransform: "uppercase" }}
        >
          <textPath href="#adTop" startOffset="50%" textAnchor="middle">
            Access Denied
          </textPath>
        </text>
        <text
          fontSize="16"
          fontWeight="700"
          letterSpacing="7"
          fontFamily="system-ui, sans-serif"
          stroke="none"
          style={{ textTransform: "uppercase" }}
        >
          <textPath href="#adBot" startOffset="50%" textAnchor="middle">
            Forbidden
          </textPath>
        </text>

        {/* side stars at 9 & 3 o'clock, sitting in the MIDDLE of the rim band
            (r≈93, same as the curved labels) and vertically centred */}
        <text
          x="27"
          y="120"
          fontSize="18"
          textAnchor="middle"
          dominantBaseline="central"
          stroke="none"
        >
          &#9733;
        </text>
        <text
          x="213"
          y="120"
          fontSize="18"
          textAnchor="middle"
          dominantBaseline="central"
          stroke="none"
        >
          &#9733;
        </text>

        {/* centre */}
        <text
          x="120"
          y="116"
          textAnchor="middle"
          dominantBaseline="central"
          fontSize="54"
          fontWeight="900"
          letterSpacing="2"
          fontFamily="system-ui, sans-serif"
          stroke="none"
        >
          403
        </text>
        <text
          x="120"
          y="150"
          textAnchor="middle"
          dominantBaseline="central"
          fontSize="11"
          fontWeight="700"
          letterSpacing="5"
          fontFamily="system-ui, sans-serif"
          stroke="none"
          style={{ textTransform: "uppercase" }}
        >
          No Entry
        </text>
      </g>
    </svg>
  );
}
