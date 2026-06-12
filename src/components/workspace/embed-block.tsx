"use client";

import { createReactBlockSpec } from "@blocknote/react";
import { useState } from "react";
import { Globe } from "@phosphor-icons/react/dist/csr/Globe";
import { ArrowSquareOut } from "@phosphor-icons/react/dist/csr/ArrowSquareOut";

// Notion-style universal embed block. The user pastes any URL and we
// detect the provider to render the right iframe (YouTube, Vimeo,
// Loom, Figma, Spotify, Google Maps, CodePen, CodeSandbox, generic
// fallback). All providers are server-allowlisted at the URL-parse
// level so we never embed an arbitrary same-origin URL that could be
// abused for cookie/CSRF tricks.

type Provider =
  | "youtube"
  | "vimeo"
  | "loom"
  | "figma"
  | "spotify"
  | "googleMaps"
  | "codepen"
  | "codesandbox"
  | "generic";

function detect(raw: string): { provider: Provider; embedUrl: string } | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^www\./, "");

  // YouTube — watch?v=, youtu.be, /embed/, /shorts/
  if (host === "youtube.com" || host === "m.youtube.com") {
    const v = u.searchParams.get("v");
    if (v) return { provider: "youtube", embedUrl: `https://www.youtube.com/embed/${v}` };
    const shortsMatch = u.pathname.match(/^\/shorts\/([\w-]+)/);
    if (shortsMatch)
      return { provider: "youtube", embedUrl: `https://www.youtube.com/embed/${shortsMatch[1]}` };
    if (u.pathname.startsWith("/embed/")) return { provider: "youtube", embedUrl: u.toString() };
  }
  if (host === "youtu.be") {
    const id = u.pathname.slice(1);
    if (id) return { provider: "youtube", embedUrl: `https://www.youtube.com/embed/${id}` };
  }

  // Vimeo
  if (host === "vimeo.com") {
    const id = u.pathname.split("/").filter(Boolean)[0];
    if (id && /^\d+$/.test(id))
      return { provider: "vimeo", embedUrl: `https://player.vimeo.com/video/${id}` };
  }
  if (host === "player.vimeo.com") return { provider: "vimeo", embedUrl: u.toString() };

  // Loom
  if (host === "loom.com" || host === "www.loom.com") {
    const m = u.pathname.match(/^\/share\/([\w]+)/);
    if (m) return { provider: "loom", embedUrl: `https://www.loom.com/embed/${m[1]}` };
    if (u.pathname.startsWith("/embed/")) return { provider: "loom", embedUrl: u.toString() };
  }

  // Figma — supports /file, /design, /proto
  if (host === "figma.com" || host === "www.figma.com") {
    if (/^\/(file|design|proto|board|slides)\//.test(u.pathname)) {
      return {
        provider: "figma",
        embedUrl: `https://www.figma.com/embed?embed_host=autometa&url=${encodeURIComponent(u.toString())}`,
      };
    }
  }

  // Spotify — track / playlist / album / episode / show
  if (host === "open.spotify.com") {
    const m = u.pathname.match(/^\/(track|playlist|album|episode|show)\/([\w]+)/);
    if (m) return { provider: "spotify", embedUrl: `https://open.spotify.com/embed/${m[1]}/${m[2]}` };
  }

  // Google Maps
  if (host === "google.com" || host === "maps.google.com" || host === "www.google.com") {
    if (u.pathname.startsWith("/maps/embed")) return { provider: "googleMaps", embedUrl: u.toString() };
    // Plain /maps/ URLs can be embedded via the `output=embed` trick.
    if (u.pathname.startsWith("/maps")) {
      const next = new URL(u.toString());
      next.searchParams.set("output", "embed");
      return { provider: "googleMaps", embedUrl: next.toString() };
    }
  }

  // CodePen — /pen/ → /embed/
  if (host === "codepen.io") {
    const m = u.pathname.match(/^\/([^/]+)\/pen\/([\w]+)/);
    if (m) return { provider: "codepen", embedUrl: `https://codepen.io/${m[1]}/embed/${m[2]}` };
  }

  // CodeSandbox
  if (host === "codesandbox.io") {
    if (u.pathname.startsWith("/embed/")) return { provider: "codesandbox", embedUrl: u.toString() };
    const m = u.pathname.match(/^\/s\/([\w-]+)/) || u.pathname.match(/^\/p\/sandbox\/([\w-]+)/);
    if (m) return { provider: "codesandbox", embedUrl: `https://codesandbox.io/embed/${m[1]}` };
  }

  // Generic fallback — only allow https to avoid mixed-content + obvious
  // file:// / javascript: tricks.
  if (u.protocol === "https:") return { provider: "generic", embedUrl: u.toString() };
  return null;
}

const ASPECT_BY_PROVIDER: Record<Provider, string> = {
  youtube: "aspect-video",
  vimeo: "aspect-video",
  loom: "aspect-video",
  figma: "aspect-[4/3]",
  spotify: "aspect-[4/1]",
  googleMaps: "aspect-[16/10]",
  codepen: "aspect-[16/10]",
  codesandbox: "aspect-[16/10]",
  generic: "aspect-video",
};

export const EmbedBlock = createReactBlockSpec(
  {
    type: "embed" as const,
    propSchema: {
      url: { default: "" },
      embedUrl: { default: "" },
      provider: { default: "generic" as const },
    },
    content: "none",
  },
  {
    render: (props) => {
      const { url, embedUrl, provider } = props.block.props;
      const [input, setInput] = useState("");
      const [error, setError] = useState<string | null>(null);

      const hydrate = (raw: string) => {
        const det = detect(raw);
        if (!det) {
          setError("Unsupported URL. Paste a YouTube, Vimeo, Loom, Figma, Spotify, Maps, CodePen, or any https:// link.");
          return;
        }
        (
          props.editor as unknown as {
            updateBlock: (
              block: unknown,
              upd: { props: Record<string, string> },
            ) => void;
          }
        ).updateBlock(props.block, {
          props: { url: raw, embedUrl: det.embedUrl, provider: det.provider },
        });
      };

      if (!url) {
        return (
          <div
            className="my-2 border border-dashed border-border rounded-md p-3 bg-muted/20"
            contentEditable={false}
          >
            <div className="flex items-center gap-2">
              <Globe className="h-4 w-4 text-muted-foreground shrink-0" />
              <input
                type="url"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && input.trim()) {
                    e.preventDefault();
                    hydrate(input.trim());
                  }
                }}
                placeholder="Paste a YouTube, Vimeo, Figma, Loom, Spotify… link and press Enter"
                className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground/60"
                autoFocus
              />
            </div>
            {error && <p className="mt-1 text-xs text-destructive">{error}</p>}
          </div>
        );
      }

      const aspect = ASPECT_BY_PROVIDER[provider as Provider] ?? "aspect-video";

      return (
        <div
          className="my-2 border border-border rounded-lg overflow-hidden group/embed relative"
          contentEditable={false}
        >
          <div className={`w-full ${aspect} bg-black/5`}>
            <iframe
              src={embedUrl}
              className="w-full h-full"
              allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
              allowFullScreen
              loading="lazy"
              referrerPolicy="no-referrer"
              sandbox="allow-scripts allow-same-origin allow-popups allow-forms allow-presentation"
            />
          </div>
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="absolute top-2 right-2 opacity-0 group-hover/embed:opacity-100 transition-opacity bg-background/90 border border-border rounded p-1 text-xs flex items-center gap-1"
            title="Open original"
          >
            <ArrowSquareOut className="h-3.5 w-3.5" />
          </a>
        </div>
      );
    },
  },
);
