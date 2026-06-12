"use client";

/**
 * RenderStoredIcon — renders a workspace page's stored icon value, which
 * can be:
 *   - an emoji char ("📝")
 *   - an icon ref ("icon:Hexagon" or "icon:Hexagon:orange")
 *   - empty / null
 *
 * Lazy-loads the 222-icon Phosphor registry from ./icon-set ONLY when an
 * "icon:Name" value is encountered. Emoji values render synchronously
 * with no extra chunk fetch. This keeps the ~700 KB icon set out of the
 * initial bundle of every consumer (workspace header, breadcrumbs,
 * board cards, backlinks, etc.) while still letting users render
 * Phosphor-based page icons after a small async load.
 */

import { useEffect, useState, type ComponentType } from "react";
import { cn } from "@/lib/utils";

// Notion-style icon color palette, mirrors the picker's options.
export const ICON_COLOR_MAP: Record<string, string> = {
  default: "",
  gray: "text-gray-500",
  brown: "text-amber-700",
  orange: "text-orange-500",
  yellow: "text-yellow-500",
  green: "text-emerald-500",
  blue: "text-sky-500",
  purple: "text-purple-500",
  pink: "text-pink-500",
  red: "text-red-500",
};

export function parseStoredIcon(
  value: string | null | undefined,
):
  | { kind: "icon"; name: string; color: string }
  | { kind: "emoji"; emoji: string }
  | { kind: "image"; url: string }
  | null {
  if (!value) return null;
  if (value.startsWith("icon:")) {
    const rest = value.slice(5);
    const [name, color] = rest.split(":");
    return { kind: "icon", name, color: color || "default" };
  }
  if (value.startsWith("image:")) {
    return { kind: "image", url: value.slice(6) };
  }
  return { kind: "emoji", emoji: value };
}

// Module-level cache: the icon map is shared across every RenderStoredIcon
// instance. First "icon:" value triggers the dynamic import; subsequent
// renders are synchronous.
type IconMap = Map<
  string,
  ComponentType<{
    width?: number;
    height?: number;
    className?: string;
    weight?: string;
  }>
>;
let iconMapCache: IconMap | null = null;
let iconMapPromise: Promise<IconMap> | null = null;

function loadIconMap(): Promise<IconMap> {
  if (iconMapCache) return Promise.resolve(iconMapCache);
  if (!iconMapPromise) {
    iconMapPromise = import("./icon-set").then((m) => {
      iconMapCache = m.ICON_BY_NAME as IconMap;
      return iconMapCache;
    });
  }
  return iconMapPromise;
}

export function RenderStoredIcon({
  value,
  className,
  size = 16,
}: {
  value: string | null | undefined;
  className?: string;
  size?: number;
}) {
  const parsed = parseStoredIcon(value);

  // Always start with null so SSR and the client's first paint agree. The
  // module-level `iconMapCache` is populated on the server after the first
  // page render but empty on a fresh client hydrate; reading it here caused
  // the server to emit <svg> while the client expected the placeholder
  // <span>, tripping React's hydration mismatch detector.
  const [Icon, setIcon] = useState<ComponentType<{
    width?: number;
    height?: number;
    className?: string;
    weight?: string;
  }> | null>(null);

  useEffect(() => {
    if (!parsed || parsed.kind !== "icon") return;
    if (iconMapCache) {
      setIcon(() => iconMapCache!.get(parsed.name) ?? null);
      return;
    }
    let mounted = true;
    loadIconMap().then((map) => {
      if (mounted) setIcon(() => map.get(parsed.name) ?? null);
    });
    return () => {
      mounted = false;
    };
  }, [parsed?.kind, parsed && "name" in parsed ? parsed.name : null]);

  if (!parsed) return null;

  if (parsed.kind === "emoji") {
    return <span className={className}>{parsed.emoji}</span>;
  }

  if (parsed.kind === "image") {
    return (
      <img
        src={parsed.url}
        alt=""
        width={size}
        height={size}
        style={{ width: size, height: size }}
        className={cn("inline-block rounded-sm object-cover", className)}
      />
    );
  }

  const colorClass = ICON_COLOR_MAP[parsed.color] ?? "";

  if (!Icon) {
    // Reserve the icon's footprint to avoid layout shift during the
    // single chunk fetch that loads the icon registry.
    return (
      <span
        className={className}
        style={{ width: size, height: size, display: "inline-block" }}
        aria-hidden="true"
      />
    );
  }

  return (
    <Icon
      width={size}
      height={size}
      className={cn(colorClass, className)}
      weight="fill"
    />
  );
}
