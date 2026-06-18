"use client";

import { useState, useMemo, useRef, type ReactNode } from "react";
import { uploadWorkspaceFile } from "@/lib/actions/workspace";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { ICON_SET } from "./icon-set";
import {
  parseStoredIcon,
  RenderStoredIcon,
  ICON_COLOR_MAP,
} from "./render-stored-icon";

// Re-export so any stragglers importing from "./icon-picker" still resolve
// (consumers should prefer ./render-stored-icon directly to skip this chunk).
export { parseStoredIcon, RenderStoredIcon } from "./render-stored-icon";



// Notion-style icon color palette. Stored in the icon value as
// `icon:Name:color`. 'default' leaves the icon on the current text
// color so it blends into whatever surface it lands on (page header,
// sidebar, etc.).
const ICON_COLORS: { value: string; label: string; className: string }[] = [
  { value: "default", label: "Default", className: "" },
  { value: "gray", label: "Gray", className: "text-gray-500" },
  { value: "brown", label: "Brown", className: "text-amber-700" },
  { value: "orange", label: "Orange", className: "text-orange-500" },
  { value: "yellow", label: "Yellow", className: "text-yellow-500" },
  { value: "green", label: "Green", className: "text-emerald-500" },
  { value: "blue", label: "Blue", className: "text-sky-500" },
  { value: "purple", label: "Purple", className: "text-purple-500" },
  { value: "pink", label: "Pink", className: "text-pink-500" },
  { value: "red", label: "Red", className: "text-red-500" },
];



const EMOJI_SET = [
  "📝",
  "📋",
  "📌",
  "📎",
  "🔖",
  "📁",
  "📂",
  "🗂️",
  "📊",
  "📈",
  "📉",
  "🗒️",
  "📒",
  "📕",
  "📗",
  "📘",
  "📙",
  "📓",
  "📔",
  "📖",
  "✅",
  "☑️",
  "🔲",
  "⭐",
  "🌟",
  "✨",
  "💡",
  "🔥",
  "🚀",
  "🎯",
  "🏆",
  "🥇",
  "🥈",
  "🥉",
  "🎖️",
  "🏅",
  "🎁",
  "🎊",
  "🎉",
  "🎈",
  "💼",
  "🏢",
  "🏛️",
  "🏠",
  "🏡",
  "🏫",
  "🏥",
  "🏦",
  "🏪",
  "🏭",
  "🗓️",
  "📅",
  "🕐",
  "⏰",
  "⏱️",
  "⏲️",
  "🔔",
  "📣",
  "📢",
  "📯",
  "👤",
  "👥",
  "👨‍💻",
  "👩‍💻",
  "🧑‍💼",
  "👔",
  "👗",
  "🎩",
  "🎓",
  "🤝",
  "👋",
  "👏",
  "🙌",
  "🙏",
  "💪",
  "🧠",
  "👀",
  "👁️",
  "👂",
  "🗣️",
  "💬",
  "💭",
  "📞",
  "📱",
  "💻",
  "🖥️",
  "🖨️",
  "⌨️",
  "🖱️",
  "💾",
  "💿",
  "📀",
  "🔌",
  "🔋",
  "📡",
  "🛰️",
  "🎥",
  "📷",
  "📸",
  "🎬",
  "🎨",
  "🖼️",
  "🎵",
  "🎶",
  "🎸",
  "🎹",
  "🎺",
  "🎷",
  "🥁",
  "🎻",
  "💰",
  "💵",
  "💴",
  "💶",
  "💷",
  "🪙",
  "💳",
  "🧾",
  "🏧",
  "💎",
  "🛒",
  "🛍️",
  "📦",
  "📬",
  "📭",
  "📮",
  "🚚",
  "🚛",
  "🚗",
  "🚕",
  "🚌",
  "🚎",
  "🚓",
  "🚑",
  "🚒",
  "🛻",
  "🚲",
  "🛵",
  "🏍️",
  "✈️",
  "☀️",
  "🌤️",
  "⛅",
  "🌥️",
  "☁️",
  "🌦️",
  "🌧️",
  "⛈️",
  "🌩️",
  "🌨️",
  "❄️",
  "🌬️",
  "🌪️",
  "🌈",
  "☔",
  "⚡",
  "🌊",
  "🔥",
  "💧",
  "❤️",
  "🧡",
  "💛",
  "💚",
  "💙",
  "💜",
  "🖤",
  "🤍",
  "🤎",
  "💔",
  "❣️",
  "💕",
  "💞",
  "💓",
  "💗",
  "💖",
  "💘",
  "💝",
  "💟",
  "😀",
  "😃",
  "😄",
  "😁",
  "😆",
  "😅",
  "🤣",
  "😂",
  "🙂",
  "🙃",
  "😉",
  "😊",
  "😇",
  "🥰",
  "😍",
  "🤩",
  "😘",
  "😗",
  "☺️",
  "😚",
  "😙",
  "🥲",
];

