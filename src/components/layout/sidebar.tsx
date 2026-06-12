"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Target,
  Columns3,
  Layers,
  CheckSquare,
  Calendar,
  Zap,
  MessageSquare,
  Bell,
  Bot,
  AlertTriangle,
  RotateCcw,
  BarChart3,
  Users,
  User,
  Settings,
  LogOut,
  ChevronRight,
  PanelLeftClose,
  PanelLeft,
  BookOpen,
  History,
  TrendingUp,
  FileText,
  Database,
  Plus,
  MoreHorizontal,
  Pencil,
  FilePlus,
  DatabaseZap,
  FolderInput,
  FolderOpen,
  Trash2,
  LayoutTemplate,
  Star,
  Share2,
  ShieldCheck,
  Tag,
} from "lucide-react";
import dynamic from "next/dynamic";
import { cn } from "@/lib/utils";
import { workspacePageHref, resolvePageId } from "@/lib/utils/page-slug";
import { orgAlias, orgModuleEnabled } from "@/lib/types/organizations";
import { RenderStoredIcon } from "@/components/workspace/render-stored-icon";
// Sidebar mounts on every dashboard route — keep the create-page dialogs
// out of the main bundle. They only render after user opens the picker.
const NewFromTemplatePicker = dynamic(
  () =>
    import("@/components/workspace/new-from-template-picker").then(
      (m) => m.NewFromTemplatePicker,
    ),
  { ssr: false },
);
const NewPageDialog = dynamic(
  () =>
    import("@/components/workspace/new-page-dialog").then(
      (m) => m.NewPageDialog,
    ),
  { ssr: false },
);
const ImportMarkdownDialog = dynamic(
  () =>
    import("@/components/workspace/import-markdown-dialog").then(
      (m) => m.ImportMarkdownDialog,
    ),
  { ssr: false },
);
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Separator } from "@/components/ui/separator";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { type CurrentUser } from "@/lib/actions/user";
import {
  createPage,
  createDatabase,
  archivePage,
  movePageToTeamspace,
} from "@/lib/actions/workspace";
import { OrgSwitcher } from "./org-switcher";
import type { Organization } from "@/lib/actions/organizations";
import type { Team } from "@/lib/types/teams";
import type {
  WorkspacePage,
  WorkspaceTeamspace,
} from "@/lib/actions/workspace";
import {
  createTeamspace,
  updateTeamspace,
  deleteTeamspace,
  getWorkspaceChildren,
} from "@/lib/actions/workspace";
import { cacheGet, cacheSet } from "@/lib/cache/idb";
import { cacheKeys } from "@/lib/cache/keys";
import {
  WORKSPACE_TREE_CHANGED_EVENT,
  broadcastWorkspaceTreeChanged,
} from "@/lib/workspace/tree-broadcast";
import {
  getWorkspaceTree,
  getTeamspaces,
  getFavoritePages,
  getSharedWithMePages,
  getPageAncestorsForCurrentUser,
  movePage,
} from "@/lib/actions/workspace";
import {
  DndContext,
  type DragEndEvent,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { PrefetchLink } from "@/components/workspace/prefetch-link";

type NavItem = {
  name: string;
  path: string;
  icon: React.ComponentType<{ className?: string }>;
  teamScoped?: boolean;
  absolute?: boolean; // Use absolute path (not org-prefixed)
  ownerOnly?: boolean; // Only show to org owners
};

// Navigation items with relative paths (org prefix added dynamically)
// Team-scoped items (board, backlog, sprints, retros) default to first team
const navigation: NavItem[] = [
  { name: "Dashboard", path: "", icon: LayoutDashboard, ownerOnly: true },
  { name: "Board", path: "/board", icon: Columns3, teamScoped: true },
  { name: "Backlog", path: "/backlog", icon: Layers, teamScoped: true },
  { name: "Sprints", path: "/sprints", icon: Zap, teamScoped: true },
  { name: "OKRs", path: "/okrs", icon: Target },
  { name: "Tasks", path: "/tasks", icon: CheckSquare },
  { name: "Standups", path: "/standups", icon: MessageSquare },
  { name: "Retros", path: "/retros", icon: RotateCcw },
  { name: "Blockers", path: "/blockers", icon: AlertTriangle },
  { name: "Periods", path: "/periods", icon: Calendar },
  { name: "KPIs", path: "/kpis", icon: BarChart3 },
  { name: "Insights", path: "/insights", icon: TrendingUp, ownerOnly: true },
  { name: "Docs", path: "/docs", icon: BookOpen, absolute: true },
];

// Settings sub-navigation items
// `restrictedEmail` items only render for that exact account — used for
// engineering-internal tools that don't belong in the general admin UI.
const MIGRATION_TRACKER_EMAIL = "maryam@autometa.dev";
const settingsNavigation: Array<{
  name: string;
  path: string;
  icon: typeof Users;
  restrictedEmail?: string;
}> = [
  { name: "Teams", path: "/settings/teams", icon: Users },
  { name: "People", path: "/settings/people", icon: User },
  { name: "Modules", path: "/settings/modules", icon: Tag },
  { name: "Integrations", path: "/settings/integrations", icon: Bot },
  {
    name: "Migration",
    path: "/settings/migration",
    icon: TrendingUp,
    restrictedEmail: MIGRATION_TRACKER_EMAIL,
  },
  {
    name: "Authentication",
    path: "/settings/auth",
    icon: ShieldCheck,
    restrictedEmail: MIGRATION_TRACKER_EMAIL,
  },
];

const SIDEBAR_COLLAPSED_KEY = "sidebar-collapsed";

// Set of ancestor page IDs of the currently active workspace page.
// WorkspaceTreeItem reads this to auto-expand itself when the user
// navigates to a descendant — without it, deep subpages stayed hidden
// behind a collapsed parent and felt "lost" after creation (the
// Add-subpage-on-a-database flow surfaced this most loudly: the new
// row vanished from view because nothing auto-expanded MCP-SMOKE-DB).
const ActiveAncestorContext = createContext<Set<string>>(new Set());

interface SidebarProps {
  user?: CurrentUser | null;
  organizations?: Organization[];
  currentOrg?: Organization | null;
  orgSlug?: string;
  teams?: Team[];
  workspacePages?: WorkspacePage[];
  teamspaces?: WorkspaceTeamspace[];
  favoritePages?: WorkspacePage[];
  hasWorkspace?: boolean;
}

export function Sidebar({
  user,
  organizations = [],
  currentOrg,
  orgSlug,
  teams = [],
  workspacePages: workspacePagesProp = [],
  teamspaces: teamspacesProp = [],
  favoritePages: favoritePagesProp = [],
  hasWorkspace = false,
}: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();

  // Collapse state with localStorage persistence
  const [collapsed, setCollapsed] = useState(false);
  const [mounted, setMounted] = useState(false);

  // Stale-while-revalidate workspace data:
  //   1. Initialize from server props (still passed when the layout
  //      pre-fetches; falls back to empty when the layout opts out of
  //      blocking on these queries).
  //   2. On mount, hydrate from IDB cache so revisits render instantly
  //      without waiting for a network roundtrip.
  //   3. Fire a fresh fetch in the background; swap state when it lands
  //      AND write the fresh value back to IDB.
  // Result: the layout no longer needs to await getWorkspaceTree etc. in
  // its blocking Promise.all — the rest of the dashboard chrome paints
  // immediately and the sidebar fills in from cache (instant) or network
  // (typical 200-500ms).
  const [workspacePages, setWorkspacePages] =
    useState<WorkspacePage[]>(workspacePagesProp);
  const [teamspaces, setTeamspaces] =
    useState<WorkspaceTeamspace[]>(teamspacesProp);
  const [favoritePages, setFavoritePages] =
    useState<WorkspacePage[]>(favoritePagesProp);
  // Pages reachable only via explicit page_permissions grants outside
  // the user's teamspaces — populated client-side once on mount, no
  // server prop. Empty for org_owners (the action short-circuits).
  const [sharedPages, setSharedPages] = useState<
    Array<{
      id: string;
      title: string;
      icon: string | null;
      page_type: string;
      parent_id: string | null;
    }>
  >([]);

  useEffect(() => {
    setMounted(true);
    const stored = localStorage.getItem(SIDEBAR_COLLAPSED_KEY);
    if (stored === "true") {
      setCollapsed(true);
    }
  }, []);

  // Refresh trigger: increments to force the background-fetch effect to
  // re-run. Two sources bump it: window-level "workspace-tree-changed"
  // events (mutation callers dispatch after createPage/archivePage/
  // movePage etc.), and pathname changes (any route navigation). Without
  // this the sidebar's fetch effect mounted once on first render and
  // never re-ran — newly-created pages didn't appear, archived pages
  // kept showing, because the effect's deps (currentOrg.id,
  // workspacePagesProp.length) stayed constant after mount and
  // router.refresh / revalidateTag couldn't reach it.
  const [treeTick, setTreeTick] = useState(0);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onTreeChanged = () => setTreeTick((t) => t + 1);
    window.addEventListener(WORKSPACE_TREE_CHANGED_EVENT, onTreeChanged);
    return () =>
      window.removeEventListener(WORKSPACE_TREE_CHANGED_EVENT, onTreeChanged);
  }, []);
  // Pathname-change tick: any navigation also invalidates our local view.
  // Same component instance is reused (sidebar lives in the layout) so the
  // background fetch needs an explicit nudge.
  useEffect(() => {
    setTreeTick((t) => t + 1);
  }, [pathname]);

  // Resolve the active workspace pageId from the URL (Notion-style slug
  // or raw UUID — resolvePageId handles both). When non-null, fetch its
  // ancestor chain and seed ActiveAncestorContext so each WorkspaceTreeItem
  // along the chain auto-expands and reveals the active page in the tree.
  const activePageId = useMemo(() => {
    const m = pathname.match(/\/workspace\/([^/]+)$/);
    return m ? resolvePageId(m[1]) : null;
  }, [pathname]);

  const [activeAncestorIds, setActiveAncestorIds] = useState<Set<string>>(
    () => new Set(),
  );
  useEffect(() => {
    if (!activePageId) {
      setActiveAncestorIds(new Set());
      return;
    }
    let cancelled = false;
    void getPageAncestorsForCurrentUser(activePageId).then((chain) => {
      if (cancelled) return;
      // Strip the page itself (depth 0); keep proper ancestors so the leaf
      // row isn't told to expand itself.
      const ids = new Set(
        chain.filter((c) => c.id !== activePageId).map((c) => c.id),
      );
      setActiveAncestorIds(ids);
    });
    return () => {
      cancelled = true;
    };
  }, [activePageId]);

  // Hydrate from IDB on first paint when the prop arrived empty (layout
  // opted out of blocking). If the prop carried data we skip — the prop
  // is fresher than anything in IDB.
  useEffect(() => {
    if (!currentOrg?.id || !hasWorkspace) return;
    if (workspacePagesProp.length > 0) return;
    let cancelled = false;
    (async () => {
      const [treeEnv, tsEnv, favEnv] = await Promise.all([
        cacheGet<WorkspacePage[]>(cacheKeys.tree(currentOrg.id)),
        cacheGet<WorkspaceTeamspace[]>(cacheKeys.teamspaces(currentOrg.id)),
        cacheGet<WorkspacePage[]>(cacheKeys.favorites(currentOrg.id)),
      ]);
      if (cancelled) return;
      if (treeEnv?.data) setWorkspacePages(treeEnv.data);
      if (tsEnv?.data) setTeamspaces(tsEnv.data);
      if (favEnv?.data) setFavoritePages(favEnv.data);
    })();
    return () => {
      cancelled = true;
    };
  }, [currentOrg?.id, hasWorkspace, workspacePagesProp.length]);

  // Background refresh: hit the server for the canonical state on every
  // org switch, navigation, or workspace-tree-changed event. Writes the
  // result to both React state (live UI) and IDB (next visit's instant
  // render). Skipped when the prop already carried the data — the
  // layout already paid the network cost server-side. treeTick in the
  // dep list is the refresh trigger described above: bumps catch
  // navigation and explicit mutation broadcasts.
  useEffect(() => {
    if (!currentOrg?.id || !hasWorkspace) return;
    if (workspacePagesProp.length > 0) return;
    let cancelled = false;
    (async () => {
      try {
        const [tree, ts, fav, shared] = await Promise.all([
          getWorkspaceTree(currentOrg.id),
          getTeamspaces(currentOrg.id),
          getFavoritePages(currentOrg.id),
          getSharedWithMePages(currentOrg.id),
        ]);
        if (cancelled) return;
        setWorkspacePages(tree);
        setTeamspaces(ts);
        setFavoritePages(fav);
        setSharedPages(shared);
        void cacheSet(cacheKeys.tree(currentOrg.id), tree);
        void cacheSet(cacheKeys.teamspaces(currentOrg.id), ts);
        void cacheSet(cacheKeys.favorites(currentOrg.id), fav);
      } catch (err) {
        console.warn("[sidebar] background refresh failed", err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [currentOrg?.id, hasWorkspace, workspacePagesProp.length, treeTick]);

  // Write-through cache when the layout DOES pass server props — keeps
  // IDB warm for the next cold visit / cross-tab read. Older entries get
  // overwritten because the prop IS the source of truth for this nav.
  useEffect(() => {
    if (!currentOrg?.id) return;
    if (workspacePagesProp.length === 0) return;
    setWorkspacePages(workspacePagesProp);
    setTeamspaces(teamspacesProp);
    setFavoritePages(favoritePagesProp);
    void cacheSet(cacheKeys.tree(currentOrg.id), workspacePagesProp);
    void cacheSet(cacheKeys.teamspaces(currentOrg.id), teamspacesProp);
    void cacheSet(cacheKeys.favorites(currentOrg.id), favoritePagesProp);
  }, [currentOrg?.id, workspacePagesProp, teamspacesProp, favoritePagesProp]);

  const toggleCollapsed = () => {
    const newValue = !collapsed;
    setCollapsed(newValue);
    localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(newValue));
  };

  // Get the first team slug for default team-scoped navigation
  const defaultTeamSlug = teams[0]?.slug;

  // Track if settings is expanded
  const isSettingsPath = pathname.includes("/settings");
  const [settingsExpanded, setSettingsExpanded] = useState(isSettingsPath);

  // Generate org-prefixed href, with team scope for team-scoped items
  const getHref = (path: string, teamScoped?: boolean, absolute?: boolean) => {
    // Absolute paths are not prefixed with org
    if (absolute) {
      return path;
    }
    if (orgSlug) {
      if (teamScoped && defaultTeamSlug) {
        return `/org/${orgSlug}/team/${defaultTeamSlug}${path}`;
      }
      return `/org/${orgSlug}${path}`;
    }
    return path || "/";
  };

  // Check if current path matches nav item
  const isActive = (path: string, teamScoped?: boolean, absolute?: boolean) => {
    if (absolute) {
      return pathname === path || pathname.startsWith(path + "/");
    }
    if (path === "") {
      return pathname === `/org/${orgSlug}` || pathname === `/org/${orgSlug}/`;
    }
    if (teamScoped) {
      const teamPathRegex = new RegExp(`/team/[^/]+${path}(/|$)`);
      return teamPathRegex.test(pathname);
    }
    const href = getHref(path);
    return pathname === href || pathname.startsWith(href + "/");
  };

  const handleSignOut = () => {
    // Navigate to the dedicated signing-out page so the user sees a
    // friendly intermediate state (dad-joke loader) instead of a
    // frozen sidebar while the server action clears the session.
    // The page calls signOut() itself and pushes to /login when done.
    router.push("/signing-out");
  };

  const initials = user?.name
    ? user.name
        .split(" ")
        .map((n) => n[0])
        .join("")
        .toUpperCase()
        .slice(0, 2)
    : "??";

  // Prevent hydration mismatch
  if (!mounted) {
    return (
      <div className="flex h-screen w-60 flex-col bg-sidebar text-sidebar-foreground">
        <div className="h-14" />
      </div>
    );
  }

  return (
    <ActiveAncestorContext.Provider value={activeAncestorIds}>
    <TooltipProvider delayDuration={0}>
      <div
        className={cn(
          "flex h-screen flex-col bg-sidebar text-sidebar-foreground transition-all duration-300",
          collapsed ? "w-16" : "w-60",
        )}
      >
        {/* Org Switcher / Logo */}
        {collapsed ? (
          <div className="flex h-14 items-center justify-center border-b border-sidebar-border">
            <div className="h-8 w-8 rounded-lg bg-sidebar-primary flex items-center justify-center text-sidebar-primary-foreground font-bold text-sm">
              {currentOrg?.name?.charAt(0) || "O"}
            </div>
          </div>
        ) : (
          <OrgSwitcher
            organizations={organizations}
            currentOrg={currentOrg || null}
            orgSlug={orgSlug}
          />
        )}

        {/* User Info */}
        <div className={cn("pb-4", collapsed ? "px-2" : "px-4")}>
          {collapsed ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <div className="flex justify-center">
                  <Avatar className="h-8 w-8">
                    <AvatarImage
                      src={user?.avatar_url || ""}
                      alt={user?.name || "User avatar"}
                    />
                    <AvatarFallback className="bg-sidebar-primary text-sidebar-primary-foreground text-xs">
                      {initials}
                    </AvatarFallback>
                  </Avatar>
                </div>
              </TooltipTrigger>
              <TooltipContent side="right">
                <p className="font-medium">{user?.name || "Guest"}</p>
                {(user?.job_title || user?.role) && (
                  <p className="text-xs text-muted-foreground">
                    {user?.job_title || user?.role}
                  </p>
                )}
              </TooltipContent>
            </Tooltip>
          ) : (
            <div className="flex items-center gap-3 rounded-lg bg-sidebar-accent/50 px-3 py-2">
              <Avatar className="h-8 w-8">
                <AvatarImage
                  src={user?.avatar_url || ""}
                  alt={user?.name || "User avatar"}
                />
                <AvatarFallback className="bg-sidebar-primary text-sidebar-primary-foreground text-xs">
                  {initials}
                </AvatarFallback>
              </Avatar>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium truncate">
                  {user?.name || "Guest"}
                </p>
                <p className="text-xs text-sidebar-foreground/60">
                  {user?.job_title || user?.role || ""}
                </p>
              </div>
            </div>
          )}
        </div>

        <Separator className="bg-sidebar-border" />

        {/* Main Navigation */}
        <nav className="flex-1 overflow-y-auto px-2 py-4 scrollbar-thin">
          <ul className="space-y-1">
            {navigation.map((item) => {
              const active = isActive(
                item.path,
                item.teamScoped,
                item.absolute,
              );
              const href = getHref(item.path, item.teamScoped, item.absolute);

              // Hide owner-only items for non-owners
              if (item.ownerOnly && user?.role !== "org_owner") {
                return null;
              }

              if (item.teamScoped && !defaultTeamSlug) {
                return null;
              }

              // Hide modules the org has turned off in Settings → Modules.
              if (!orgModuleEnabled(currentOrg, item.name)) {
                return null;
              }

              const linkContent = (
                <Link
                  href={href}
                  className={cn(
                    "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
                    collapsed && "justify-center px-2",
                    active
                      ? "bg-sidebar-accent text-sidebar-primary font-medium"
                      : "text-sidebar-foreground/70 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground",
                  )}
                >
                  <item.icon className="h-4 w-4 shrink-0" />
                  {!collapsed && (
                    <>
                      <span className="flex-1">
                        {orgAlias(currentOrg, item.name)}
                      </span>
                      {active && (
                        <span className="h-1.5 w-1.5 rounded-full bg-sidebar-primary" />
                      )}
                    </>
                  )}
                </Link>
              );

              return (
                <li key={item.name}>
                  {collapsed ? (
                    <Tooltip>
                      <TooltipTrigger asChild>{linkContent}</TooltipTrigger>
                      <TooltipContent side="right">
                        {orgAlias(currentOrg, item.name)}
                      </TooltipContent>
                    </Tooltip>
                  ) : (
                    linkContent
                  )}
                </li>
              );
            })}
          </ul>

          {/* Favorites — shown above Workspace so starred pages surface at
              the top of the left rail, same as Notion's sidebar. */}
          {hasWorkspace && !collapsed && favoritePages.length > 0 && (
            <FavoritesSection
              pages={favoritePages}
              orgSlug={orgSlug || ""}
              pathname={pathname}
            />
          )}

          {/* Workspace section with teamspace tabs */}
          {hasWorkspace && (
            <>
              {!collapsed && (
                <TeamspaceTabs
                  teamspaces={teamspaces}
                  workspacePages={workspacePages}
                  orgSlug={orgSlug || ""}
                  collapsed={collapsed}
                  pathname={pathname}
                  currentUser={user ? { id: user.id, role: user.role } : null}
                  sharedPages={sharedPages}
                />
              )}
              {/* Fallback: collapsed mode */}
              {collapsed && workspacePages.length > 0 && (
                <>
                  <Separator className="bg-sidebar-border my-2" />
                  <WorkspaceTree
                    pages={workspacePages}
                    orgSlug={orgSlug || ""}
                    collapsed={collapsed}
                    pathname={pathname}
                    teamspaces={teamspaces}
                    currentUser={user ? { id: user.id, role: user.role } : null}
                  />
                </>
              )}
            </>
          )}
          {/* Row subpages - shows child pages when on a database_row page */}
          {hasWorkspace && !collapsed && (
            <RowSubpages orgSlug={orgSlug || ""} pathname={pathname} />
          )}

          {/* Favorites — full list of starred pages, mirrors the strip on
              the workspace dashboard but as a dedicated route. */}
          {hasWorkspace && !collapsed && (
            <div className="mt-3 px-2">
              <Link
                href={getHref("/workspace/favorites")}
                className={cn(
                  "flex items-center gap-2 rounded-md px-2 py-1.5 text-xs transition-colors",
                  isActive("/workspace/favorites")
                    ? "bg-sidebar-accent text-sidebar-foreground font-medium"
                    : "text-sidebar-foreground/60 hover:text-sidebar-foreground hover:bg-sidebar-accent/50",
                )}
              >
                <Star className="h-3.5 w-3.5 shrink-0" />
                <span>Favorites</span>
              </Link>
            </div>
          )}

          {/* Templates — reusable page scaffolds for every database in
              the workspace. Was URL-only (/workspace/templates) before;
              users couldn't reach the manager without typing the route. */}
          {hasWorkspace && !collapsed && (
            <div className="mt-1 px-2">
              <Link
                href={getHref("/workspace/templates")}
                className={cn(
                  "flex items-center gap-2 rounded-md px-2 py-1.5 text-xs transition-colors",
                  isActive("/workspace/templates")
                    ? "bg-sidebar-accent text-sidebar-foreground font-medium"
                    : "text-sidebar-foreground/60 hover:text-sidebar-foreground hover:bg-sidebar-accent/50",
                )}
              >
                <LayoutTemplate className="h-3.5 w-3.5 shrink-0" />
                <span>Templates</span>
              </Link>
            </div>
          )}

          {/* Trash — deleted pages go here, restore or purge permanently. */}
          {hasWorkspace && !collapsed && (
            <div className="mt-1 px-2">
              <Link
                href={getHref("/workspace/trash")}
                className={cn(
                  "flex items-center gap-2 rounded-md px-2 py-1.5 text-xs transition-colors",
                  isActive("/workspace/trash")
                    ? "bg-sidebar-accent text-sidebar-foreground font-medium"
                    : "text-sidebar-foreground/60 hover:text-sidebar-foreground hover:bg-sidebar-accent/50",
                )}
              >
                <Trash2 className="h-3.5 w-3.5 shrink-0" />
                <span>Trash</span>
              </Link>
            </div>
          )}
        </nav>

        <Separator className="bg-sidebar-border" />

        {/* Bottom Navigation */}
        <div className="px-2 py-4">
          <ul className="space-y-1">
            {/* My Profile - visible to members only */}
            {user?.role !== "org_owner" && user?.id && (
              <li>
                <Link
                  href={getHref(`/settings/people/${user.id}`)}
                  className={cn(
                    "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
                    isActive(`/settings/people/${user.id}`)
                      ? "bg-sidebar-accent text-sidebar-foreground font-medium"
                      : "text-sidebar-foreground/70 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground",
                  )}
                >
                  <User className="h-4 w-4" />
                  {!collapsed && <span>My Profile</span>}
                </Link>
              </li>
            )}

            {/* Integrations - visible to all members for API key management */}
            {user?.role !== "org_owner" && (
              <li>
                <Link
                  href={getHref("/settings/integrations")}
                  className={cn(
                    "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
                    isActive("/settings/integrations")
                      ? "bg-sidebar-accent text-sidebar-foreground font-medium"
                      : "text-sidebar-foreground/70 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground",
                  )}
                >
                  <Bot className="h-4 w-4" />
                  {!collapsed && <span>Integrations</span>}
                </Link>
              </li>
            )}

            {/* Migration tracker — gated by email so the eng owner sees
                it regardless of role. Members otherwise can't see the
                Settings dropdown that hosts this link. */}
            {user?.role !== "org_owner" &&
              user?.email === MIGRATION_TRACKER_EMAIL && (
                <li>
                  <Link
                    href={getHref("/settings/migration")}
                    className={cn(
                      "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
                      isActive("/settings/migration")
                        ? "bg-sidebar-accent text-sidebar-foreground font-medium"
                        : "text-sidebar-foreground/70 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground",
                    )}
                  >
                    <TrendingUp className="h-4 w-4" />
                    {!collapsed && <span>Migration</span>}
                  </Link>
                </li>
              )}

            {/* Settings - Only visible to org owners */}
            {user?.role === "org_owner" &&
              (collapsed ? (
                <>
                  {settingsNavigation
                    .filter(
                      (item) =>
                        !item.restrictedEmail ||
                        user?.email === item.restrictedEmail,
                    )
                    .map((item) => {
                      const active = isActive(item.path);
                      return (
                        <li key={item.name}>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Link
                                href={getHref(item.path)}
                                className={cn(
                                  "flex items-center justify-center rounded-lg px-2 py-2 text-sm transition-colors",
                                  active
                                    ? "bg-sidebar-accent text-sidebar-primary font-medium"
                                    : "text-sidebar-foreground/70 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground",
                                )}
                              >
                                <item.icon className="h-4 w-4" />
                              </Link>
                            </TooltipTrigger>
                            <TooltipContent side="right">
                              {item.name}
                            </TooltipContent>
                          </Tooltip>
                        </li>
                      );
                    })}
                </>
              ) : (
                <li>
                  <Collapsible
                    open={settingsExpanded}
                    onOpenChange={setSettingsExpanded}
                  >
                    <CollapsibleTrigger asChild>
                      <button
                        className={cn(
                          "flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
                          isSettingsPath
                            ? "bg-sidebar-accent/50 text-sidebar-foreground font-medium"
                            : "text-sidebar-foreground/70 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground",
                        )}
                      >
                        <ChevronRight
                          className={cn(
                            "h-4 w-4 transition-transform",
                            settingsExpanded && "rotate-90",
                          )}
                        />
                        <Settings className="h-4 w-4" />
                        <span className="flex-1 text-left">Settings</span>
                        {isSettingsPath && (
                          <span className="h-1.5 w-1.5 rounded-full bg-sidebar-primary" />
                        )}
                      </button>
                    </CollapsibleTrigger>
                    <CollapsibleContent>
                      <ul className="ml-6 mt-1 space-y-1">
                        {settingsNavigation
                          .filter(
                            (item) =>
                              !item.restrictedEmail ||
                              user?.email === item.restrictedEmail,
                          )
                          .map((item) => {
                            const active = isActive(item.path);
                            return (
                              <li key={item.name}>
                                <Link
                                  href={getHref(item.path)}
                                  className={cn(
                                    "flex items-center gap-3 rounded-lg px-3 py-1.5 text-sm transition-colors",
                                    active
                                      ? "bg-sidebar-accent text-sidebar-primary font-medium"
                                      : "text-sidebar-foreground/70 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground",
                                  )}
                                >
                                  <item.icon className="h-4 w-4" />
                                  <span>{item.name}</span>
                                </Link>
                              </li>
                            );
                          })}
                      </ul>
                    </CollapsibleContent>
                  </Collapsible>
                </li>
              ))}

            {/* Notifications - visible to all users */}
            <li>
              {collapsed ? (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Link
                      href={getHref("/notifications")}
                      className={cn(
                        "flex items-center justify-center rounded-lg px-2 py-2 text-sm transition-colors",
                        isActive("/notifications")
                          ? "bg-sidebar-accent text-sidebar-primary font-medium"
                          : "text-sidebar-foreground/70 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground",
                      )}
                    >
                      <Bell className="h-4 w-4" />
                    </Link>
                  </TooltipTrigger>
                  <TooltipContent side="right">Notifications</TooltipContent>
                </Tooltip>
              ) : (
                <Link
                  href={getHref("/notifications")}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
                    isActive("/notifications")
                      ? "bg-sidebar-accent text-sidebar-primary font-medium"
                      : "text-sidebar-foreground/70 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground",
                  )}
                >
                  <Bell className="h-4 w-4" />
                  <span>Notifications</span>
                </Link>
              )}
            </li>

            {/* Logout */}
            <li>
              {collapsed ? (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      onClick={handleSignOut}
                      className="flex w-full items-center justify-center rounded-lg px-2 py-2 text-sm text-sidebar-foreground/70 transition-colors hover:bg-sidebar-accent/50 hover:text-sidebar-foreground"
                    >
                      <LogOut className="h-4 w-4" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="right">Logout</TooltipContent>
                </Tooltip>
              ) : (
                <button
                  onClick={handleSignOut}
                  className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-sidebar-foreground/70 transition-colors hover:bg-sidebar-accent/50 hover:text-sidebar-foreground"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Logout</span>
                </button>
              )}
            </li>

            {/* Collapse Toggle */}
            <li>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    onClick={toggleCollapsed}
                    className={cn(
                      "flex w-full items-center rounded-lg px-3 py-2 text-sm text-sidebar-foreground/70 transition-colors hover:bg-sidebar-accent/50 hover:text-sidebar-foreground",
                      collapsed ? "justify-center px-2" : "gap-3",
                    )}
                  >
                    {collapsed ? (
                      <PanelLeft className="h-4 w-4" />
                    ) : (
                      <>
                        <PanelLeftClose className="h-4 w-4" />
                        <span>Collapse</span>
                      </>
                    )}
                  </button>
                </TooltipTrigger>
                <TooltipContent side="right">
                  {collapsed ? "Expand sidebar" : "Collapse sidebar"}
                </TooltipContent>
              </Tooltip>
            </li>
          </ul>
        </div>
      </div>
    </TooltipProvider>
    </ActiveAncestorContext.Provider>
  );
}

