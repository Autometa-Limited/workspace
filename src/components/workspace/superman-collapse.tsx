"use client";

/**
 * A bit of joy when the sidebar collapses: a Superman flies in, fist-first,
 * and rams the sidebar shut — cape billowing, chest S-shield showing — with a
 * comic speech bubble popping a one-liner / dad joke, then he zips away.
 * Purely decorative, transient (≈3.2s), triggered only on collapse.
 *
 * Theme-aware by design: the figure is filled with `currentColor`
 * (text-foreground), and the S-shield is punched out with the theme
 * `background` colour, so it reads as a clean silhouette in either theme — no
 * hardcoded colours.
 */

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const LINES = [
  "Allow me — *SHOVE* — there we go!",
  "Up, up, and a-way more screen space!",
  "Lighter than Krypton, this sidebar.",
  "Faster than a speeding bullet. You're welcome!",
  "I bench-press planets — this is my warm-up.",
  "Clutter? Not on my watch.",
  "WHOOSH! Sidebar handled.",
  "I told it a joke… it wouldn't expand on it.",
  "Saving the day, one collapsed pixel at a time.",
  "Stand back — Man of Steel doing chores.",
];

// Classic flying Superman silhouette, heading LEFT (into the sidebar), fist
// leading, cape billowing back to the right. One colour (currentColor); the
// chest S-shield is a background-coloured cutout so it stays legible on the
// silhouette in both themes.
function SupermanFlying() {
  return (
    <svg
      viewBox="0 0 150 96"
      width="132"
      height="84"
      aria-label="Superman"
      role="img"
      className="drop-shadow-lg"
    >
      <g fill="currentColor">
        {/* Cape — big billowing sheet trailing up and to the right, scalloped
            bottom edge for that classic wind-whipped look. */}
        <path d="M70 30 C104 14 132 18 146 30 C132 34 138 48 120 50 C124 41 112 42 110 48 C108 40 96 44 96 50 C96 42 82 44 82 52 C78 44 72 40 70 30 Z" />

        {/* Rear leg (upper, trailing) */}
        <path d="M84 54 C104 52 124 50 140 56 C124 60 110 60 92 62 Z" />
        {/* Front leg (lower) */}
        <path d="M82 60 C100 62 118 64 132 72 C116 74 100 70 84 66 Z" />

        {/* Torso — angled from shoulders down to hips */}
        <path d="M44 40 C50 32 64 32 72 38 C80 44 84 50 86 58 C78 64 64 64 56 58 C50 53 46 47 44 40 Z" />

        {/* Leading arm: shoulder → extended fist at far left */}
        <path d="M50 40 C36 40 18 38 8 42 C4 43.5 4 47.5 8 49 C20 51 38 50 52 48 Z" />
        {/* Fist */}
        <circle cx="9" cy="45.5" r="6.5" />

        {/* Trailing arm tucked along the torso */}
        <path d="M58 44 C70 46 82 52 90 60 C82 62 70 60 60 54 Z" />

        {/* Head, leading just behind the fist; hair swept back */}
        <circle cx="34" cy="36" r="10" />
        <path d="M30 28 C36 22 50 24 52 32 C46 30 40 31 34 33 C32 30 31 29 30 28 Z" />
      </g>

      {/* Chest S-shield: diamond punched out with the theme background, then a
          stylised S in currentColor inside it. Reads on the silhouette in
          light and dark. */}
      <path
        style={{ fill: "hsl(var(--background))" }}
        d="M61 41 L67 36 L73 42 L67 51 Z"
      />
      <path
        fill="currentColor"
        d="M70 40 C68 38 64 38 63.5 41 C63.5 43 66 43.5 67.5 44.2 C69 45 68.5 46 67 46 C65.8 46 65 45.4 64.6 44.7 L63 46 C64 47.6 66.6 48 68.2 47 C70 46 69.6 43.8 67.8 43 C66.4 42.4 65.4 42 65.6 41.2 C65.8 40.4 67.2 40.3 68.4 41.2 Z"
      />
    </svg>
  );
}

export function SupermanPush({
  show,
  onDone,
}: {
  show: boolean;
  onDone: () => void;
}) {
  const [mounted, setMounted] = useState(false);
  const [line, setLine] = useState(LINES[0]);
  const cycleRef = useRef(0);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!show) return;
    setLine(LINES[Math.floor(Math.random() * LINES.length)]);
    cycleRef.current += 1;
    const t = setTimeout(onDone, 3200);
    return () => clearTimeout(t);
  }, [show, onDone]);

  if (!mounted || !show) return null;

  return createPortal(
    <div
      key={cycleRef.current}
      className="superman-push-overlay pointer-events-none fixed left-2 top-2 z-[60] text-foreground"
    >
      <div className="relative flex items-center gap-2">
        <SupermanFlying />
        {/* Comic speech bubble to his right */}
        <div className="superman-push-bubble relative max-w-[190px] rounded-2xl border-2 border-foreground/80 bg-background px-3 py-2 shadow-xl">
          <p className="text-[12.5px] font-bold leading-snug text-foreground">
            {line}
          </p>
          {/* Tail pointing left toward Superman */}
          <span className="absolute -left-[10px] top-1/2 h-0 w-0 -translate-y-1/2 border-b-8 border-r-[11px] border-t-8 border-b-transparent border-r-foreground/80 border-t-transparent" />
          <span className="absolute -left-[6px] top-1/2 h-0 w-0 -translate-y-1/2 border-b-[6px] border-r-[8px] border-t-[6px] border-b-transparent border-r-background border-t-transparent" />
        </div>
      </div>
    </div>,
    document.body,
  );
}
