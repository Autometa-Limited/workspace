import { resolveWorkspaceOrg } from "@/lib/workspace/active-org";
import { getOrganizations } from "@/lib/actions/organizations";
import { getTeamspaces } from "@/lib/data/workspace";
import { WorkspaceSettingsClient } from "@/components/workspace/workspace-settings-client";

// Workspace settings: account/profile + workspace (rename, invite, delete).
// Always rendered fresh — org name / membership change as the user acts.
export const dynamic = "force-dynamic";

export default async function WorkspaceSettingsPage() {
  const { id: orgId, name: orgName, user } = await resolveWorkspaceOrg();
  const [organizations, teamspaces] = await Promise.all([
    getOrganizations(),
    getTeamspaces(orgId),
  ]);

  return (
    <WorkspaceSettingsClient
      orgId={orgId}
      orgName={orgName}
      userName={user?.name ?? ""}
      userEmail={user?.email ?? ""}
      avatarUrl={user?.avatar_url ?? null}
      isOwner={user?.role === "org_owner"}
      workspaceCount={organizations.length}
      teamspaces={teamspaces.map((t) => ({
        id: t.id as string,
        name: t.name as string,
        visibility: ((t as { visibility?: string }).visibility ??
          "public") as string,
      }))}
    />
  );
}
