import { redirect } from "next/navigation";
import {
  getOrganizationBySlug,
  getCurrentUserForOrg,
  getOrganizations,
} from "@/lib/data/common";
import {
  getWorkspaceTree,
  getTeamspaces,
  getFavoritePages,
} from "@/lib/data/workspace";
import { getUserVisibleTeamsForUser } from "@/lib/actions/teams";
import { getMyWorkspacePreferences } from "@/lib/actions/workspace-preferences";
import { getWorkspaceTheme } from "@/lib/workspace/themes";
import { UserProvider } from "@/contexts/user-context";
import { OrgConfigProvider } from "@/contexts/org-config-context";
import { PresenceProvider } from "@/contexts/presence-context";
import { MobileNavProvider } from "@/contexts/mobile-nav-context";
import { WorkspaceSidebar } from "@/components/workspace/workspace-sidebar";
import { WorkspaceLiveblocksRoot } from "@/components/workspace/liveblocks-provider";
import { ConfirmProvider } from "@/components/workspace/confirm-dialog";

// No-login test shell: a clean workspace-only sidebar + the providers the editor
// needs (incl. presence for live users), scoped to the staging org with the
// fixed QA Tester identity. No OKR app navigation.
const ORG_SLUG = "staging";

export default async function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const org = await getOrganizationBySlug(ORG_SLUG);
  if (!org) redirect("/");

  const user = await getCurrentUserForOrg(org.id);
  const [organizations, teams, pages, teamspaces, favorites, prefs] =
    await Promise.all([
      getOrganizations(),
      user ? getUserVisibleTeamsForUser(user) : Promise.resolve([]),
      getWorkspaceTree(org.id),
      getTeamspaces(org.id),
      getFavoritePages(org.id),
      getMyWorkspacePreferences(),
    ]);

  // Per-user workspace theme — applied as a wsp-theme-<id> class on the main
  // content (globals.css defines the palette/font overrides). "auto" inherits
  // next-themes; named themes also force their dark/light mode.
  const theme = getWorkspaceTheme(prefs.theme_id);
  const themeClass = theme.mode === "auto" ? "" : `wsp-theme-${theme.id}`;
  const darkClass = theme.mode === "dark" ? "dark" : "";

  const sidebarProps = {
    user,
    organizations,
    currentOrg: org,
    orgSlug: ORG_SLUG,
    teams,
    workspacePages: undefined,
    teamspaces: undefined,
    favoritePages: undefined,
    hasWorkspace: true,
  };

  const settings = (org.settings ?? {}) as Record<string, unknown>;
  const orgAliases = (settings.aliases as Record<string, string>) ?? {};
  const orgDisabledModules = (settings.disabledModules as string[]) ?? [];
  const orgTeamFieldAliases =
    (settings.teamFieldAliases as Record<string, Record<string, string>>) ?? {};
  const orgTeamModules =
    (settings.teamModules as Record<string, string[]>) ?? {};
  const orgHatsList =
    (settings.hats as { key: string; label: string }[]) ?? [];
  const orgTeamHats =
    (settings.teamHats as Record<string, { key: string; label: string }[]>) ??
    {};

  const sidebarPages = pages
    .filter((p) => !p.is_archived)
    .map((p) => ({
      id: p.id,
      title: p.title,
      icon: p.icon,
      page_type: p.page_type,
      parent_id: p.parent_id ?? null,
      teamspace_id: p.teamspace_id ?? null,
    }));
  const sidebarTeamspaces = teamspaces.map((t) => ({
    id: t.id as string,
    name: t.name,
    icon: t.icon,
  }));
  const sidebarFavorites = (favorites ?? []).map((f) => ({
    id: f.id,
    title: f.title,
    icon: f.icon,
    page_type: f.page_type,
  }));

  return (
    <UserProvider user={user}>
      <OrgConfigProvider
        aliases={orgAliases}
        disabledModules={orgDisabledModules}
        teamFieldAliases={orgTeamFieldAliases}
        teamModules={orgTeamModules}
        hats={orgHatsList.length > 0 ? orgHatsList : undefined}
        teamHats={orgTeamHats}
      >
        <PresenceProvider orgId={org.id} userId={user?.id ?? null}>
          <MobileNavProvider {...sidebarProps}>
            {/* One Liveblocks client for the whole workspace — persists across
                page navigation so room switches reuse the open socket instead of
                reconnecting each time. Wraps BOTH the sidebar and the main area
                so sidebar links can pre-connect (pre-warm) a page's room on
                hover via useRoomPrefetch → useClient(). Only provides the shared
                client; the per-page RoomProvider still mounts inside children. */}
            <WorkspaceLiveblocksRoot>
             <ConfirmProvider>
              <div className="flex h-screen overflow-hidden">
                <div className="hidden md:block">
                  <WorkspaceSidebar
                    pages={sidebarPages}
                    teamspaces={sidebarTeamspaces}
                    favorites={sidebarFavorites}
                  />
                </div>
                <main
                  className={`${themeClass} ${darkClass} app-wash scrollbar-thin flex-1 overflow-y-auto overflow-x-hidden bg-background text-foreground`}
                  data-workspace-theme={theme.id}
                >
                  {children}
                </main>
              </div>
             </ConfirmProvider>
            </WorkspaceLiveblocksRoot>
          </MobileNavProvider>
        </PresenceProvider>
      </OrgConfigProvider>
    </UserProvider>
  );
}
