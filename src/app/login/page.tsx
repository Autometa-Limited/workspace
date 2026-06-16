"use client";

import { useState } from "react";
import { LayoutGrid } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { StitchedBorder } from "@/components/ui/stitched-border";

// Google "G" mark — fixed brand colours (not themed).
function GoogleMark({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 48 48" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5h-1.9V20H24v8h11.3c-1.6 4.7-6.1 8-11.3 8a12 12 0 1 1 0-24c3 0 5.8 1.1 7.9 3l5.7-5.7A20 20 0 1 0 24 44c11 0 20-8 20-20 0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8A12 12 0 0 1 24 12c3 0 5.8 1.1 7.9 3l5.7-5.7A20 20 0 0 0 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2A12 12 0 0 1 12.7 28l-6.6 5.1A20 20 0 0 0 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H24v8h11.3a12 12 0 0 1-4.1 5.6l6.2 5.2C41 36.5 44 31 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

// Notion-flavoured doodles. Clean paths, but rendered through a turbulence /
// displacement filter (see Doodles) so the strokes wobble and read as
// hand-drawn sketches — soothing, not sharp UI icons.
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

// Background scatter. Deterministic (index math, no Math.random) so server +
// client render identically. Two layers: dashed "signal" segments threaded
// through the gaps, and the icon doodles. Everything runs through a
// turbulence + soft-blur filter so the strokes read as charcoal/pencil sketches.
function Doodles() {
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
      className="pointer-events-none absolute inset-0 overflow-hidden text-gray-400/80 dark:text-gray-600"
    >
      {/* Charcoal/pencil: displace strokes with fractal noise, then soften the
          edge a touch so it reads as drawn by hand, not a crisp vector. */}
      <svg className="absolute h-0 w-0">
        <filter id="sketch" x="-20%" y="-20%" width="140%" height="140%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.045"
            numOctaves={3}
            seed={7}
            result="noise"
          />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale="2.1" />
          <feGaussianBlur stdDeviation="0.3" />
        </filter>
      </svg>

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

// Self-serve Google sign-in.
export default function LoginPage() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const signIn = async () => {
    setError(null);
    setLoading(true);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=/workspace`,
      },
    });
    if (error) {
      setError(error.message);
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-gradient-to-b from-muted/50 via-background to-muted/30 px-4 py-10">
      <Doodles />

      {/* "Stamp" card: a framed panel with a stitched/perforated edge. */}
      <div className="relative w-full max-w-sm">
        <div className="relative rounded-2xl border border-border/60 bg-card/90 p-8 shadow-xl backdrop-blur-sm sm:p-10">
          <StitchedBorder className="text-foreground/60" rx={6} strokeWidth={2} />
          <div className="relative flex flex-col items-center gap-6 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-foreground text-background shadow-sm">
              <LayoutGrid className="h-7 w-7" />
            </div>

            <div className="space-y-1.5">
              <h1 className="text-2xl font-semibold tracking-tight">Workspace</h1>
              <p className="text-sm text-muted-foreground">
                Your all-in-one workspace — sign in to continue.
              </p>
            </div>

            <Button
              onClick={signIn}
              disabled={loading}
              size="lg"
              variant="outline"
              className="w-full gap-2.5 bg-background"
            >
              {loading ? (
                "Redirecting…"
              ) : (
                <>
                  <GoogleMark className="h-5 w-5" />
                  Continue with Google
                </>
              )}
            </Button>

            {error && <p className="text-xs text-destructive">{error}</p>}

            <p className="text-[11px] leading-relaxed text-muted-foreground/70">
              New here? Signing in sets up your workspace automatically.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
