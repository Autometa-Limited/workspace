import { cn } from "@/lib/utils";

/**
 * Charcoal / hand-drawn theme primitives, extracted from the login page so the
 * "pencil sketch" look can be reused anywhere (login, 403, empty states…)
 * instead of being copy-pasted.
 *
 * Two pieces:
 *  - <SketchFilter/>   the SVG filter that wobbles + softens any stroke so it
 *                      reads as charcoal pencil. Reference it from any element
 *                      with `filter="url(#sketch)"` (or a custom id).
 *  - <SketchDoodles/>  the full-bleed background field of faint doodled icons +
 *                      dashed "signal" connectors, already running through the
 *                      filter. Drop it into any `relative`/full-screen parent.
 *
 * Everything is deterministic (index math, no Math.random) so server + client
 * render identically with no hydration mismatch.
 */

// Notion-flavoured doodles. Clean paths, but rendered through the sketch filter
// so the strokes wobble and read as hand-drawn sketches — soothing, not sharp.
const D = {
  checkbox: <path d="M4 5h11a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z M7 11l3 3 5-6" />,
  toggleList: <path d="M5 7l3 2.5L5 12V7z M11 8h8 M11 13h6 M11 17h8" />,
  bulletList: <path d="M5 7h.5M9 7h10M5 12h.5M9 12h10M5 17h.5M9 17h8" />,
  page: <path d="M7 3h7l4 4v14H7z M14 3v4h4 M10 12h5 M10 16h5" />,
  table: <path d="M4 5h16v14H4z M4 10h16 M4 15h16 M10 5v14 M15 5v14" />,
  calendar: <path d="M4 6h16v14H4z M4 10h16 M8 3v5 M16 3v5 M8 14h.5M12 14h.5M16 14h.5" />,
  kanban: <path d="M4 5h4v14H4z M10 5h4v9h-4z M16 5h4v12h-4z" />,
  callout: <path d="M5 6h14v9H9l-3 3v-3H5z M9 10h6" />,
  quote: <path d="M6 5v14 M10 8h9 M10 12h9 M10 16h5" />,
  code: <path d="M9 8l-4 4 4 4 M15 8l4 4-4 4" />,
  heading: <path d="M6 5v14 M15 5v14 M6 12h9" />,
  link: <path d="M10 13a4 4 0 0 0 5 1l2-2a4 4 0 0 0-6-6l-1 1 M14 11a4 4 0 0 0-5-1l-2 2a4 4 0 0 0 6 6l1-1" />,
  pencil: <path d="M5 19l1.5-4.5L16 5l3 3-9.5 9.5z M14 7l3 3" />,
  hash: <path d="M9 4l-2 16 M16 4l-2 16 M5 9h15 M4 15h15" />,
  todo: <path d="M4 6h3v3H4z M5 7l1 1 1.5-2 M11 7h8 M4 14h3v3H4z M11 15h8" />,
  divider: <path d="M3 12h7 M14 12h7 M12 12h.01" />,
  people: <path d="M7 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M2 20c0-3 2.2-5 5-5s5 2 5 5 M15 5.5a3 3 0 0 1 0 5.5 M14 15c3 0 5 2 5 5" />,
  lock: <path d="M6 11h12v9H6z M8 11V8a4 4 0 0 1 8 0v3 M12 14v3" />,
  glasses: <path d="M2.5 12a2.8 2.8 0 1 0 5.6 0 2.8 2.8 0 0 0-5.6 0z M15.9 12a2.8 2.8 0 1 0 5.6 0 2.8 2.8 0 0 0-5.6 0z M8.1 12h7.8 M2.5 12l1.8-4 M21.5 12l-1.8-4" />,
  bulb: <path d="M9 18h6 M10 21h4 M12 3a6 6 0 0 1 4 10c-1 1-1 1.5-1 3H9c0-1.5 0-2-1-3a6 6 0 0 1 4-10z" />,
  clock: <path d="M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z M12 8v4l3 2" />,
  star: <path d="M12 3l2.5 6 6 .5-4.6 4 1.4 6L12 16.6 6.3 19.5l1.4-6L3 9.5l6-.5z" />,
  bell: <path d="M6 16v-5a6 6 0 1 1 12 0v5l2 2H4z M10 21h4" />,
  search: <path d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z M16.5 16.5L21 21" />,
  image: <path d="M4 5h16v14H4z M4 16l4-4 3 3 4-5 5 6 M8.5 9.5a1 1 0 1 1-2 0 1 1 0 0 1 2 0z" />,
  folder: <path d="M4 6h6l2 2h8v10H4z" />,
  chat: <path d="M4 5h16v11H9l-4 4v-4H4z M8 10h8 M8 13h5" />,
  flag: <path d="M6 3v18 M6 4h11l-2 4 2 4H6" />,
  pin: <path d="M12 21s6-5.5 6-10a6 6 0 1 0-12 0c0 4.5 6 10 6 10z M12 9a2 2 0 1 0 0 4 2 2 0 0 0 0-4z" />,
  bookmark: <path d="M7 4h10v16l-5-4-5 4z" />,
  target: <path d="M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M12 11.5h.5" />,
  star2: <path d="M12 3l1.6 6.4L20 11l-6.4 1.6L12 19l-1.6-6.4L4 11l6.4-1.6z" />,
  heart: <path d="M12 20s-7-4.5-9.2-9C1.4 7.6 3.5 4 7 4c2 0 3.4 1.2 5 3 1.6-1.8 3-3 5-3 3.5 0 5.6 3.6 4.2 7C19 15.5 12 20 12 20z" />,
  eye: <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z" />,
  at: <path d="M16 12a4 4 0 1 0-1 2.6 M16 8v5a2.5 2.5 0 0 0 5 0 9 9 0 1 0-3.2 6.8" />,
  rocket: <path d="M14 4c4-1 6 1 6 1s1 2-1 6c-2 3.5-6 6-6 6l-4-4s2.5-4 5-9z M10 16l-2 2 M6 14l-2 2 M8 18l-2 2" />,
  gear: <path d="M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z M12 2v3 M12 19v3 M4.2 4.2l2 2 M17.8 17.8l2 2 M2 12h3 M19 12h3 M4.2 19.8l2-2 M17.8 6.2l2-2" />,
  clip: <path d="M16 7l-7 7a3 3 0 0 0 4 4l7-7a5 5 0 0 0-7-7l-7 7a7 7 0 0 0 0 10" />,
  cube: <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z M12 3v9 M12 12l8-4.5 M12 12l-8-4.5" />,
  bookmarkRibbon: <path d="M8 3h8v18l-4-3-4 3z" />,
  grid: <path d="M4 4h7v7H4z M13 4h7v7h-7z M4 13h7v7H4z M13 13h7v7h-7z" />,
};

