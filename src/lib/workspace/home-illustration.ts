/**
 * Home hero illustration preference — types + pure helpers.
 *
 * Kept out of the "use server" actions file because that file may only export
 * async functions (a const/object export there is a build error). Server
 * actions and client components both import from here.
 */

/**
 * Per-user home illustration choice:
 *  - "auto"   → context default (solo line-art when the user has no teamspace,
 *               team line-art otherwise)
 *  - "hidden" → show no illustration
 *  - "custom" → show the user-uploaded image at `url`
 */
export type HomeIllustration =
  | { mode: "auto" }
  | { mode: "hidden" }
  | { mode: "custom"; url: string };

export const DEFAULT_HOME_ILLUSTRATION: HomeIllustration = { mode: "auto" };

/** Coerce an unknown DB value into a valid HomeIllustration (defaults to auto). */
export function normalizeHomeIllustration(value: unknown): HomeIllustration {
  if (value && typeof value === "object" && "mode" in value) {
    const v = value as { mode?: unknown; url?: unknown };
    if (v.mode === "hidden") return { mode: "hidden" };
    if (v.mode === "custom" && typeof v.url === "string" && v.url.length > 0) {
      return { mode: "custom", url: v.url };
    }
  }
  return { mode: "auto" };
}
