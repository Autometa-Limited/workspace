import { describe, it, expect } from "vitest";
import { parseStoredIcon } from "../render-stored-icon";
import {
  getWorkspaceTheme,
  DEFAULT_WORKSPACE_THEME_ID,
} from "@/lib/workspace/themes";

// Locks the icon fix: a stored icon ref must NEVER be treated as plain text
// (the "icon:SealCheck" / "icon:fire" raw-text bug). It must parse into a
// structured value that RenderStoredIcon turns into a glyph.
describe("parseStoredIcon", () => {
  it("parses a named icon ref", () => {
    expect(parseStoredIcon("icon:SealCheck")).toEqual({
      kind: "icon",
      name: "SealCheck",
      color: "default",
      // No weight segment → defaults to solid (back-compat with every
      // pre-existing icon:Name value).
      weight: "fill",
    });
  });

  it("parses a named icon with a color", () => {
    expect(parseStoredIcon("icon:Fire:orange")).toEqual({
      kind: "icon",
      name: "Fire",
      color: "orange",
      weight: "fill",
    });
  });

  it("parses a named icon with a color and outline weight", () => {
    expect(parseStoredIcon("icon:Fire:orange:regular")).toEqual({
      kind: "icon",
      name: "Fire",
      color: "orange",
      weight: "regular",
    });
  });

  it("parses an emoji", () => {
    expect(parseStoredIcon("📄")).toEqual({ kind: "emoji", emoji: "📄" });
  });

  it("parses an image ref", () => {
    expect(parseStoredIcon("image:https://x/y.png")).toEqual({
      kind: "image",
      url: "https://x/y.png",
    });
  });

  it("returns null for empty / nullish", () => {
    expect(parseStoredIcon(null)).toBeNull();
    expect(parseStoredIcon(undefined)).toBeNull();
    expect(parseStoredIcon("")).toBeNull();
  });

  it("never returns an icon ref as a raw emoji string", () => {
    const r = parseStoredIcon("icon:Hexagon");
    expect(r?.kind).toBe("icon");
    // The would-be bug: the whole "icon:Hexagon" leaking through as text.
    expect(r).not.toEqual({ kind: "emoji", emoji: "icon:Hexagon" });
  });
});

// Locks the theme fix: a saved theme id resolves to a real theme, and the
// layout's wsp-theme-<id> class logic only kicks in for non-auto themes.
describe("workspace theme", () => {
  const themeClassFor = (id: string) => {
    const theme = getWorkspaceTheme(id);
    return theme.mode === "auto" ? "" : `wsp-theme-${theme.id}`;
  };

  it("resolves a known theme by id", () => {
    const t = getWorkspaceTheme("paper");
    expect(t.id).toBe("paper");
    expect(t.mode).toBe("light");
  });

  it("falls back to the default theme for an unknown id", () => {
    expect(getWorkspaceTheme("does-not-exist").id).toBe(
      DEFAULT_WORKSPACE_THEME_ID,
    );
  });

  it("produces wsp-theme-<id> for a named theme", () => {
    expect(themeClassFor("notebook")).toBe("wsp-theme-notebook");
    expect(themeClassFor("midnight")).toBe("wsp-theme-midnight");
  });

  it("adds no class for the auto (default) theme", () => {
    expect(themeClassFor(DEFAULT_WORKSPACE_THEME_ID)).toBe("");
  });
});
