"use client";

/**
 * A bit of joy for the collapsed sidebar rail: a chibi Superman braced against
 * the rail's edge as if he's the one holding it shut, with a comic-style speech
 * bubble popping a Superman one-liner / dad joke. Click the bubble (or Supes)
 * for a fresh joke. Purely decorative — no behaviour, no network.
 *
 * Superman's iconic blue/red/yellow are intentional illustration colours, not
 * themeable chrome; the speech bubble itself uses theme tokens so it reads in
 * light and dark.
 */

import { useCallback, useEffect, useState } from "react";

const LINES = [
  "Is it a bird? Is it a plane? No — it's more screen space!",
  "Don't worry, I've got the sidebar. It's lighter than Krypton.",
  "Up, up, and a-way more room for your pages!",
  "Faster than a speeding bullet, roomier than a cluttered sidebar.",
  "I bench-press planets — this rail is just my warm-up.",
  "My only weakness? Kryptonite. And messy navigation.",
  "Why did Superman cross the road? To fight clutter on the other side!",
  "Knock knock. Who's there? Super. Super-vision of your workspace!",
  "I told the sidebar a joke… it just wouldn't expand on it.",
  "Why did the page go to therapy? Too many unresolved issues. 📄",
  "I'd fly you to your notes, but the sidebar was in the way. Fixed it.",
  "They call me the Man of Steel. This sidebar? Man of Chill now.",
  "What do you call a tidy workspace? A job for Superman. You're welcome.",
  "Saving the day, one collapsed pixel at a time.",
];

// Compact chibi Superman, facing the rail edge with both fists braced against
// it — the "I'm holding the sidebar shut" pose. Cape streams back to the left.
function SupermanFigure() {
  return (
    <svg
      viewBox="0 0 48 64"
      width="40"
      height="54"
      aria-hidden="true"
      className="superman-strain drop-shadow-sm"
    >
      {/* Cape streaming back (left) */}
      <path
        d="M22 20 C8 24 6 44 10 58 C16 50 20 44 24 40 Z"
        fill="#c0192b"
      />
      {/* Body / suit */}
      <rect x="18" y="22" width="16" height="22" rx="6" fill="#1f5fd0" />
      {/* Red trunks */}
      <rect x="18" y="40" width="16" height="7" rx="3" fill="#c0192b" />
      {/* Legs */}
      <rect x="20" y="46" width="5" height="12" rx="2.5" fill="#1f5fd0" />
      <rect x="27" y="46" width="5" height="12" rx="2.5" fill="#1f5fd0" />
      {/* Red boots */}
      <rect x="19.5" y="56" width="6" height="5" rx="2" fill="#c0192b" />
      <rect x="26.5" y="56" width="6" height="5" rx="2" fill="#c0192b" />
      {/* S-shield */}
      <path
        d="M26 27 l4 0 -1.5 3 2 0 -4 5 1.5 -3.5 -2 0 Z"
        fill="#f5d020"
        stroke="#c0192b"
        strokeWidth="0.6"
      />
      {/* Arms braced against the rail edge (right) */}
      <rect x="32" y="26" width="11" height="4.5" rx="2.25" fill="#1f5fd0" />
      <rect x="32" y="33" width="11" height="4.5" rx="2.25" fill="#1f5fd0" />
      {/* Fists */}
      <circle cx="43" cy="28.2" r="3" fill="#f1c27d" />
      <circle cx="43" cy="35.2" r="3" fill="#f1c27d" />
      {/* Head */}
      <circle cx="26" cy="15" r="8" fill="#f1c27d" />
      {/* Hair + signature spit-curl */}
      <path
        d="M18.5 13 C19 6 33 6 33.5 13 C30 10 28 11 26 11 C24 11 21 10 18.5 13 Z"
        fill="#15233b"
      />
      <path d="M24 11 q2 1.5 0.5 3.5" fill="none" stroke="#15233b" strokeWidth="1.2" strokeLinecap="round" />
      {/* Eyes */}
      <circle cx="24" cy="15.5" r="1" fill="#15233b" />
      <circle cx="28.5" cy="15.5" r="1" fill="#15233b" />
      {/* Confident smile */}
      <path d="M23.5 18.5 q2.5 2 5 0" fill="none" stroke="#15233b" strokeWidth="1" strokeLinecap="round" />
    </svg>
  );
}

export function SupermanCollapse() {
  const [idx, setIdx] = useState(0);
  const [popKey, setPopKey] = useState(0);

  // Pick a random opener on mount (client-only, so no hydration mismatch on the
  // server — we start at 0 and shuffle in an effect).
  useEffect(() => {
    setIdx(Math.floor(Math.random() * LINES.length));
  }, []);

  const nextJoke = useCallback(() => {
    setIdx((cur) => {
      let n = cur;
      while (n === cur && LINES.length > 1) {
        n = Math.floor(Math.random() * LINES.length);
      }
      return n;
    });
    setPopKey((k) => k + 1);
  }, []);

  return (
    <div className="relative mt-auto flex w-full flex-col items-center pb-1 select-none">
      {/* Comic speech bubble — anchored above Superman and allowed to overflow
          the thin rail to the RIGHT, popping out over the page like a comic
          panel. The parent rail sets `relative z-30` so this paints over the
          page content next to it. */}
      <button
        type="button"
        onClick={nextJoke}
        title="Tell me another one, Supes"
        aria-label="New Superman joke"
        className="group absolute bottom-[52px] left-1/2 z-50 w-[168px] -translate-x-[18px]"
      >
        <div
          key={popKey}
          className="superman-pop relative rounded-2xl border-2 border-foreground/80 bg-background px-3 py-2 text-left shadow-lg"
        >
          <p className="text-[11px] font-semibold leading-snug text-foreground">
            {LINES[idx]}
          </p>
          <span className="mt-1 block text-[9px] font-bold uppercase tracking-wider text-[#c0192b] opacity-70 group-hover:opacity-100">
            ★ tap for another
          </span>
          {/* Bubble tail pointing down-left toward Superman */}
          <span className="absolute -bottom-[9px] left-4 h-0 w-0 border-l-8 border-r-8 border-t-[10px] border-l-transparent border-r-transparent border-t-foreground/80" />
          <span className="absolute -bottom-[5px] left-[18px] h-0 w-0 border-l-[6px] border-r-[6px] border-t-[7px] border-l-transparent border-r-transparent border-t-background" />
        </div>
      </button>

      {/* Superman braced against the rail edge (right) */}
      <button
        type="button"
        onClick={nextJoke}
        aria-label="Superman"
        className="self-end transition-transform duration-200 hover:scale-110 active:scale-95"
      >
        <SupermanFigure />
      </button>
    </div>
  );
}
