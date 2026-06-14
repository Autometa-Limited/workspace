"use client";

import { useRef, useState, useTransition } from "react";
import {
  ImagePlus,
  Trash2,
  RotateCcw,
  MoreHorizontal,
  Loader2,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { uploadWorkspaceFile } from "@/lib/actions/workspace";
import {
  updateMyHomeIllustration,
  type HomeIllustration,
} from "@/lib/actions/workspace-preferences";
import { cn } from "@/lib/utils";

/**
 * Home hero illustration. Three modes (per-user, saved in workspace prefs):
 *  - auto   → the default illustration for the context: the solo image when the
 *             user has no teamspace, the team image otherwise.
 *  - custom → a user-uploaded image.
 *  - hidden → nothing but a small "Add illustration" affordance.
 *
 * Theme-aware defaults: the built-in line-art is rendered as a CSS mask over a
 * `bg-foreground` fill, so the strokes take the active theme's foreground colour
 * (and the white scan background drops away) — light, dark, paper, etc. all
 * match.
 *
 * Custom uploads share the SAME frame: a user image is dropped into the brush
 * frame and stitched border (object-contain so it never distorts), so it reads
 * as part of the illustration set rather than a bare pasted photo.
 *
 * Responsive: the frame owns a constant aspect ratio and the art is
 * contained/centered, so the page widening/narrowing only scales the frame —
 * the image never stretches or crops.
 */

// Shared responsive width so every mode sizes identically.
const FIGURE_BOX = "w-44 shrink-0 sm:w-56 md:w-60 lg:w-64";

// Default illustrations (Notioly line-art) as vector masks, served from /public.
// Traced to SVG (scripts/trace-illustrations.mjs) → crisp at any size; used as a
// mask over bg-foreground so the strokes take the theme colour.
const SOLO_MASK = "/illustrations/solo.svg"; // #533 "Checking The Calendar"
const TEAM_MASK = "/illustrations/team.svg"; // #176 "Gestures"

// A rough, hand-painted edge — feTurbulence noise displaces whatever it's
// applied to, giving a brush-stroke / torn-paper silhouette (like the Canva
// "brush frame"). Referenced from CSS via `filter: url(#wsp-brush)`. Rendered
// once, hidden; pure SVG, no dependency.
const BRUSH_FILTER: React.CSSProperties = { filter: "url(#wsp-brush)" };

function BrushDefs() {
  return (
    <svg aria-hidden width="0" height="0" className="absolute h-0 w-0">
      <defs>
        <filter id="wsp-brush" x="-30%" y="-30%" width="160%" height="160%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.015 0.02"
            numOctaves="2"
            seed="8"
            result="noise"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="noise"
            scale="14"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </defs>
    </svg>
  );
}

/**
 * Brush-stroke picture frame: a painterly theme-tinted backdrop (rough,
 * displaced edges) with the line-art floating on top. Tokens only → it follows
 * the theme. The backdrop owns a constant aspect ratio and the art is centered,
 * so resizing only scales the frame — the art never distorts.
 */
function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative aspect-[4/3] w-full">
      <div
        className="absolute inset-0 rounded-xl bg-primary/15"
        style={BRUSH_FILTER}
      />
      {/* Dashed inner border — "stitched onto cloth": it runs the same brush
          displacement as the frame, so the stitch line wobbles along with the
          fabric edge and stays inside the tinted block. Wrapper div carries the
          inset + filter; the SVG fills it so the rect matches the box exactly
          (an SVG sized only by CSS insets can mis-size). non-scaling-stroke
          keeps dashes uniform; dash length / gap are tunable. */}
      <div
        className="pointer-events-none absolute inset-3 text-foreground/40"
        style={BRUSH_FILTER}
      >
        <svg
          aria-hidden
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="h-full w-full"
        >
          <rect
            x="1"
            y="1"
            width="98"
            height="98"
            rx="4"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeDasharray="5 9"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      </div>
      <div className="absolute inset-0 flex items-center justify-center p-5">
        {children}
      </div>
    </div>
  );
}

