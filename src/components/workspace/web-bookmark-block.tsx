"use client";

import { createReactBlockSpec } from "@blocknote/react";
import { Globe } from "@phosphor-icons/react/dist/csr/Globe";
import { ArrowSquareOut } from "@phosphor-icons/react/dist/csr/ArrowSquareOut";
import { useState } from "react";
import { fetchUrlMetadata } from "@/lib/actions/og-metadata";

// Notion-style web bookmark — preview card with site icon, title,
// description, and (when available) hero image. Metadata is fetched
// server-side once when the block is inserted, then persisted in props
// so re-renders are instant and offline-tolerant.

export const WebBookmarkBlock = createReactBlockSpec(
  {
    type: "webBookmark" as const,
    propSchema: {
      url: { default: "" },
      title: { default: "" },
      description: { default: "" },
      image: { default: "" },
      siteName: { default: "" },
    },
    content: "none",
  },
  {
    render: (props) => {
      const { url, title, description, image, siteName } = props.block.props;
      const [inputUrl, setInputUrl] = useState("");
      const [loading, setLoading] = useState(false);
      const [error, setError] = useState<string | null>(null);

      // Empty state: show URL input so the user can paste and hydrate
      // the block.
      if (!url) {
        const hydrate = async (rawUrl: string) => {
          setLoading(true);
          setError(null);
          const meta = await fetchUrlMetadata(rawUrl);
          if (!meta) {
            setError("Couldn't fetch preview. Check the URL and try again.");
            setLoading(false);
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
            props: {
              url: meta.url,
              title: meta.title,
              description: meta.description,
              image: meta.image,
              siteName: meta.siteName,
            },
          });
          setLoading(false);
        };

        return (
          <div
            className="my-2 border border-dashed border-border rounded-md p-3 bg-muted/20"
            contentEditable={false}
          >
            <div className="flex items-center gap-2">
              <Globe className="h-4 w-4 text-muted-foreground shrink-0" />
              <input
                type="url"
                value={inputUrl}
                onChange={(e) => setInputUrl(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && inputUrl.trim()) {
                    e.preventDefault();
                    hydrate(inputUrl.trim());
                  }
                }}
                placeholder="Paste a link and press Enter…"
                className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground/60"
                disabled={loading}
                autoFocus
              />
              {loading && (
                <span className="text-xs text-muted-foreground">Loading…</span>
              )}
            </div>
            {error && <p className="mt-1 text-xs text-destructive">{error}</p>}
          </div>
        );
      }

      const host = (() => {
        try {
          return new URL(url).hostname;
        } catch {
          return siteName || "";
        }
      })();

      return (
        <div
          className="my-2 border border-border rounded-lg overflow-hidden hover:bg-muted/30 transition-colors"
          contentEditable={false}
        >
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex gap-0 min-h-[80px]"
          >
            <div className="flex-1 min-w-0 p-3 flex flex-col gap-1 justify-between">
              <div className="flex flex-col gap-0.5 min-w-0">
                <div className="text-sm font-medium truncate">
                  {title || url}
                </div>
                {description && (
                  <div className="text-xs text-muted-foreground line-clamp-2">
                    {description}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground/80 mt-1">
                <Globe className="h-3 w-3 shrink-0" />
                <span className="truncate">{host}</span>
                <ArrowSquareOut className="h-3 w-3 ml-auto shrink-0 opacity-60" />
              </div>
            </div>
            {image && (
              <div
                className="w-[140px] shrink-0 bg-muted bg-center bg-cover"
                style={{ backgroundImage: `url(${image})` }}
                aria-hidden
              />
            )}
          </a>
        </div>
      );
    },
  },
);
