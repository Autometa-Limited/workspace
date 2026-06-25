import { NotFoundView } from "@/components/not-found-view";
import { getMyWorkspacePreferences } from "@/lib/actions/workspace-preferences";
import { getWorkspaceTheme } from "@/lib/workspace/themes";

// App-level fallback for any unmatched route (and notFound() calls that bubble
// past a segment). Renders inside the root layout — no workspace sidebar — but
// we resolve the signed-in user's workspace theme and hand it to the view so the
// 404 still wears the active palette (--primary etc.) instead of the base one.
export default async function NotFound() {
  let themeClass = "";
  try {
    const prefs = await getMyWorkspacePreferences();
    const theme = getWorkspaceTheme(prefs.theme_id);
    const named = theme.mode === "auto" ? "" : `wsp-theme-${theme.id}`;
    const dark = theme.mode === "dark" ? "dark" : "";
    themeClass = `${named} ${dark}`.trim();
  } catch {
    // No session / prefs — fall back to the base theme.
  }
  return <NotFoundView themeClass={themeClass} />;
}
