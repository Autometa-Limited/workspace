"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * A scratch-off card. Renders `children` (the thing to reveal) with an opaque
 * "foil" canvas on top; dragging the pointer erases the foil (canvas
 * `destination-out`) to reveal what's underneath. Once enough is scratched it
 * auto-clears. Reusable — drop any node in as the reveal target.
 *
 * Theme-aware: the foil colour follows light/dark so it sits in the same
 * charcoal/pencil family as the rest of the app. Works with mouse + touch via
 * Pointer Events.
 */
export function ScratchCard({
  children,
  className,
  hint = "Scratch to reveal",
  subHint,
  brushRadius = 24,
  revealAt = 0.5,
  edge = "dashed",
  onReveal,
}: {
  children: React.ReactNode;
  className?: string;
  /** Big label drawn on the foil. */
  hint?: string;
  /** Smaller second line under the hint. */
  subHint?: string;
  /** Eraser radius in CSS px. */
  brushRadius?: number;
  /** Fraction scratched (0–1) at which it auto-reveals the rest. */
  revealAt?: number;
  /**
   * Foil boundary look:
   *  - "dashed": clean dashed inset rectangle (default)
   *  - "rough":  hand-torn wavy edge — the foil fills a jittered outline and
   *              sits slightly inset so the card shows through around the tear.
   */
  edge?: "dashed" | "rough";
  onReveal?: () => void;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const moves = useRef(0);
  const [revealed, setRevealed] = useState(false);

  // Paint the foil cover: solid base, a dashed inset border, a faint speckle,
  // and the hint text. Charcoal-family colours, swapped for dark mode.
  const paintCover = useCallback(
    (ctx: CanvasRenderingContext2D, w: number, h: number) => {
      const dark = document.documentElement.classList.contains("dark");
      const foil = dark ? "#3f3f46" : "#d4d4d8";
      const ink = dark ? "#a1a1aa" : "#52525b";

      ctx.globalCompositeOperation = "source-over";
      ctx.clearRect(0, 0, w, h);

      // Deterministic jitter in [-1,1] so the torn edge is stable across paints.
      const jit = (i: number) => {
        const v = Math.sin(i * 127.1 + 0.7) * 43758.5453;
        return (v - Math.floor(v)) * 2 - 1;
      };

      // Trace the foil outline. "rough" walks the perimeter with a wavy,
      // slightly inset hand-torn edge; "dashed" is the full canvas rect.
      const traceFoil = () => {
        ctx.beginPath();
        if (edge === "rough") {
          const m = 5; // tear sits just inside the foil's outer edge
          const amp = 4; // wave amplitude
          const stepPx = 16; // distance between torn points
          const L = m, R = w - m, T = m, B = h - m;
          let i = 0;
          ctx.moveTo(L, T);
          for (let x = L; x <= R; x += stepPx) ctx.lineTo(x, T + jit(i++) * amp);
          for (let y = T; y <= B; y += stepPx) ctx.lineTo(R + jit(i++) * amp, y);
          for (let x = R; x >= L; x -= stepPx) ctx.lineTo(x, B + jit(i++) * amp);
          for (let y = B; y >= T; y -= stepPx) ctx.lineTo(L + jit(i++) * amp, y);
          ctx.closePath();
        } else {
          ctx.rect(0, 0, w, h);
        }
      };

      // base foil
      traceFoil();
      ctx.fillStyle = foil;
      ctx.fill();

      // clip subsequent paint (speckle/text) to the torn shape
      ctx.save();
      traceFoil();
      ctx.clip();

      // faint speckle so it reads as a textured scratch surface
      ctx.fillStyle = ink;
      ctx.globalAlpha = 0.12;
      for (let i = 0; i < 120; i++) {
        const x = ((i * 73) % w) + ((i * 13) % 7);
        const y = ((i * 137) % h) + ((i * 29) % 7);
        ctx.fillRect(x % w, y % h, 1.5, 1.5);
      }
      ctx.globalAlpha = 1;
      ctx.restore();

      // boundary
      ctx.strokeStyle = ink;
      if (edge === "rough") {
        // wobbly torn outline
        traceFoil();
        ctx.lineWidth = 2;
        ctx.globalAlpha = 0.7;
        ctx.stroke();
        ctx.globalAlpha = 1;
      } else {
        // dashed inset border (matches the app's stitched look)
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 6]);
        ctx.strokeRect(8, 8, w - 16, h - 16);
        ctx.setLineDash([]);
      }

      // hint text
      ctx.fillStyle = ink;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "700 15px system-ui, sans-serif";
      ctx.fillText(hint.toUpperCase(), w / 2, h / 2 - (subHint ? 8 : 0));
      if (subHint) {
        ctx.font = "500 11px system-ui, sans-serif";
        ctx.globalAlpha = 0.8;
        ctx.fillText(subHint, w / 2, h / 2 + 12);
        ctx.globalAlpha = 1;
      }
    },
    [hint, subHint, edge],
  );

  const sizeAndPaint = useCallback(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const dpr = window.devicePixelRatio || 1;
    const { width, height } = wrap.getBoundingClientRect();
    if (!width || !height) return;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    paintCover(ctx, width, height);
  }, [paintCover]);

  // Initial paint + re-paint on resize (only while still untouched).
  useEffect(() => {
    sizeAndPaint();
    const onResize = () => {
      if (!revealed && moves.current === 0) sizeAndPaint();
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [sizeAndPaint, revealed]);

  const scratchedRatio = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    // sample a coarse grid for speed
    const step = 8;
    const dpr = window.devicePixelRatio || 1;
    const img = ctx.getImageData(0, 0, Math.round(w * dpr), Math.round(h * dpr)).data;
    let clear = 0;
    let total = 0;
    const W = Math.round(w * dpr);
    for (let y = 0; y < Math.round(h * dpr); y += step) {
      for (let x = 0; x < W; x += step) {
        total++;
        if (img[(y * W + x) * 4 + 3] === 0) clear++;
      }
    }
    return total ? clear / total : 0;
  };

  const erase = useCallback((clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    ctx.arc(x, y, brushRadius, 0, Math.PI * 2);
    ctx.fill();

    moves.current++;
    if (moves.current % 6 === 0) {
      const ratio = scratchedRatio(ctx, rect.width, rect.height);
      if (ratio >= revealAt) {
        ctx.globalCompositeOperation = "source-over";
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        setRevealed(true);
        onReveal?.();
      }
    }
  }, [brushRadius, revealAt, onReveal]);

  return (
    <div ref={wrapRef} className={cn("relative inline-block", className)}>
      {children}
      <canvas
        ref={canvasRef}
        className={cn(
          "absolute inset-0 h-full w-full touch-none transition-opacity duration-300",
          revealed ? "pointer-events-none opacity-0" : "cursor-grab active:cursor-grabbing",
          className,
        )}
        onPointerDown={(e) => {
          if (revealed) return;
          drawing.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          erase(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (!drawing.current || revealed) return;
          erase(e.clientX, e.clientY);
        }}
        onPointerUp={() => {
          drawing.current = false;
        }}
        onPointerLeave={() => {
          drawing.current = false;
        }}
      />
    </div>
  );
}
