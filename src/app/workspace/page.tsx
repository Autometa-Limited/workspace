import {
  getWorkspaceTree,
  getTeamspaces,
  getFavoritePages,
} from "@/lib/data/workspace";
import { WorkspaceDashboard } from "@/components/workspace/workspace-dashboard";
import { getMyWorkspacePreferences } from "@/lib/actions/workspace-preferences";

// No-login test home: the workspace dashboard (pages/databases/teamspaces grid)
// against the staging DB. Clean URL — no /org/<slug> segment.
const STAGING_ORG_ID = "9ee90cf8-5895-4694-8e3f-cacd63ee727b";

interface WorkspacePageProps {
  searchParams: Promise<{ ts?: string }>;
}

export default async function WorkspaceHome({
  searchParams,
}: WorkspacePageProps) {
  const { ts } = await searchParams;

  const [pages, teamspaces, favoritePages, themePrefs] = await Promise.all([
    getWorkspaceTree(STAGING_ORG_ID),
    getTeamspaces(STAGING_ORG_ID),
    getFavoritePages(STAGING_ORG_ID),
    getMyWorkspacePreferences(),
  ]);

  const topPages = pages.filter(
    (p) => !p.parent_id && !p.is_archived && p.page_type !== "database_row",
  );

  return (
    <WorkspaceDashboard
      pages={topPages}
      teamspaces={teamspaces}
      favoritePages={favoritePages}
      orgSlug="staging"
      initialTeamspaceId={ts}
      initialThemeId={themePrefs.theme_id}
    />
  );
}
