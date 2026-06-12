"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { updateMyWorkspacePreferences } from "@/lib/actions/workspace-preferences";
import {
  WORKSPACE_THEMES,
  type WorkspaceTheme,
} from "@/lib/workspace/themes";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Check } from "@phosphor-icons/react/dist/csr/Check";
import { Palette } from "@phosphor-icons/react/dist/csr/Palette";
import { Sun } from "@phosphor-icons/react/dist/csr/Sun";
import { Moon } from "@phosphor-icons/react/dist/csr/Moon";

/**
 * Theme picker surfaced from the workspace dashboard top bar — kept
 * inside the workspace so the per-user theme setting lives where the
 * theme actually applies (not buried in /settings).
 *
 * Click the trigger to open a Notion-style popover with light + dark
 * theme cards. Each card is a live preview built from the theme's
 * palette + font hints; picking one upserts the user's row in
 * `user_workspace_preferences` and refreshes the workspace layout
 * so the new theme paints on the next navigation.
 */
const FONT_LABEL: Record<string, string> = {
  inter: "Inter",
  serif: "Lora",
  mono: "JetBrains Mono",
  caveat: "Caveat",
  indie: "Indie Flower",
  shadows: "Shadows Into Light",
  pixel: "Press Start 2P",
};

export function WorkspaceThemePicker({
  initialThemeId,
}: {
  initialThemeId: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState(initialThemeId);
  const [, startTransition] = useTransition();

  const apply = (id: string) => {
    if (id === selected) {
      setOpen(false);
      return;
    }
    const prev = selected;
    setSelected(id);
    startTransition(async () => {
      const res = await updateMyWorkspacePreferences({ theme_id: id });
      if (!res.ok) {
        toast.error(res.error || "Could not save theme");
        setSelected(prev);
        return;
      }
      toast.success("Theme updated");
      router.refresh();
    });
    setOpen(false);
  };

  const auto = WORKSPACE_THEMES.filter((t) => t.mode === "auto");
  const light = WORKSPACE_THEMES.filter((t) => t.mode === "light");
  const dark = WORKSPACE_THEMES.filter((t) => t.mode === "dark");

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          title="Pick a workspace theme — applies only to you"
        >
          <Palette className="h-4 w-4 mr-1.5" />
          Theme
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={6}
        className="w-[640px] max-w-[calc(100vw-2rem)] max-h-[calc(100vh-6rem)] overflow-y-auto p-4"
      >
        <div className="space-y-1 mb-3">
          <div className="text-sm font-medium">Workspace theme</div>
          <div className="text-xs text-muted-foreground">
            Per-user — applies only to your workspace view. OKR pages
            keep the default look.
          </div>
        </div>
        {/* Default theme sits at top — it isn't a palette override,
            it just means "follow whatever light/dark the rest of the
            app uses". Keeps the existing Autometa feel for anyone
            who hasn't customised. */}
        <Section
          label="Default"
          themes={auto}
          selected={selected}
          onPick={apply}
        />
        <div className="my-3 h-px bg-border" />
        <Section
          icon={<Sun className="h-3.5 w-3.5" />}
          label="Light"
          themes={light}
          selected={selected}
          onPick={apply}
        />
        <div className="my-3 h-px bg-border" />
        <Section
          icon={<Moon className="h-3.5 w-3.5" />}
          label="Dark"
          themes={dark}
          selected={selected}
          onPick={apply}
        />
      </PopoverContent>
    </Popover>
  );
}

function Section({
  icon,
  label,
  themes,
  selected,
  onPick,
}: {
  icon?: React.ReactNode;
  label: string;
  themes: WorkspaceTheme[];
  selected: string;
  onPick: (id: string) => void;
}) {
  if (themes.length === 0) return null;
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wide text-muted-foreground/70">
        {icon}
        <span>{label}</span>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {themes.map((t) => (
          <ThemeCard
            key={t.id}
            theme={t}
            active={selected === t.id}
            onClick={() => onPick(t.id)}
          />
        ))}
      </div>
    </div>
  );
}

function ThemeCard({
  theme,
  active,
  onClick,
}: {
  theme: WorkspaceTheme;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`group relative flex flex-col gap-1.5 rounded-md border p-2 text-left transition-colors ${
        active
          ? "border-primary ring-2 ring-primary/30"
          : "border-border hover:border-foreground/30"
      }`}
    >
      {/* Mini live preview built from the theme's palette + fonts.
          Class name chains through globals.css so the .wsp-theme-<id>
          rules drive --font-body / --font-heading; inline bg/fg are a
          fallback for the brief moment before CSS resolves. */}
      <div
        className={`wsp-theme-${theme.id} rounded border overflow-hidden h-20 flex flex-col`}
        style={{ background: theme.previewBg, color: theme.previewFg }}
      >
        <div className="px-2 pb-1 pt-2 flex-1 flex flex-col justify-end">
          <div
            style={{ fontFamily: "var(--font-heading)" }}
            className="text-sm leading-tight"
          >
            Notes
          </div>
          <div
            style={{ fontFamily: "var(--font-body)" }}
            className="text-[10px] leading-snug opacity-75 line-clamp-1"
          >
            A short body line.
          </div>
        </div>
      </div>
      <div className="flex items-start justify-between gap-1">
        <div className="min-w-0">
          <div className="text-[11px] font-medium truncate">{theme.name}</div>
          <div className="text-[9px] text-muted-foreground truncate">
            {FONT_LABEL[theme.bodyFont]} · {FONT_LABEL[theme.headingFont]}
          </div>
        </div>
        {active && (
          <span className="shrink-0 inline-flex items-center justify-center h-3.5 w-3.5 rounded-full bg-primary text-primary-foreground">
            <Check className="h-2.5 w-2.5" weight="bold" />
          </span>
        )}
      </div>
    </button>
  );
}