/** A user-uploaded image, dropped into the frame. object-contain so the photo
 *  keeps its aspect ratio and never crops/stretches as the frame scales. */
function CustomArt({ url }: { url: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url}
      alt=""
      className="h-full w-full rounded-lg object-contain"
      style={BRUSH_FILTER}
    />
  );
}

/** A built-in line-art default, tinted to the theme foreground via a mask. */
function DefaultArt({ src }: { src: string }) {
  return (
    <div
      aria-hidden
      className="h-full w-full bg-foreground"
      style={{
        WebkitMaskImage: `url(${src})`,
        maskImage: `url(${src})`,
        WebkitMaskSize: "contain",
        maskSize: "contain",
        WebkitMaskRepeat: "no-repeat",
        maskRepeat: "no-repeat",
        WebkitMaskPosition: "center",
        maskPosition: "center",
      }}
    />
  );
}

export function WorkspaceIllustration({
  hasTeam,
  initial,
}: {
  hasTeam: boolean;
  initial: HomeIllustration;
}) {
  const [state, setState] = useState<HomeIllustration>(initial);
  const [pending, startTransition] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);

  const save = (value: HomeIllustration) => {
    setState(value); // optimistic
    startTransition(async () => {
      await updateMyHomeIllustration(value);
    });
  };

  const onPickFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow re-picking the same file
    if (!file) return;
    startTransition(async () => {
      const fd = new FormData();
      fd.append("file", file);
      const res = await uploadWorkspaceFile(fd);
      if (res?.url) save({ mode: "custom", url: res.url });
    });
  };

  const openPicker = () => fileRef.current?.click();

  const hiddenInput = (
    <input
      ref={fileRef}
      type="file"
      accept="image/*"
      className="hidden"
      onChange={onPickFile}
    />
  );

  // Hidden: just a discreet affordance to bring an illustration back.
  if (state.mode === "hidden") {
    return (
      <div className="flex items-center">
        {hiddenInput}
        <button
          type="button"
          onClick={openPicker}
          disabled={pending}
          className="flex items-center gap-2 rounded-lg border border-dashed border-border px-3 py-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <ImagePlus className="h-4 w-4" /> Add illustration
        </button>
      </div>
    );
  }

  return (
    <div className={cn("group relative", FIGURE_BOX)}>
      <BrushDefs />
      {hiddenInput}

      {/* Control appears on hover (always visible on touch via focus-within). */}
      <div className="absolute right-2 top-2 z-10 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
        <DropdownMenu>
          <DropdownMenuTrigger
            className="rounded-md border border-border bg-background/80 p-1 text-muted-foreground backdrop-blur hover:bg-muted hover:text-foreground"
            title="Illustration options"
            disabled={pending}
          >
            <MoreHorizontal className="h-4 w-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuItem onClick={openPicker}>
              <ImagePlus className="mr-2 h-4 w-4" /> Upload image
            </DropdownMenuItem>
            {state.mode !== "auto" && (
              <DropdownMenuItem onClick={() => save({ mode: "auto" })}>
                <RotateCcw className="mr-2 h-4 w-4" /> Reset to default
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => save({ mode: "hidden" })}>
              <Trash2 className="mr-2 h-4 w-4" /> Remove
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <Frame>
        {state.mode === "custom" ? (
          <CustomArt url={state.url} />
        ) : (
          <DefaultArt src={hasTeam ? TEAM_MASK : SOLO_MASK} />
        )}
      </Frame>

      {/* Upload feedback: while the picked file is uploading + saving, dim the
          frame and show a spinner so the swap doesn't feel frozen. */}
      {pending && (
        <div className="absolute inset-0 z-20 flex items-center justify-center rounded-xl bg-background/50 backdrop-blur-[1px]">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      )}
    </div>
  );
}
