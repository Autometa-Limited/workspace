"use client";

/**
 * A bit of joy when the sidebar collapses: Superman flies in fist-first and
 * rams the sidebar shut — cape billowing, chest S-shield showing — with a
 * comic speech bubble popping a one-liner / dad joke, then he zips away.
 *
 * Driven by a window event (`SUPERMAN_SHOVE_EVENT`) and mounted ONCE in the
 * workspace layout — a stable spot that does NOT unmount when the sidebar
 * swaps between its expanded/collapsed render branches, so the flight animation
 * never restarts mid-shove. The sidebar fires the event and delays the actual
 * collapse so Superman's shove visibly "causes" it.
 *
 * Theme-aware: the figure is `currentColor` (text-foreground) and the S-shield
 * is punched out with the theme `background` colour — a clean silhouette in
 * either theme, no hardcoded colours.
 */

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export const SUPERMAN_SHOVE_EVENT = "ws-superman-shove";
// How long the shove animation runs; the sidebar uses IMPACT_MS to time its
// collapse to the moment Superman's fist lands.
export const SUPERMAN_DURATION_MS = 3200;
export const SUPERMAN_IMPACT_MS = 1100;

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

// Flying Superman heading LEFT (into the sidebar), fist thrust forward, cape
// billowing back to the right. One colour (currentColor); the chest S-shield
// is a background-coloured cutout so it stays legible in both themes.
function SupermanFlying() {
  return (
    <svg
      viewBox="0 0 160 112"
      width="148"
      height="104"
      aria-label="Superman"
      role="img"
      className="drop-shadow-lg"
    >
      <g fill="currentColor">
        {/* Cape — big billowing sheet trailing up and right, scalloped edge */}
        <path d="M60 36 C96 14 142 16 156 34 C150 40 156 54 138 56 C143 47 130 47 128 54 C125 45 112 47 112 54 C109 45 96 48 92 56 C82 48 68 44 60 36 Z" />

        {/* Trailing leg (upper) */}
        <path d="M94 60 C116 58 140 56 156 62 C140 66 120 66 98 68 Z" />
        {/* Front leg (lower) */}
        <path d="M92 66 C112 68 134 70 150 78 C132 80 110 76 90 72 Z" />

        {/* Trailing arm tucked along the torso */}
        <path d="M70 52 C86 56 100 64 110 74 C100 76 86 72 72 64 Z" />

        {/* Torso */}
        <path d="M54 44 C62 36 80 36 90 46 C96 52 100 60 100 66 C90 72 72 72 64 64 C58 58 54 51 54 44 Z" />

        {/* Lead arm: shoulder → fist thrust up-left */}
        <path d="M60 44 C44 38 26 28 16 22 C11 19 7 24 11 27 C22 33 44 44 58 50 Z" />
        {/* Fist */}
        <circle cx="13" cy="23" r="7.5" />

        {/* Head, leading just behind the fist; hair swept back */}
        <circle cx="42" cy="37" r="11" />
        <path d="M36 28 C42 22 56 24 58 33 C51 30 45 31 38 34 Z" />
      </g>

      {/* Chest S-shield: diamond punched out with the theme background, then a
          stylised S in currentColor inside it. */}
      <path
        style={{ fill: "hsl(var(--background))" }}
        d="M67 50 L74 43 L81 51 L74 61 Z"
      />
      <path
        fill="currentColor"
        d="M78 48 C75.5 46 71 46 70.2 49 C69.6 51.2 72 52 74 52.8 C76 53.6 75.4 55 73.6 55 C72.4 55 71.4 54.4 70.8 53.6 L69 55.2 C70.2 57.2 73.4 57.6 75.4 56.2 C77.6 54.8 77 51.8 74.6 51 C72.9 50.4 71.6 50 71.9 49 C72.2 48.1 74 48 75.6 49.2 Z"
      />
    </svg>
  );
}

export function SupermanPush() {
  const [mounted, setMounted] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [line, setLine] = useState(LINES[0]);
  const cycleRef = useRef(0);

  useEffect(() => {
    setMounted(true);
    let timer: ReturnType<typeof setTimeout> | null = null;
    const onShove = () => {
      setLine(LINES[Math.floor(Math.random() * LINES.length)]);
      cycleRef.current += 1;
      setPlaying(true);
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setPlaying(false), SUPERMAN_DURATION_MS);
    };
    window.addEventListener(SUPERMAN_SHOVE_EVENT, onShove);
    return () => {
      window.removeEventListener(SUPERMAN_SHOVE_EVENT, onShove);
      if (timer) clearTimeout(timer);
    };
  }, []);

  if (!mounted || !playing) return null;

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
