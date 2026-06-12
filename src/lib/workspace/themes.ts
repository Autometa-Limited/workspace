/**
 * Workspace theme catalog.
 *
 * Per-user "vibe" presets that bundle palette + body font + heading
 * font into a single choice. The non-tech goal (use the workspace as
 * a notebook / diary) drives the design — users pick a *feel*, not
 * three independent dropdowns.
 *
 * Scope: applied ONLY to the /workspace route subtree via
 * `WorkspaceThemeProvider`. The OKR system (tasks / sprints / retros
 * / dashboard) stays on the global Autometa theme so the operational
 * surfaces are visually consistent across users.
 *
 * How a theme is applied at runtime:
 *   1. `WorkspaceThemeProvider` reads the active `theme_id` and
 *      drops a className `wsp-theme-<id>` on the workspace wrapper.
 *   2. `globals.css` defines `.wsp-theme-<id>` blocks that override
 *      `--background` / `--foreground` / `--primary` / etc. CSS
 *      variables for the scoped subtree.
 *   3. The same blocks also set `--font-body` and `--font-heading`
 *      which point at `next/font` CSS variables (`--font-sans`,
 *      `--font-wsp-caveat`, etc.) registered in `src/app/layout.tsx`.
 *
 * Adding a theme: append to `WORKSPACE_THEMES` here. CSS rules in
 * globals.css need a matching `.wsp-theme-<id>` block — keep the two
 * in sync.
 */

export type WorkspaceThemeMode = "light" | "dark" | "auto";

export type WorkspaceFontKey =
  | "inter"
  | "serif" // Lora
  | "mono" // JetBrains Mono
  | "caveat"
  | "indie"
  | "shadows"
  | "pixel";

export interface WorkspaceTheme {
  id: string;
  name: string;
  mode: WorkspaceThemeMode;
  /** Short, one-line vibe — shown under the theme name in settings. */
  tagline: string;
  /** Body font key. Drives `--font-body` in the scoped CSS. */
  bodyFont: WorkspaceFontKey;
  /** Heading font key. Drives `--font-heading` in the scoped CSS. */
  headingFont: WorkspaceFontKey;
  /** Hex of the dominant background — for preview tile fills.
   * Source of truth for the actual page background is the CSS rule
   * in globals.css; this is just a hint for the picker. */
  previewBg: string;
  previewFg: string;
  previewAccent: string;
}

export const WORKSPACE_THEMES: WorkspaceTheme[] = [
  // ── Default (auto) ───────────────────────────────────────────────
  // Inherits whatever global light/dark is active (next-themes manages
  // the `dark` class on <html>). Same Autometa palette as the OKR side.
  {
    id: "default",
    name: "Default",
    mode: "auto",
    tagline: "Matches your system light/dark — Autometa default.",
    bodyFont: "inter",
    headingFont: "inter",
    previewBg: "#ffffff",
    previewFg: "#37352F",
    previewAccent: "#F58522",
  },
  // ── Default Dark ──────────────────────────────────────────────────
  // Same Autometa palette as Default, locked to dark regardless of the
  // global toggle — for users who want the workspace dark even when the
  // rest of the app is light.
  {
    id: "default-dark",
    name: "Default Dark",
    mode: "dark",
    tagline: "Autometa palette, locked to dark.",
    bodyFont: "inter",
    headingFont: "inter",
    previewBg: "#1F1C1B",
    previewFg: "#EFECE8",
    previewAccent: "#F58522",
  },
  // ── Default Light ─────────────────────────────────────────────────
  // Same Autometa palette as Default, locked to light — for users who
  // want the workspace light even when the rest of the app is dark.
  {
    id: "default-light",
    name: "Default Light",
    mode: "light",
    tagline: "Autometa palette, locked to light.",
    bodyFont: "inter",
    headingFont: "inter",
    previewBg: "#ffffff",
    previewFg: "#37352F",
    previewAccent: "#F58522",
  },
  // ── Light ─────────────────────────────────────────────────────────
  {
    id: "paper",
    name: "Paper",
    mode: "light",
    tagline: "Cream pages, classic serif — like a clean notebook.",
    bodyFont: "serif",
    headingFont: "serif",
    previewBg: "#F8F4E9",
    previewFg: "#2E2A24",
    previewAccent: "#8B5A2B",
  },
  {
    id: "notebook",
    name: "Notebook",
    mode: "light",
    tagline: "Soft beige with handwritten section titles.",
    bodyFont: "serif",
    headingFont: "caveat",
    previewBg: "#FAF3E0",
    previewFg: "#2D2820",
    previewAccent: "#C2742C",
  },
  {
    id: "sketch",
    name: "Sketch",
    mode: "light",
    tagline: "Off-white with light, drawn headings.",
    bodyFont: "inter",
    headingFont: "shadows",
    previewBg: "#FBFAF6",
    previewFg: "#2E2C29",
    previewAccent: "#5E6A78",
  },
  {
    id: "diary",
    name: "Diary",
    mode: "light",
    tagline: "Warm rose tone, flowing personal hand for headings.",
    bodyFont: "serif",
    headingFont: "indie",
    previewBg: "#FBEFE8",
    previewFg: "#3D2A24",
    previewAccent: "#B85A4A",
  },
  // ── Dark ──────────────────────────────────────────────────────────
  {
    id: "midnight",
    name: "Midnight",
    mode: "dark",
    tagline: "Deep navy + soft cursive titles.",
    bodyFont: "serif",
    headingFont: "caveat",
    previewBg: "#0F1B2D",
    previewFg: "#D9DEE8",
    previewAccent: "#6BB6FF",
  },
  {
    id: "carbon",
    name: "Carbon",
    mode: "dark",
    tagline: "True black + retro pixel headings.",
    bodyFont: "mono",
    headingFont: "pixel",
    previewBg: "#0A0A0A",
    previewFg: "#E0E0E0",
    previewAccent: "#56D364",
  },
  {
    id: "twilight",
    name: "Twilight",
    mode: "dark",
    tagline: "Warm dark mauve with flowing hand.",
    bodyFont: "serif",
    headingFont: "indie",
    previewBg: "#2B1F25",
    previewFg: "#F0DEE0",
    previewAccent: "#E68FA0",
  },
];

export const DEFAULT_WORKSPACE_THEME_ID = "default";

export function getWorkspaceTheme(id: string): WorkspaceTheme {
  return (
    WORKSPACE_THEMES.find((t) => t.id === id) ??
    WORKSPACE_THEMES.find((t) => t.id === DEFAULT_WORKSPACE_THEME_ID) ??
    WORKSPACE_THEMES[0]
  );
}

/**
 * Allowed theme ids for server-side validation. Mirrors the catalog
 * — keep them aligned when adding a theme.
 */
export const WORKSPACE_THEME_IDS: ReadonlySet<string> = new Set(
  WORKSPACE_THEMES.map((t) => t.id),
);
