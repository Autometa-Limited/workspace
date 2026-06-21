import { notFound } from "next/navigation";
import { getWorkspaceTree, getTeamspaces } from "@/lib/data/workspace";
import { getMyWorkspacePreferences } from "@/lib/actions/workspace-preferences";
import { resolveWorkspaceOrg } from "@/lib/workspace/active-org";
import { TeamspaceHome } from "@/components/workspace/teamspace-home";

// Teamspace home: a Notion-style landing page for a single teamspace, with the
// same dashed UI as the workspace home — hero + this teamspace's pages/databases.
export default async function TeamspaceHomePage({
  params,
}: {
  params: Promise<{ teamspaceId: string }>;
}) {
  const { teamspaceId } = await params;
  const { id: orgId } = await resolveWorkspaceOrg();

  const [pages, teamspaces, prefs] = await Promise.all([
    getWorkspaceTree(orgId),
    getTeamspaces(orgId),
    getMyWorkspacePreferences(),
  ]);

  // getTeamspaces is visibility-filtered, so a missing teamspace means it
  // doesn't exist or the user can't see it → 404.
  const teamspace = teamspaces.find((t) => (t.id as string) === teamspaceId);
  if (!teamspace) notFound();

  const teamspacePages = pages
    .filter(
      (p) =>
        !p.is_archived &&
        p.teamspace_id === teamspaceId &&
        p.page_type !== "database_row",
    )
    .map((p) => ({
      id: p.id,
      title: p.title,
      icon: p.icon,
      page_type: p.page_type,
    }));

  return (
    <TeamspaceHome
      teamspace={{
        id: teamspace.id as string,
        name: teamspace.name,
        icon: teamspace.icon,
      }}
      pages={teamspacePages}
      initialHomeIllustration={prefs.home_illustration}
    />
  );
}