// ============================================================
// Teamspace Tabs Component
// ============================================================

function TeamspaceTabs({
  teamspaces,
  workspacePages,
  orgSlug,
  collapsed,
  pathname,
  currentUser,
  sharedPages = [],
}: {
  teamspaces: WorkspaceTeamspace[];
  workspacePages: WorkspacePage[];
  orgSlug: string;
  collapsed: boolean;
  pathname: string;
  currentUser?: { id: string; role: string } | null;
  // Pages reachable via explicit page_permissions grants. Populated
  // by the parent Sidebar via getSharedWithMePages. Defaulted to []
  // so the Shared-with-me section quietly hides when the prop is
  // omitted (older parent calls, or before the bg fetch resolves).
  sharedPages?: Array<{
    id: string;
    title: string;
    icon: string | null;
    page_type: string;
    parent_id: string | null;
  }>;
}) {
  const router = useRouter();
  const [activeId, setActiveId] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [templatePickerOpen, setTemplatePickerOpen] = useState(false);
  const [newPageDialogOpen, setNewPageDialogOpen] = useState(false);
  const [importMarkdownOpen, setImportMarkdownOpen] = useState(false);

  // The "Private" section uses a sentinel id so it shares the same
  // single-open accordion behaviour as real teamspaces — activating it
  // just means "is the Private section expanded?".
  const PRIVATE_ID = "__private__";
  const SHARED_ID = "__shared__";
  const [privateNewPageOpen, setPrivateNewPageOpen] = useState(false);

  // Pages with no teamspace live in the creator's Private section.
  // Owners see everyone's (admin override); members only see their own.
  // The server-side ACL in canAccessTeamspaceForPage enforces the same
  // rule on direct URL access — this filter just keeps the sidebar
  // honest so other people's private titles don't leak in the rail.
  const privatePages = workspacePages.filter((p) => {
    if (p.teamspace_id) return false;
    if (!currentUser) return false;
    if (currentUser.role === "org_owner") return true;
    return p.created_by === currentUser.id;
  });

  const handleRename = async (tsId: string) => {
    if (!editName.trim()) {
      setEditingId(null);
      return;
    }
    await updateTeamspace(tsId, { name: editName.trim() });
    setEditingId(null);
    broadcastWorkspaceTreeChanged();
    router.refresh();
  };

  return (
    <div>
      {/* Header with + button */}
      <div className="mt-4 mb-1 px-3 flex items-center justify-between h-5">
        <Link
          href={`/org/${orgSlug}/workspace`}
          className="inline-flex items-center text-[11px] font-medium uppercase tracking-wider leading-none text-sidebar-foreground/40 hover:text-sidebar-foreground/70 transition-colors"
        >
          Workspace
        </Link>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="h-5 w-5 flex items-center justify-center rounded text-sidebar-foreground/40 hover:text-sidebar-foreground hover:bg-sidebar-accent/50 transition-colors">
              <Plus className="h-3.5 w-3.5" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuItem onClick={() => setNewPageDialogOpen(true)}>
              <FilePlus className="h-4 w-4 mr-2" />
              New Page
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={async () => {
                const db = await createDatabase(
                  null,
                  "Untitled Database",
                  undefined,
                  activeId || undefined,
                );
                if (db) {
                  // Navigate only — createDatabase already called
                  // revalidatePath. router.refresh() here races with
                  // push and can 404 the new route on first load, or
                  // (rarer) snap the user back to the previous page
                  // after a 2-3s flicker. Use revalidatePath in the
                  // server action for cache busting; client-side
                  // refresh has to wait for a safer trigger.
                  router.push(workspacePageHref(orgSlug, db));
                } else {
                  alert(
                    "Could not create the database. Check the browser console for details.",
                  );
                }
              }}
            >
              <DatabaseZap className="h-4 w-4 mr-2" />
              New Database
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setTemplatePickerOpen(true)}>
              <LayoutTemplate className="h-4 w-4 mr-2" />
              Start from template
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                router.push(`/org/${orgSlug}/workspace/templates`);
              }}
            >
              <LayoutTemplate className="h-4 w-4 mr-2" />
              Manage templates
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setImportMarkdownOpen(true)}>
              <FileText className="h-4 w-4 mr-2" />
              Import markdown
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={async () => {
                const ts = await createTeamspace("New Teamspace");
                if (ts) {
                  setActiveId(ts.id);
                  setEditingId(ts.id);
                  setEditName(ts.name);
                  broadcastWorkspaceTreeChanged();
                  router.refresh();
                }
              }}
            >
              <Plus className="h-4 w-4 mr-2" />
              New Teamspace
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Teamspace accordion list */}
      {teamspaces.map((ts) => {
        const isOpen = activeId === ts.id;
        const tsPages = workspacePages.filter((p) => p.teamspace_id === ts.id);

        return (
          <div key={ts.id}>
            {editingId === ts.id ? (
              <div className="px-2 mb-0.5">
                <input
                  autoFocus
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  onBlur={() => handleRename(ts.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleRename(ts.id);
                    if (e.key === "Escape") setEditingId(null);
                  }}
                  className="w-full px-2 py-1 rounded-md text-xs font-medium bg-sidebar-accent text-sidebar-foreground border border-sidebar-foreground/20 outline-none"
                />
              </div>
            ) : (
              <div className="flex items-center group/ts">
                <button
                  onClick={() => {
                    const newId = isOpen ? "" : ts.id;
                    setActiveId(newId);
                    if (newId) {
                      router.push(`/org/${orgSlug}/workspace?ts=${ts.id}`);
                    }
                  }}
                  className="flex-1 flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium transition-colors text-left text-sidebar-foreground/70 hover:text-sidebar-foreground hover:bg-sidebar-accent/50 min-w-0"
                >
                  <ChevronRight
                    className={`h-3 w-3 shrink-0 transition-transform ${isOpen ? "rotate-90" : ""}`}
                  />
                  <FolderOpen className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  <span className="truncate">{ts.name}</span>
                </button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      onClick={(e) => e.stopPropagation()}
                      className="mr-1 h-5 w-5 flex items-center justify-center rounded opacity-0 group-hover/ts:opacity-100 text-sidebar-foreground/40 hover:text-sidebar-foreground hover:bg-sidebar-accent/70 transition-all shrink-0"
                    >
                      <MoreHorizontal className="h-3.5 w-3.5" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-44">
                    <DropdownMenuItem
                      onClick={() => {
                        setEditingId(ts.id);
                        setEditName(ts.name);
                      }}
                    >
                      <Pencil className="h-4 w-4 mr-2" />
                      Rename
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      className="text-destructive focus:text-destructive"
                      onClick={async () => {
                        if (
                          !confirm(
                            `Delete "${ts.name}"? Its pages will be moved to Private.`,
                          )
                        )
                          return;
                        await deleteTeamspace(ts.id);
                        if (activeId === ts.id) setActiveId("");
                        broadcastWorkspaceTreeChanged();
                        router.refresh();
                      }}
                    >
                      <Trash2 className="h-4 w-4 mr-2" />
                      Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            )}

            {isOpen &&
              (tsPages.length > 0 ? (
                <WorkspaceTree
                  pages={tsPages}
                  orgSlug={orgSlug}
                  collapsed={collapsed}
                  pathname={pathname}
                  teamspaces={teamspaces}
                  currentUser={currentUser}
                />
              ) : (
                <p className="px-6 py-1 text-[11px] text-sidebar-foreground/30">
                  No pages yet
                </p>
              ))}
          </div>
        );
      })}
      {/* Shared with me — pages reachable only via explicit
          page_permissions grants (Notion's "Shared" section). Hidden
          when empty so it doesn't add noise for users who haven't
          been shared anything. Org_owners always see this empty
          because they reach every page via the teamspace tree. */}
      {currentUser && sharedPages.length > 0 && (
        <div>
          <div className="flex items-center justify-between group">
            <button
              onClick={() =>
                setActiveId(activeId === SHARED_ID ? "" : SHARED_ID)
              }
              className="flex-1 flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium transition-colors text-left text-sidebar-foreground/70 hover:text-sidebar-foreground hover:bg-sidebar-accent/50"
            >
              <ChevronRight
                className={`h-3 w-3 shrink-0 transition-transform ${activeId === SHARED_ID ? "rotate-90" : ""}`}
              />
              <Share2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <span className="truncate">Shared with me</span>
              <span className="ml-1 text-[10px] text-sidebar-foreground/40">
                {sharedPages.length}
              </span>
            </button>
          </div>
          {activeId === SHARED_ID && (
            <div className="space-y-0.5">
              {sharedPages.map((p) => (
                <PrefetchLink
                  key={p.id}
                  pageId={p.id}
                  href={workspacePageHref(orgSlug, p)}
                  className={cn(
                    "flex items-center gap-1.5 px-6 py-1 text-sm transition-colors hover:bg-sidebar-accent/50",
                    pathname.includes(p.id)
                      ? "bg-sidebar-accent text-sidebar-foreground"
                      : "text-sidebar-foreground/80",
                  )}
                >
                  {p.icon ? (
                    <span className="w-4 shrink-0 inline-flex items-center justify-center">
                      <RenderStoredIcon value={p.icon} size={14} />
                    </span>
                  ) : p.page_type === "database" ? (
                    <Database className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  ) : (
                    <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  )}
                  <span className="truncate">{p.title || "Untitled"}</span>
                </PrefetchLink>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Private section — pages with no teamspace, scoped to current user.
          Server-side ACL (canAccessTeamspaceForPage) enforces the same
          scope on direct URL access; this branch is the matching UI. */}
      {currentUser && (
        <div>
          <div className="flex items-center justify-between group">
            <button
              onClick={() =>
                setActiveId(activeId === PRIVATE_ID ? "" : PRIVATE_ID)
              }
              className="flex-1 flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium transition-colors text-left text-sidebar-foreground/70 hover:text-sidebar-foreground hover:bg-sidebar-accent/50"
            >
              <ChevronRight
                className={`h-3 w-3 shrink-0 transition-transform ${activeId === PRIVATE_ID ? "rotate-90" : ""}`}
              />
              <FolderOpen className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <span className="truncate">Private</span>
            </button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  onClick={(e) => e.stopPropagation()}
                  className="opacity-0 group-hover:opacity-100 h-5 w-5 mr-2 flex items-center justify-center rounded text-sidebar-foreground/40 hover:text-sidebar-foreground hover:bg-sidebar-accent/50 transition-colors"
                  aria-label="New private page or database"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuItem
                  onClick={() => {
                    setActiveId(PRIVATE_ID);
                    setPrivateNewPageOpen(true);
                  }}
                >
                  <FilePlus className="h-4 w-4 mr-2" />
                  New Page
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={async () => {
                    setActiveId(PRIVATE_ID);
                    // teamspaceId omitted → row lands at NULL, which the
                    // ACL now treats as creator-private.
                    const db = await createDatabase(null, "Untitled Database");
                    if (db) {
                      // Navigate only — refresh-after-push races with the
                      // in-flight navigation (see main "New Database" path
                      // above). revalidatePath in createDatabase handles
                      // server-side cache invalidation.
                      router.push(workspacePageHref(orgSlug, db));
                    } else {
                      alert(
                        "Could not create the database. Check the browser console for details.",
                      );
                    }
                  }}
                >
                  <DatabaseZap className="h-4 w-4 mr-2" />
                  New Database
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          {activeId === PRIVATE_ID &&
            (privatePages.length > 0 ? (
              <WorkspaceTree
                pages={privatePages}
                orgSlug={orgSlug}
                collapsed={collapsed}
                pathname={pathname}
                teamspaces={teamspaces}
                currentUser={currentUser}
              />
            ) : (
              <p className="px-6 py-1 text-[11px] text-sidebar-foreground/30">
                No private pages yet
              </p>
            ))}
        </div>
      )}
      <NewFromTemplatePicker
        open={templatePickerOpen}
        onOpenChange={setTemplatePickerOpen}
        orgSlug={orgSlug}
      />
      <NewPageDialog
        open={newPageDialogOpen}
        onOpenChange={setNewPageDialogOpen}
        parentId={null}
        teamspaceId={activeId === PRIVATE_ID ? null : activeId || null}
        orgSlug={orgSlug}
      />
      <NewPageDialog
        open={privateNewPageOpen}
        onOpenChange={setPrivateNewPageOpen}
        parentId={null}
        teamspaceId={null}
        orgSlug={orgSlug}
      />
      <ImportMarkdownDialog
        open={importMarkdownOpen}
        onOpenChange={setImportMarkdownOpen}
        parentId={null}
        teamspaceId={
          activeId && activeId !== PRIVATE_ID && activeId !== SHARED_ID
            ? activeId
            : null
        }
      />
    </div>
  );
}

// ============================================================
// Workspace Tree Component
// ============================================================

function WorkspaceTree({
  pages,
  orgSlug,
  collapsed,
  pathname,
  teamspaces,
  currentUser,
}: {
  pages: WorkspacePage[];
  orgSlug: string;
  collapsed: boolean;
  pathname: string;
  teamspaces?: WorkspaceTeamspace[];
  currentUser?: { id: string; role: string } | null;
}) {
  const router = useRouter();
  // 8-pixel activation distance keeps short clicks alive — without
  // it, every PrefetchLink click in the tree was getting hijacked
  // by the drag sensor and the page wouldn't open.
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
  );

  // Reparent on drop. active.id = dragged page id, over.id = target
  // (either another page id, or the sentinel "__root__" for top-level
  // drops). Cross-self / self-child drops are rejected at the action
  // level via cycle detection, so we just fire-and-forget.
  const onDragEnd = (e: DragEndEvent) => {
    const draggedId = String(e.active?.id ?? "");
    const overId = e.over?.id ? String(e.over.id) : null;
    if (!draggedId || !overId) return;
    if (draggedId === overId) return;
    // "__root__" is the catch-all drop zone wrapping the tree —
    // dropping there means "make this top-level under the current
    // teamspace" (parent_id = null).
    const newParentId = overId === "__root__" ? null : overId;
    void movePage(draggedId, newParentId).then((ok) => {
      if (ok) {
        broadcastWorkspaceTreeChanged();
        router.refresh();
      }
    });
  };

  return (
    <DndContext sensors={sensors} onDragEnd={onDragEnd}>
      <ul className="space-y-0.5">
        {pages.map((page) => (
          <WorkspaceTreeItem
            key={page.id}
            page={page}
            orgSlug={orgSlug}
            collapsed={collapsed}
            pathname={pathname}
            depth={0}
            teamspaces={teamspaces}
            currentUser={currentUser}
          />
        ))}
      </ul>
    </DndContext>
  );
}

function WorkspaceTreeItem({
  page,
  orgSlug,
  collapsed,
  pathname,
  depth,
  teamspaces,
  currentUser,
}: {
  page: WorkspacePage;
  orgSlug: string;
  collapsed: boolean;
  pathname: string;
  depth: number;
  teamspaces?: WorkspaceTeamspace[];
  currentUser?: { id: string; role: string } | null;
}) {
  const router = useRouter();
  const [children, setChildren] = useState<WorkspacePage[]>([]);
  const [childrenLoaded, setChildrenLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  // Optimistic archive: removes the row + its descendants from the
  // sidebar tree the same tick the user clicks delete. Server archive
  // + router.refresh runs in the background; if either fails we
  // unset and the row pops back in. Without this the row stayed
  // visible (often dimmed by the pending transition) for the full
  // server roundtrip + revalidation, which read as "delete didn't
  // do anything" — the same UX gap the comment / new-row optimistic
  // changes addressed elsewhere.
  const [optimisticallyArchived, setOptimisticallyArchived] = useState(false);
  const href = workspacePageHref(orgSlug, page);
  // Active when the URL segment (pretty slug or raw UUID) ends with this
  // page's compact UUID — keeps active state correct across both URL formats.
  const pageIdCompact = page.id.replace(/-/g, "");
  const active =
    pathname === href ||
    pathname.startsWith(href + "/") ||
    pathname.includes(page.id) ||
    pathname.includes(pageIdCompact);
  // Pre-expand when the active page is a descendant of THIS row — the
  // sidebar provider seeds the set from getPageAncestorsForCurrentUser
  // on every navigation, so an "Add subpage" gesture (or any other
  // navigation deep into the tree) reveals the chain instead of
  // leaving the new page hidden behind a collapsed parent.
  const activeAncestorIds = useContext(ActiveAncestorContext);
  const shouldPreExpand = activeAncestorIds.has(page.id);
  const [expanded, setExpanded] = useState(active || shouldPreExpand);
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState(page.title);
  const [newPageDialogOpen, setNewPageDialogOpen] = useState(false);

  // Stale-while-revalidate children loader. Without this every chevron
  // expand cost a full server round-trip — the spinner sat for 100-300ms
  // before the indented child rows appeared, even on a folder the user
  // had expanded a minute ago. Now we read IDB first (instant), then
  // refresh from the server in the background and reconcile.
  const loadChildren = async () => {
    let cachedHit = false;
    const cacheEnv = await cacheGet<WorkspacePage[]>(
      cacheKeys.children(page.id),
    );
    if (cacheEnv?.data) {
      setChildren(cacheEnv.data);
      setChildrenLoaded(true);
      cachedHit = true;
    } else {
      setLoading(true);
    }
    try {
      const kids = await getWorkspaceChildren(page.id);
      setChildren(kids);
      setChildrenLoaded(true);
      void cacheSet(cacheKeys.children(page.id), kids);
    } finally {
      if (!cachedHit) setLoading(false);
    }
  };

  // Auto-load children when active page is auto-expanded
  useEffect(() => {
    if (active && !childrenLoaded) {
      void loadChildren();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, childrenLoaded, page.id]);

  // Ancestor-chain reveal: when the active page lives somewhere below
  // this row, open this row and load its kids so the descendant trail
  // becomes visible. Deps include shouldPreExpand only — once children
  // have been loaded the user's subsequent manual collapse won't be
  // overridden on the same navigation. A new navigation flips
  // shouldPreExpand off-then-on and re-runs the reveal as expected.
  const preExpandFiredRef = useRef(false);
  useEffect(() => {
    if (!shouldPreExpand) {
      preExpandFiredRef.current = false;
      return;
    }
    if (preExpandFiredRef.current) return;
    preExpandFiredRef.current = true;
    setExpanded(true);
    if (!childrenLoaded) void loadChildren();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shouldPreExpand]);

  const handleExpand = async () => {
    if (!expanded && !childrenLoaded) {
      await loadChildren();
    }
    setExpanded(!expanded);
  };

  // dnd-kit: both a drag source (this page can be moved) and a drop
  // target (another page can be dropped onto this to reparent under
  // it). Using useDraggable + useDroppable separately (instead of
  // useSortable) because we don't want sibling-reorder behaviour
  // here — drop = reparent under the target, period.
  const {
    attributes: dragAttrs,
    listeners: dragListeners,
    setNodeRef: setDragRef,
    isDragging,
  } = useDraggable({ id: page.id });
  const { setNodeRef: setDropRef, isOver } = useDroppable({ id: page.id });
  // Compose drag + drop refs onto the same DOM node.
  const setRowRef = (node: HTMLElement | null) => {
    setDragRef(node);
    setDropRef(node);
  };

  const IconComponent = page.page_type === "database" ? Database : FileText;
  const pageIcon = (
    <IconComponent className="h-4 w-4 shrink-0 text-muted-foreground" />
  );

  const handleRename = async () => {
    if (renameValue.trim() && renameValue !== page.title) {
      const { updatePageTitle } = await import("@/lib/actions/workspace");
      await updatePageTitle(page.id, renameValue.trim());
      broadcastWorkspaceTreeChanged();
      router.refresh();
    }
    setIsRenaming(false);
  };

  const contextMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          className="h-5 w-5 flex items-center justify-center rounded text-sidebar-foreground/40 hover:text-sidebar-foreground hover:bg-sidebar-accent/50 transition-colors opacity-0 group-hover/tree:opacity-100"
          onClick={(e) => e.preventDefault()}
        >
          <MoreHorizontal className="h-3.5 w-3.5" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuItem
          onClick={() => {
            setIsRenaming(true);
            setRenameValue(page.title);
          }}
        >
          <Pencil className="h-4 w-4 mr-2" />
          Rename
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => setNewPageDialogOpen(true)}>
          <FilePlus className="h-4 w-4 mr-2" />
          Add subpage
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={async () => {
            const db = await createDatabase(page.id, "Untitled Database");
            if (db) {
              // Navigate only — refresh-after-push races with the in-
              // flight navigation. revalidatePath in createDatabase
              // handles server-side cache invalidation.
              router.push(workspacePageHref(orgSlug, db));
            }
          }}
        >
          <DatabaseZap className="h-4 w-4 mr-2" />
          Add inline database
        </DropdownMenuItem>
        {/* Promote a private top-level page into a shared teamspace.
            Org_owner-only — moving flips the page from creator-only
            visibility to all team members of the target teamspace. */}
        {!page.teamspace_id &&
          !page.parent_id &&
          currentUser?.role === "org_owner" &&
          teamspaces &&
          teamspaces.length > 0 && (
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <FolderInput className="h-4 w-4 mr-2" />
                Move to teamspace
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="w-52">
                {teamspaces.map((ts) => (
                  <DropdownMenuItem
                    key={ts.id}
                    onClick={async () => {
                      const ok = await movePageToTeamspace(page.id, ts.id);
                      if (ok) {
                        broadcastWorkspaceTreeChanged();
                        router.refresh();
                      }
                    }}
                  >
                    <FolderOpen className="h-4 w-4 mr-2" />
                    {ts.name}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          className="text-destructive focus:text-destructive"
          onClick={async () => {
            setOptimisticallyArchived(true);
            const ok = await archivePage(page.id);
            if (ok) {
              broadcastWorkspaceTreeChanged();
              router.refresh();
            } else {
              setOptimisticallyArchived(false);
            }
          }}
        >
          <Trash2 className="h-4 w-4 mr-2" />
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const linkContent = (
    <div className="flex items-center gap-2 flex-1 min-w-0">
      {!collapsed && (
        <button
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            handleExpand();
          }}
          className="p-0.5 hover:bg-sidebar-accent rounded"
        >
          {loading ? (
            <div className="h-3 w-3 animate-spin rounded-full border border-muted-foreground/30 border-t-muted-foreground" />
          ) : (
            <ChevronRight
              className={cn(
                "h-3 w-3 transition-transform",
                expanded && "rotate-90",
              )}
            />
          )}
        </button>
      )}
      {pageIcon}
      {!collapsed && (
        <span className="flex-1 truncate text-sm">{page.title}</span>
      )}
    </div>
  );

  // Hidden until either router.refresh() removes it for real (success
  // case) or the optimistic-archive flag flips back (server failure).
  if (optimisticallyArchived) return null;

  return (
    <li>
      {collapsed ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <Link
              href={href}
              className={cn(
                "flex items-center justify-center rounded-lg px-2 py-1.5 text-sm transition-colors",
                active
                  ? "bg-sidebar-accent text-sidebar-primary font-medium"
                  : "text-sidebar-foreground/70 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground",
              )}
            >
              {pageIcon}
            </Link>
          </TooltipTrigger>
          <TooltipContent side="right">{page.title}</TooltipContent>
        </Tooltip>
      ) : (
        <>
          {isRenaming ? (
            <div
              className="px-3 py-1"
              style={{ paddingLeft: `${12 + depth * 16}px` }}
            >
              <input
                autoFocus
                className="w-full text-sm bg-sidebar-accent rounded px-2 py-1 outline-none"
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                onBlur={handleRename}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleRename();
                  if (e.key === "Escape") setIsRenaming(false);
                }}
              />
            </div>
          ) : (
            <div
              ref={setRowRef}
              {...dragAttrs}
              {...dragListeners}
              className={cn(
                "group/tree flex items-center rounded-lg px-3 py-1.5 text-sm transition-colors",
                active
                  ? "bg-sidebar-accent text-sidebar-primary font-medium"
                  : "text-sidebar-foreground/70 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground",
                isDragging && "opacity-50",
                isOver &&
                  "outline outline-2 outline-sidebar-primary outline-offset-[-2px]",
              )}
              style={{ paddingLeft: `${12 + depth * 16}px` }}
            >
              <PrefetchLink
                href={href}
                className="flex-1 min-w-0"
                pageId={page.id}
                pageMetaPreload={page}
              >
                {linkContent}
              </PrefetchLink>
              {contextMenu}
            </div>
          )}
          {expanded && children.length > 0 && (
            <ul className="space-y-0.5">
              {children.map((child) => (
                <WorkspaceTreeItem
                  key={child.id}
                  page={child}
                  orgSlug={orgSlug}
                  collapsed={collapsed}
                  pathname={pathname}
                  depth={depth + 1}
                  teamspaces={teamspaces}
                  currentUser={currentUser}
                />
              ))}
            </ul>
          )}
          {expanded && page.page_type === "database" && childrenLoaded && (
            <DatabaseTemplatesList databaseId={page.id} depth={depth + 1} />
          )}
        </>
      )}
      <NewPageDialog
        open={newPageDialogOpen}
        onOpenChange={setNewPageDialogOpen}
        parentId={page.id}
        orgSlug={orgSlug}
      />
    </li>
  );
}

function RowSubpages({
  orgSlug,
  pathname,
}: {
  orgSlug: string;
  pathname: string;
}) {
  const [subpages, setSubpages] = useState<WorkspacePage[]>([]);
  const [rowTitle, setRowTitle] = useState("");

  // The path segment is the Notion-style slug (e.g. `untitled-<32hex>`),
  // not a bare UUID. Sending the raw segment to getWorkspacePage made the
  // Supabase id= filter throw 22P02 ("invalid input syntax for type uuid")
  // — every new-page navigation triggered a NON-RETRYABLE error in the
  // page route's retry loop and the user saw 404. Resolve to a UUID here.
  const match = pathname.match(/\/workspace\/([^/]+)$/);
  const pageId = match ? resolvePageId(match[1]) : null;

  useEffect(() => {
    if (!pageId) {
      setSubpages([]);
      return;
    }

    (async () => {
      const { getWorkspacePage, getWorkspaceChildren: getChildren } =
        await import("@/lib/actions/workspace");
      const page = await getWorkspacePage(pageId);
      if (!page || page.page_type !== "database_row") {
        setSubpages([]);
        return;
      }
      setRowTitle(page.title || "Untitled");
      const kids = await getChildren(pageId);
      setSubpages(kids);
    })();
  }, [pageId]);

  if (subpages.length === 0) return null;

  return (
    <>
      <Separator className="bg-sidebar-border my-2" />
      <div className="px-3 mb-1">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-sidebar-foreground/40">
          {rowTitle}
        </span>
      </div>
      <ul className="space-y-0.5 px-2">
        {subpages.map((sub) => {
          const href = workspacePageHref(orgSlug, sub);
          const isActive = pathname === href || pathname.includes(sub.id);
          return (
            <li key={sub.id}>
              <PrefetchLink
                href={href}
                pageId={sub.id}
                pageMetaPreload={sub}
                className={cn(
                  "flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm transition-colors",
                  isActive
                    ? "bg-sidebar-accent text-sidebar-primary font-medium"
                    : "text-sidebar-foreground/70 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground",
                )}
              >
                <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="truncate">{sub.title}</span>
              </PrefetchLink>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function DatabaseTemplatesList({
  databaseId,
  depth,
}: {
  databaseId: string;
  depth: number;
}) {
  const [templates, setTemplates] = useState<
    { id: string; name: string; icon: string | null; is_default: boolean }[]
  >([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    (async () => {
      const { getDatabaseTemplates } = await import("@/lib/actions/workspace");
      const data = await getDatabaseTemplates(databaseId);
      setTemplates(data);
      setLoaded(true);
    })();
  }, [databaseId]);

  if (!loaded || templates.length === 0) return null;

  return (
    <div className="py-1" style={{ paddingLeft: `${12 + depth * 16}px` }}>
      <div className="flex items-center gap-1.5 text-[11px] font-medium text-sidebar-foreground/40 uppercase tracking-wide mb-1">
        <LayoutTemplate className="h-3 w-3" />
        Templates
      </div>
      {templates.map((t) => (
        <div
          key={t.id}
          className="flex items-center gap-2 text-xs text-sidebar-foreground/50 py-0.5 pl-2"
        >
          <span className="shrink-0 w-3.5 text-center text-[11px]">
            {t.icon || "📄"}
          </span>
          <span className="truncate">{t.name}</span>
          {t.is_default && (
            <span className="text-[9px] text-sidebar-foreground/30 ml-auto pr-2">
              default
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

// Collapsible list of the viewer's starred workspace pages. Sits above
// the teamspace list so favourites are the first thing a user sees.
function FavoritesSection({
  pages,
  orgSlug,
  pathname,
}: {
  pages: WorkspacePage[];
  orgSlug: string;
  pathname: string;
}) {
  const [expanded, setExpanded] = useState(true);

  return (
    <div>
      <div className="mt-4 mb-1 px-3 flex items-center justify-between">
        <button
          onClick={() => setExpanded((v) => !v)}
          className="flex items-center gap-1 text-[11px] font-medium uppercase tracking-wider text-sidebar-foreground/40 hover:text-sidebar-foreground/70 transition-colors"
        >
          <ChevronRight
            className={cn(
              "h-3 w-3 transition-transform",
              expanded && "rotate-90",
            )}
          />
          Favorites
        </button>
        <span className="text-[10px] text-sidebar-foreground/30 tabular-nums">
          {pages.length}
        </span>
      </div>
      {expanded && (
        <ul className="space-y-0.5">
          {pages.map((page) => {
            const href = workspacePageHref(orgSlug, page);
            const pageIdCompact = page.id.replace(/-/g, "");
            const active =
              pathname === href ||
              pathname.startsWith(href + "/") ||
              pathname.includes(page.id) ||
              pathname.includes(pageIdCompact);
            return (
              <li key={page.id}>
                <PrefetchLink
                  href={href}
                  pageId={page.id}
                  pageMetaPreload={page}
                  className={cn(
                    "flex items-center gap-2 px-3 py-1 rounded-md text-sm transition-colors",
                    active
                      ? "bg-sidebar-accent text-sidebar-foreground font-medium"
                      : "text-sidebar-foreground/70 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground",
                  )}
                >
                  <Star className="h-3 w-3 shrink-0 text-amber-500 fill-amber-500" />
                  {page.icon ? (
                    <span className="shrink-0 inline-flex items-center justify-center">
                      <RenderStoredIcon value={page.icon} size={14} />
                    </span>
                  ) : page.page_type === "database" ? (
                    <Database className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  ) : (
                    <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  )}
                  <span className="truncate">{page.title || "Untitled"}</span>
                </PrefetchLink>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
