"use client";

/**
 * A bit of joy when the sidebar collapses: a single-colour Superman
 * silhouette swoops in and "shoves" the sidebar shut, with a comic speech
 * bubble popping a Superman one-liner / dad joke, then fades away. Purely
 * decorative, transient (≈2.6s), and triggered only on collapse.
 *
 * Theme-aware by design: the figure is one shape filled with `currentColor`
 * (text-foreground), so it reads as a clean dark-on-light / light-on-dark
 * silhouette in either theme — no hardcoded colours.
 */

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const LINES = [
  "Allow me — *shove* — there we go!",
  "Up, up, and a-way more screen space!",
  "Lighter than Krypton, this sidebar.",
  "Faster than a speeding bullet. You're welcome.",
  "I bench-press planets — this is my warm-up.",
  "Clutter? Not on my watch.",
  "Whoosh! Sidebar handled.",
  "I told it a joke… it just wouldn't expand on it.",
  "Saving the day, one collapsed pixel at a time.",
  "Stand back — Man of Steel doing chores.",
];

// Single-colour Superman silhouette in a left-pushing stance: arms extended
// left against the rail, legs braced, cape streaming right. One fill =
// currentColor so it inherits the theme.
function SupermanSilhouette() {
  return (
    <svg
      viewBox="0 0 96 80"
      width="92"
      height="76"
      aria-hidden="true"
      fill="currentColor"
      className="drop-shadow-md"
    >
      {/* Cape streaming back to the right */}
      <path d="M52 24 C74 22 92 30 92 30 C84 40 74 44 60 46 C58 38 54 30 52 24 Z" />
      {/* Head */}
      <circle cx="50" cy="16" r="9" />
      {/* Torso */}
      <path d="M40 24 C46 22 56 22 60 26 L58 50 C52 54 44 54 40 50 Z" />
      {/* Both arms extended LEFT, pushing */}
      <path d="M42 30 L10 33 C7 33 5 35 5 37.5 C5 40 7 42 10 41.5 L44 39 Z" />
      <path d="M42 38 L14 42 C11 42 9 44 9 46 C9 48 11 49.5 14 49 L44 46 Z" />
      {/* Braced legs */}
      <path d="M42 50 L34 72 C33 75 36 77 38 75 L48 54 Z" />
      <path d="M52 52 L56 74 C56 77 60 77 60 74 L58 52 Z" />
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
    const t = setTimeout(onDone, 2600);
    return () => clearTimeout(t);
  }, [show, onDone]);

  if (!mounted || !show) return null;

  return createPortal(
    <div
      key={cycleRef.current}
      className="superman-push-overlay pointer-events-none fixed left-3 top-1/2 z-[60] -translate-y-1/2 text-foreground"
    >
      <div className="relative flex items-center gap-2">
        <SupermanSilhouette />
        {/* Comic speech bubble to his right */}
        <div className="superman-push-bubble relative max-w-[180px] rounded-2xl border-2 border-foreground/80 bg-background px-3 py-2 shadow-lg">
          <p className="text-[12px] font-semibold leading-snug text-foreground">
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