/**
 * The charcoal-pencil filter. Displace strokes with fractal noise, then soften
 * the edge a touch so it reads as drawn by hand, not a crisp vector. Render it
 * ONCE per page; reference with `filter="url(#<id>)"`.
 */
export function SketchFilter({
  id = "sketch",
  baseFrequency = 0.045,
  scale = 2.1,
  blur = 0.3,
  seed = 7,
}: {
  id?: string;
  baseFrequency?: number;
  scale?: number;
  blur?: number;
  seed?: number;
}) {
  return (
    <svg aria-hidden className="absolute h-0 w-0">
      <filter id={id} x="-20%" y="-20%" width="140%" height="140%">
        <feTurbulence
          type="fractalNoise"
          baseFrequency={baseFrequency}
          numOctaves={3}
          seed={seed}
          result="noise"
        />
        <feDisplacementMap in="SourceGraphic" in2="noise" scale={scale} />
        <feGaussianBlur stdDeviation={blur} />
      </filter>
    </svg>
  );
}

/**
 * Full-bleed background scatter of faint doodled icons + dashed signal
 * connectors, all run through <SketchFilter/>. Parent should be `relative`
 * (or this fills the nearest positioned ancestor). Pointer-events are off.
 */
export function SketchDoodles({ className }: { className?: string }) {
  const keys = Object.keys(D) as (keyof typeof D)[];
  const COLS = 20;
  const ROWS = 14;
  const items: {
    d: keyof typeof D;
    left: number;
    top: number;
    rotate: number;
    size: number;
  }[] = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const i = r * COLS + c;
      const jx = ((i * 37) % 11) - 5;
      const jy = ((i * 53) % 11) - 5;
      items.push({
        // Vary the icon by BOTH axes (+ a prime offset) so neighbours differ
        // and the set doesn't visibly tile/repeat in rows.
        d: keys[(c * 5 + r * 7 + ((c * r) % 3)) % keys.length],
        left: ((c + 0.5) / COLS) * 100 + jx * 0.5,
        top: ((r + 0.5) / ROWS) * 100 + jy * 0.6,
        rotate: ((i * 47) % 44) - 22,
        size: 13 + ((i * 13) % 11),
      });
    }
  }

  // Dashed signal lines sitting in the gaps between icons (offset half a cell).
  const signals: { left: number; top: number; rotate: number; len: number }[] = [];
  for (let r = 0; r < ROWS - 1; r++) {
    for (let c = 0; c < COLS - 1; c++) {
      const i = r * COLS + c;
      if ((i * 3 + r) % 2 !== 0) continue; // ~half the gaps, scattered
      signals.push({
        left: ((c + 1) / COLS) * 100,
        top: ((r + 1) / ROWS) * 100,
        rotate: ((i * 53) % 180) - 90,
        len: 22 + ((i * 9) % 26),
      });
    }
  }

  return (
    <div
      aria-hidden
      className={cn(
        "pointer-events-none absolute inset-0 overflow-hidden text-gray-400/80 dark:text-gray-600",
        className,
      )}
    >
      <SketchFilter />

      {/* curved "electron-flow" dashed connections threaded through the gaps */}
      {signals.map((s, i) => {
        const bow = 6 + (i % 3) * 5;
        const up = i % 2 === 0;
        return (
          <svg
            key={`sig-${i}`}
            viewBox={`0 0 ${s.len} ${bow * 2}`}
            fill="none"
            stroke="currentColor"
            strokeWidth={1}
            strokeLinecap="round"
            style={{
              position: "absolute",
              left: `${s.left}%`,
              top: `${s.top}%`,
              width: s.len,
              height: bow * 2,
              transform: `translate(-50%, -50%) rotate(${s.rotate}deg)`,
              filter: "url(#sketch)",
            }}
          >
            <path
              d={`M1 ${bow} Q ${s.len / 2} ${up ? 0 : bow * 2} ${s.len - 1} ${bow}`}
              strokeDasharray="6 4"
            />
            <circle cx="1.5" cy={bow} r="0.8" fill="currentColor" stroke="none" />
            <circle
              cx={s.len - 1.5}
              cy={bow}
              r="0.8"
              fill="currentColor"
              stroke="none"
            />
          </svg>
        );
      })}

      {/* icon doodles */}
      {items.map((s, i) => (
        <svg
          key={`ic-${i}`}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.3}
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{
            position: "absolute",
            left: `${s.left}%`,
            top: `${s.top}%`,
            width: s.size,
            height: s.size,
            transform: `translate(-50%, -50%) rotate(${s.rotate}deg)`,
            filter: "url(#sketch)",
          }}
        >
          {D[s.d]}
        </svg>
      ))}
    </div>
  );
}
