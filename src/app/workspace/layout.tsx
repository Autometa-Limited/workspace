import { getOrganizations } from "@/lib/data/common";
import { resolveWorkspaceOrg } from "@/lib/workspace/active-org";
import {
  getWorkspaceTree,
  getTeamspaces,
  getFavoritePages,
} from "@/lib/data/workspace";
import { getMyWorkspacePreferences } from "@/lib/actions/workspace-preferences";
import { scanAndCountStrays } from "@/lib/data/strays";
import { getWorkspaceTheme } from "@/lib/workspace/themes";
import { UserProvider } from "@/contexts/user-context";
import { OrgConfigProvider } from "@/contexts/org-config-context";
import { PresenceProvider } from "@/contexts/presence-context";
import { MobileNavProvider } from "@/contexts/mobile-nav-context";
import { WorkspaceSidebar } from "@/components/workspace/workspace-sidebar";
import { WorkspaceTour } from "@/components/workspace/workspace-tour";
import { StrayAlert } from "@/components/workspace/stray-alert";
import { WorkspaceLiveblocksRoot } from "@/components/workspace/liveblocks-provider";
import { ConfirmProvider } from "@/components/workspace/confirm-dialog";
import { GlobalLoadingBar } from "@/components/ui/global-loading-bar";

// Workspace shell: a clean workspace-only sidebar + the providers the editor
// needs (incl. presence for live users). Org + identity are resolved from the
// session — a signed-in user sees their own org; with no session the fixed QA
// Tester resolves to the staging org so the public demo still renders.
export default async function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { id: orgId, slug: orgSlug, org, user } = await resolveWorkspaceOrg();

  const [organizations, pages, teamspaces, favorites, prefs, strayCount] =
    await Promise.all([
      getOrganizations(),
      getWorkspaceTree(orgId),
      getTeamspaces(orgId),
      getFavoritePages(orgId),
      getMyWorkspacePreferences(),
      // Members are nudged only about strays they authored; owners about all.
      scanAndCountStrays(
        orgId,
        user ? { role: user.role, personId: user.id } : undefined,
      ),
    ]);

  // Strays live on a dedicated, built-in route — no per-org teamspace needed.
  const straysHref = "/workspace/strays";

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
    orgSlug,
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
        <PresenceProvider orgId={orgId} userId={user?.id ?? null}>
          <MobileNavProvider {...sidebarProps}>
            {/* One Liveblocks client for the whole workspace — persists across
                page navigation so room switches reuse the open socket instead of
                reconnecting each time. Wraps BOTH the sidebar and the main area
                so sidebar links can pre-connect (pre-warm) a page's room on
                hover via useRoomPrefetch → useClient(). Only provides the shared
                client; the per-page RoomProvider still mounts inside children. */}
            <WorkspaceLiveblocksRoot>
             <ConfirmProvider>
              {/* Theme class on the OUTER wrapper so the sidebar is themed
                  too (not just the main content). Sidebar/main both use
                  bg-background / text-foreground, which resolve from the
                  wsp-theme-* palette variables defined on this ancestor. */}
              <div
                className={`${themeClass} ${darkClass} flex h-screen overflow-hidden bg-background text-foreground`}
                data-workspace-theme={theme.id}
              >
                {/* Themed top progress bar — inside the wsp-theme wrapper so it
                    inherits the active theme's --primary (e.g. green) instead
                    of the base palette. */}
                <GlobalLoadingBar />
                <div className="hidden md:block">
                  <WorkspaceSidebar
                    pages={sidebarPages}
                    teamspaces={sidebarTeamspaces}
                    favorites={sidebarFavorites}
                    orgId={orgId}
                    orgSlug={orgSlug}
                    organizations={(organizations.length > 0
                      ? organizations
                      : [org]
                    ).map((o) => ({ id: o.id, name: o.name, slug: o.slug }))}
                    currentOrgId={orgId}
                    canRenameCurrent={user?.role === "org_owner"}
                    strayCount={strayCount}
                  />
                </div>
                <main
                  className="app-wash scrollbar-thin flex-1 overflow-y-auto overflow-x-hidden bg-background text-foreground"
                >
                  {children}
                </main>
                {/* Toast nudging the user to orphaned/malformed pages captured
                    in workspace_strays. Kept INSIDE the wsp-theme wrapper so its
                    patch/accent inherits the active theme's --primary (e.g.
                    green) instead of the base palette. Fixed-position, so DOM
                    placement here doesn't affect layout. */}
                <StrayAlert count={strayCount} href={straysHref} />
              </div>
              {/* First-run guided tour (welcome card → dashed spotlight).
                  Mounted once for the whole workspace; self-gates on
                  localStorage so it only auto-opens on the first visit. */}
              <WorkspaceTour />
             </ConfirmProvider>
            </WorkspaceLiveblocksRoot>
          </MobileNavProvider>
        </PresenceProvider>
      </OrgConfigProvider>
    </UserProvider>
  );
}
