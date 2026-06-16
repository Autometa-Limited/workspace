import {
  getWorkspaceTree,
  getTeamspaces,
  getFavoritePages,
} from "@/lib/data/workspace";
import { WorkspaceHome } from "@/components/workspace/workspace-home";
import { getMyWorkspacePreferences } from "@/lib/actions/workspace-preferences";
import { resolveWorkspaceOrg } from "@/lib/workspace/active-org";

// Workspace home: an editorial, Notion-style home (hero + illustration +
// pages/databases/teamspaces), scoped to the signed-in user's org (or the
// staging demo for the no-login QA Tester).
export default async function WorkspaceHomePage() {
  const { id: orgId } = await resolveWorkspaceOrg();

  const [pages, teamspaces, favorites, prefs] = await Promise.all([
    getWorkspaceTree(orgId),
    getTeamspaces(orgId),
    getFavoritePages(orgId),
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
