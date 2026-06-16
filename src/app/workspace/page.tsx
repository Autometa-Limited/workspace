import {
  getWorkspaceTree,
  getTeamspaces,
  getFavoritePages,
} from "@/lib/data/workspace";
import { WorkspaceHome } from "@/components/workspace/workspace-home";
import { getMyWorkspacePreferences } from "@/lib/actions/workspace-preferences";

// No-login test home: an editorial, Notion-style workspace home (hero +
// illustration + pages/databases/teamspaces) against the staging DB.
const STAGING_ORG_ID = "9ee90cf8-5895-4694-8e3f-cacd63ee727b";

export default async function WorkspaceHomePage() {
  const [pages, teamspaces, favorites, prefs] = await Promise.all([
    getWorkspaceTree(STAGING_ORG_ID),
    getTeamspaces(STAGING_ORG_ID),
    getFavoritePages(STAGING_ORG_ID),
    getMyWorkspacePreferences(),
  ]);

  const pageNodes = pages
    .filter((p) => !p.is_archived)
    .map((p) => ({
      id: p.id,
      title: p.title,
      icon: p.icon,
      page_type: p.page_type,
      parent_id: p.parent_id ?? null,
      teamspace_id: p.teamspace_id ?? null,
      updated_at: p.updated_at ?? null,
    }));

  const teamspaceNodes = teamspaces.map((t) => ({
    id: t.id as string,
    name: t.name,
    icon: t.icon,
  }));

  const favoriteNodes = (favorites ?? []).map((f) => ({
    id: f.id,
    title: f.title,
    icon: f.icon,
    page_type: f.page_type,
  }));

  return (
    <WorkspaceHome
      pages={pageNodes}
      teamspaces={teamspaceNodes}
      favorites={favoriteNodes}
      initialThemeId={prefs.theme_id}
      initialHomeIllustration={prefs.home_illustration}
    />
  );
}