export interface IconPickerProps {
  value: string | null | undefined;
  onChange: (v: string | null) => void;
  trigger?: ReactNode;
  placeholder?: string;
}

export function IconPicker({
  value,
  onChange,
  trigger,
  placeholder,
}: IconPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<"emoji" | "icons" | "upload">(
    value?.startsWith("icon:")
      ? "icons"
      : value?.startsWith("image:")
        ? "upload"
        : "emoji",
  );
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleUpload = async (file: File) => {
    if (!file.type.startsWith("image/")) {
      setUploadError("Only image files are supported.");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setUploadError("Max 2 MB.");
      return;
    }
    setUploadError(null);
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await uploadWorkspaceFile(fd);
      if (!res?.url) {
        setUploadError("Upload failed. Try again.");
        return;
      }
      const cleanUrl = res.url.split("#")[0];
      onChange(`image:${cleanUrl}`);
      setOpen(false);
    } finally {
      setUploading(false);
    }
  };

  // Selected icon color for the Icons tab. Seeded from the current
  // value's color segment so re-opening the picker on a red hexagon
  // shows 'red' pre-selected.
  const initialColor = (() => {
    const parsed = parseStoredIcon(value);
    return parsed?.kind === "icon" ? parsed.color : "default";
  })();
  const [iconColor, setIconColor] = useState<string>(initialColor);

  // Filled (solid) vs outline (boundary-only) — Phosphor's weight prop.
  // Seeded from the current value so re-opening on an outline icon keeps it.
  const initialWeight = (() => {
    const parsed = parseStoredIcon(value);
    return parsed?.kind === "icon" ? parsed.weight : "fill";
  })();
  const [iconWeight, setIconWeight] = useState<"fill" | "regular">(
    initialWeight,
  );

  // Compose the stored value from name + color + weight. Keeps the legacy
  // short form (icon:Name / icon:Name:color) for filled icons so existing
  // rows never churn; only outline icons carry the trailing :regular, which
  // forces the color segment to be present (positional format).
  const buildIconValue = (name: string, color: string, weight: string) => {
    if (weight === "regular") return `icon:${name}:${color}:regular`;
    return color === "default" ? `icon:${name}` : `icon:${name}:${color}`;
  };

  const filteredIcons = useMemo(() => {
    if (!query.trim()) return ICON_SET;
    const q = query.toLowerCase();
    return ICON_SET.filter((i) => i.name.toLowerCase().includes(q));
  }, [query]);

  const filteredEmojis = useMemo(() => {
    if (!query.trim()) return EMOJI_SET;
    // simple name search not available — just show all
    return EMOJI_SET;
  }, [query]);

  // Emojis don't carry a color segment, icons do. The picker's click
  // handlers compose the final stored value based on which tab fired.
  const handlePickEmoji = (v: string) => {
    onChange(v);
    setOpen(false);
  };

  const handlePickIcon = (name: string) => {
    onChange(buildIconValue(name, iconColor, iconWeight));
    setOpen(false);
  };

  // Re-coloring an already-selected icon: doesn't close the popover so
  // the user can click the new color and immediately see the grid +
  // currently-selected icon update.
  const handleColorChange = (color: string) => {
    setIconColor(color);
    // If the user already has an icon selected, immediately re-emit
    // the stored value with the new color so the big page icon updates
    // without needing another click.
    const parsed = parseStoredIcon(value);
    if (parsed?.kind === "icon") {
      onChange(buildIconValue(parsed.name, color, iconWeight));
    }
  };

  // Toggle filled ↔ outline, live-updating any already-selected icon.
  const handleWeightChange = (weight: "fill" | "regular") => {
    setIconWeight(weight);
    const parsed = parseStoredIcon(value);
    if (parsed?.kind === "icon") {
      onChange(buildIconValue(parsed.name, iconColor, weight));
    }
  };

  const defaultTrigger = (
    <button
      type="button"
      className="inline-flex items-center justify-center h-9 min-w-[3.5rem] px-3 rounded-md border border-input bg-background hover:bg-muted/60 text-sm transition-colors"
    >
      {value ? (
        <RenderStoredIcon value={value} size={18} />
      ) : (
        <span className="text-muted-foreground/60">
          {placeholder || "e.g. 📝"}
        </span>
      )}
    </button>
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{trigger || defaultTrigger}</PopoverTrigger>
      <PopoverContent
        className="w-[calc(100vw-1.5rem)] max-w-[360px] p-0 overflow-hidden"
        align="start"
        sideOffset={6}
      >
        <Tabs value={tab} onValueChange={(v) => setTab(v as "emoji" | "icons" | "upload")}>
          <div className="flex items-center justify-between border-b border-border/60 px-3 pt-2">
            <TabsList className="bg-transparent h-8 p-0 gap-3">
              <TabsTrigger
                value="emoji"
                className="h-8 px-0 text-sm data-[state=active]:bg-transparent data-[state=active]:shadow-none rounded-none border-b-2 border-transparent data-[state=active]:border-foreground"
              >
                Emoji
              </TabsTrigger>
              <TabsTrigger
                value="icons"
                className="h-8 px-0 text-sm data-[state=active]:bg-transparent data-[state=active]:shadow-none rounded-none border-b-2 border-transparent data-[state=active]:border-foreground"
              >
                Icons
              </TabsTrigger>
              <TabsTrigger
                value="upload"
                className="h-8 px-0 text-sm data-[state=active]:bg-transparent data-[state=active]:shadow-none rounded-none border-b-2 border-transparent data-[state=active]:border-foreground"
              >
                Upload
              </TabsTrigger>
            </TabsList>
            <button
              type="button"
              onClick={() => {
                onChange(null);
                setOpen(false);
              }}
              className="text-xs text-muted-foreground hover:text-foreground transition-colors"
            >
              Remove
            </button>
          </div>

          <div className="p-2">
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter…"
              className="h-8 text-sm"
            />
          </div>

          <TabsContent value="emoji" className="p-2 pt-0 mt-0">
            <div className="grid grid-cols-10 gap-1 max-h-[260px] overflow-y-auto">
              {filteredEmojis.map((e, i) => (
                <button
                  key={`${e}-${i}`}
                  type="button"
                  onClick={() => handlePickEmoji(e)}
                  className={cn(
                    "h-7 w-7 flex items-center justify-center rounded hover:bg-muted transition-colors text-base",
                    value === e && "bg-muted ring-1 ring-ring",
                  )}
                >
                  {e}
                </button>
              ))}
            </div>
          </TabsContent>

          <TabsContent value="icons" className="p-2 pt-0 mt-0">
            {/* Style row — filled (solid) vs outline (boundary-only). Mirrors
                Notion's fill toggle; applies to the whole grid and re-styles
                the current icon immediately. */}
            <div className="flex items-center gap-1 px-1 pb-2">
              {([
                { value: "fill", label: "Filled" },
                { value: "regular", label: "Outline" },
              ] as const).map((w) => (
                <button
                  key={w.value}
                  type="button"
                  onClick={() => handleWeightChange(w.value)}
                  className={cn(
                    "rounded-md border px-2 py-0.5 text-xs transition-colors",
                    iconWeight === w.value
                      ? "border-foreground/30 bg-muted text-foreground"
                      : "border-transparent text-muted-foreground hover:bg-muted/60",
                  )}
                >
                  {w.label}
                </button>
              ))}
            </div>

            {/* Color row — picks the tint applied to every icon in the
                grid below and re-colors the currently-selected icon
                immediately (no extra click to confirm). */}
            <div className="flex items-center gap-1 px-1 pb-2">
              {ICON_COLORS.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  title={c.label}
                  onClick={() => handleColorChange(c.value)}
                  className={cn(
                    "h-5 w-5 rounded-full border border-border/60 flex items-center justify-center transition-transform hover:scale-110",
                    iconColor === c.value &&
                      "ring-2 ring-ring ring-offset-1 ring-offset-background",
                  )}
                >
                  <span
                    className={cn(
                      "h-3 w-3 rounded-full",
                      c.value === "default"
                        ? "bg-foreground/70"
                        : c.className.replace("text-", "bg-"),
                    )}
                  />
                </button>
              ))}
            </div>

            {/* Notion-style dense grid — solid-weight icons all tinted
                with the chosen color so the grid previews what gets
                stored on click. */}
            <div className="grid grid-cols-12 gap-0.5 max-h-[260px] overflow-y-auto">
              {filteredIcons.map(({ name, Icon }) => {
                const storedName = buildIconValue(name, iconColor, iconWeight);
                const colorClass = ICON_COLOR_MAP[iconColor] ?? "";
                return (
                  <button
                    key={name}
                    type="button"
                    title={name}
                    onClick={() => handlePickIcon(name)}
                    className={cn(
                      "h-7 w-7 flex items-center justify-center rounded hover:bg-muted transition-colors",
                      colorClass || "text-foreground",
                      value === storedName && "bg-muted ring-1 ring-ring",
                    )}
                  >
                    <Icon width={16} height={16} weight={iconWeight} />
                  </button>
                );
              })}
              {filteredIcons.length === 0 && (
                <p className="col-span-12 text-center text-xs text-muted-foreground py-6">
                  No icons match &quot;{query}&quot;
                </p>
              )}
            </div>
          </TabsContent>

          <TabsContent value="upload" className="p-4 pt-2 mt-0">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleUpload(f);
                e.currentTarget.value = "";
              }}
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="w-full border border-dashed border-border rounded-md px-4 py-6 text-sm text-muted-foreground hover:text-foreground hover:border-foreground/40 transition-colors disabled:opacity-60"
            >
              {uploading ? "Uploading…" : "Click to upload an image"}
            </button>
            <p className="mt-2 text-[11px] text-muted-foreground/70">
              PNG, JPG, SVG up to 2 MB. Square images look best.
            </p>
            {uploadError && (
              <p className="mt-2 text-xs text-destructive">{uploadError}</p>
            )}
            {value?.startsWith("image:") && (
              <div className="mt-3 flex items-center gap-3">
                <RenderStoredIcon value={value} size={32} />
                <button
                  type="button"
                  onClick={() => {
                    onChange(null);
                    setOpen(false);
                  }}
                  className="text-xs text-muted-foreground hover:text-foreground"
                >
                  Remove current image
                </button>
              </div>
            )}
          </TabsContent>
        </Tabs>
      </PopoverContent>
    </Popover>
  );
}
