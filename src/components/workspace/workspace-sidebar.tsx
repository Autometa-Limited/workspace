"use client";

import {
  useState,
  useTransition,
  useEffect,
  useCallback,
  useContext,
  createContext,
} from "react";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import {
  Star,
  FileText,
  Database,
  Trash2,
  LayoutTemplate,
  Plus,
  FilePlus2,
  DatabaseZap,
  LayoutGrid,
  Download,
  Users,
  ChevronRight,
  MoreHorizontal,
  Pencil,
  Plug,
  Settings,
  PanelLeftClose,
  PanelLeft,
  Sparkles,
  Lock,
  Search,
  Inbox,
  House,
  Unlink,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { getUnreadCount } from "@/lib/workspace/notify";
import { useUserSafe } from "@/contexts/user-context";
import { WorkspaceInboxPanel } from "./workspace-inbox";
import { WorkspaceSearchPanel } from "./workspace-search-panel";
import { BusyInline } from "@/components/ui/spinner";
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
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { buildPageSlug } from "@/lib/utils/page-slug";
import {
  createTeamspace,
  createPage,
  createDatabase,
  archivePage,
  restorePage,
  updatePageTitle,
  getWorkspaceChildren,
  reorderWorkspacePages,
} from "@/lib/actions/workspace";
import {
  WORKSPACE_TREE_CHANGED_EVENT,
  broadcastWorkspaceTreeChanged,
} from "@/lib/workspace/tree-broadcast";
import {
  pagesInTeamspace,
  excludeHidden,
  reorderByIds,
  type SidebarPageNode,
} from "@/lib/workspace/sidebar-tree";
import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  verticalListSortingStrategy,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ImportMarkdownDialog } from "./import-markdown-dialog";
import { useConfirm } from "./confirm-dialog";
import { CreateTeamspaceDialog } from "./create-teamspace-dialog";
import { WorkspaceSearchDialog } from "./workspace-search-dialog";
import { WorkspaceSwitcher } from "./workspace-switcher";
import { START_TOUR_EVENT } from "./workspace-tour";
import { RenderStoredIcon } from "./render-stored-icon";
import { WorkspaceAccount } from "./workspace-account";
import { useRoomPrefetch } from "./use-room-prefetch";
import { createClient } from "@/lib/supabase/client";

type PageNode = SidebarPageNode;
interface FavNode {
  id: string;
  title: string;
  icon: string | null;
  page_type: string;
}
interface TeamspaceNode {
  id: string;
  name: string;
  icon: string | null;
}

const href = (p: { id: string; title: string | null }) =>
  `/workspace/${buildPageSlug(p.title ?? null, p.id)}`;

function pageIcon(type: string) {
  return type === "database" ? (
    <Database className="h-[18px] w-[18px] shrink-0 text-muted-foreground" />
  ) : (
    <FileText className="h-[18px] w-[18px] shrink-0 text-muted-foreground" />
  );
}

// ── Shared tree context ─────────────────────────────────────────────────────
// Centralises optimistic-delete state + the delete handler so the recursive
// TreeItem can stay thin. hiddenIds drives both "hide myself" and "filter my
// children" without each row owning duplicate state.
interface SidebarTreeCtx {
  hiddenIds: Set<string>;
  deletePage: (node: PageNode) => void;
  orgRefresh: () => void;
}
const TreeContext = createContext<SidebarTreeCtx | null>(null);

/**
 * A collapsible sidebar section. Default-collapsed so the tree stays short and
 * the sidebar itself doesn't need to scroll — only an expanded group reveals its
 * rows, and any overflow scrolls inside the nav, not the whole shell.
 */
function CollapsibleGroup({
  label,
  defaultOpen = false,
  action,
  icon,
  href,
  children,
}: {
  label: string;
  defaultOpen?: boolean;
  action?: React.ReactNode;
  // When provided, the icon shows by default and swaps to the expand chevron
  // on hover (Notion-style). Without it, the chevron is always shown.
  icon?: React.ReactNode;
  // When provided, the label becomes a link (navigates) while the icon still
  // toggles the group — Notion-style "click name to open, chevron to expand".
  href?: string;
  children: React.ReactNode;
}) {
  return (
    <Collapsible defaultOpen={defaultOpen} className="group/cg">
      <div className="flex items-center justify-between pr-1">
        <div className="flex flex-1 items-center gap-1.5 rounded px-2 py-1 text-xs font-bold uppercase tracking-wide text-foreground hover:bg-muted">
          <CollapsibleTrigger
            className="flex shrink-0 items-center"
            aria-label={`Toggle ${label}`}
          >
            {icon ? (
              <span className="relative flex h-[18px] w-[18px] shrink-0 items-center justify-center">
                <span className="flex items-center justify-center transition-opacity group-hover/cg:opacity-0">
                  {icon}
                </span>
                <ChevronRight className="absolute inset-0 m-auto h-3.5 w-3.5 text-muted-foreground opacity-0 transition-[opacity,transform] group-hover/cg:opacity-100 group-data-[state=open]/cg:rotate-90" />
              </span>
            ) : (
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform group-data-[state=open]/cg:rotate-90" />
            )}
          </CollapsibleTrigger>
          {href ? (
            <Link href={href} title={label} className="flex-1 truncate">
              {label}
            </Link>
          ) : (
            <CollapsibleTrigger className="flex-1 truncate text-left">
              {label}
            </CollapsibleTrigger>
          )}
        </div>
        {action}
      </div>
      <CollapsibleContent className="mt-0.5 space-y-0.5">
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
}

// ── Create menu (New page / New database) ───────────────────────────────────
// One "+" menu reused by every teamspace group AND the Private group, so the
// create affordance is identical everywhere. Callbacks decide the destination.
function CreateMenu({
  ariaLabel,
  onNewPage,
  onNewDatabase,
  onManageMembers,
}: {
  ariaLabel: string;
  onNewPage: () => void;
  onNewDatabase: () => void;
  // Only teamspaces pass this — the Private group has no member list.
  onManageMembers?: () => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={ariaLabel}
        title="Add"
        className="rounded p-0.5 text-muted-foreground opacity-0 transition-opacity hover:bg-muted hover:text-foreground group-hover/cg:opacity-100 data-[state=open]:opacity-100"
      >
        <Plus className="h-3.5 w-3.5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-48">
        <DropdownMenuItem onClick={onNewPage}>
          <FilePlus2 className="mr-2 h-4 w-4" /> New page
        </DropdownMenuItem>
        <DropdownMenuItem onClick={onNewDatabase}>
          <DatabaseZap className="mr-2 h-4 w-4" /> New database
        </DropdownMenuItem>
        {onManageMembers && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={onManageMembers}>
              <Users className="mr-2 h-4 w-4" /> Manage members
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// ── Drag-to-reorder list of sibling rows ────────────────────────────────────
// Wraps a sibling set in a sortable context so rows can be dragged up/down.
// onReorder receives the full new id order; the caller persists + updates state.
function SortableList({
  nodes,
  depth,
  onReorder,
}: {
  nodes: PageNode[];
  depth: number;
  onReorder: (orderedIds: string[]) => void;
}) {
  // 6px activation distance so a plain click still opens the page instead of
  // being swallowed by the drag sensor.
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
  );
  const onDragEnd = (e: DragEndEvent) => {
    const activeId = String(e.active.id);
    const overId = e.over ? String(e.over.id) : "";
    if (!overId || activeId === overId) return;
    onReorder(reorderByIds(nodes, activeId, overId).map((n) => n.id));
  };
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={onDragEnd}
    >
      <SortableContext
        items={nodes.map((n) => n.id)}
        strategy={verticalListSortingStrategy}
      >
        <div className="space-y-0.5">
          {nodes.map((n) => (
            <TreeItem key={n.id} node={n} depth={depth} />
          ))}
        </div>
      </SortableContext>
    </DndContext>
  );
}

// ── Recursive page row ──────────────────────────────────────────────────────
function TreeItem({ node, depth }: { node: PageNode; depth: number }) {
  const router = useRouter();
  const pathname = usePathname();
  const ctx = useContext(TreeContext);

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: node.id });
  const sortableStyle = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : undefined,
  };

  const [expanded, setExpanded] = useState(false);
  const [children, setChildren] = useState<PageNode[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState(node.title);
  // Shown title. Tracks the server-refreshed prop, but a rename updates it
  // optimistically so the new name appears the instant the user commits —
  // not only after the (possibly cache-delayed) router.refresh() lands.
  const [displayTitle, setDisplayTitle] = useState(node.title);
  useEffect(() => setDisplayTitle(node.title), [node.title]);
  const [, startTransition] = useTransition();

  // Pre-connect this page's Liveblocks room on hover so its editor reveals
  // instantly on click. Only pages/databases are navigable sidebar rows.
  const roomPrefetch = useRoomPrefetch(
    node.page_type === "page" || node.page_type === "database"
      ? node.id
      : null,
  );

  const to = href(node);
  const active =
    pathname === to ||
    pathname.includes(node.id) ||
    pathname.includes(node.id.replace(/-/g, ""));
  // Only pages nest; a database opens to its table (rows aren't sidebar rows).
  const canNest = node.page_type === "page";

  const loadChildren = useCallback(async () => {
    setLoading(true);
    try {
      const kids = await getWorkspaceChildren(node.id);
      setChildren(
        kids.map((k) => ({
          id: k.id,
          title: k.title,
          icon: k.icon,
          page_type: k.page_type,
          parent_id: k.parent_id ?? null,
          teamspace_id: k.teamspace_id ?? null,
        })),
      );
      setLoaded(true);
    } finally {
      setLoading(false);
    }
  }, [node.id]);

  const toggleExpand = async () => {
    if (!expanded && !loaded) await loadChildren();
    setExpanded((v) => !v);
  };

  const handleRename = () => {
    const next = renameValue.trim();
    setRenaming(false);
    if (!next || next === displayTitle) return;
    setDisplayTitle(next); // optimistic — show the new name immediately
    startTransition(async () => {
      await updatePageTitle(node.id, next);
      broadcastWorkspaceTreeChanged();
      router.refresh();
    });
  };

  const addSubpage = () => {
    startTransition(async () => {
      const created = await createPage(node.id, "", "page");
      broadcastWorkspaceTreeChanged();
      // Reveal the new child in place, then open it.
      setExpanded(true);
      await loadChildren();
      if (created) router.push(href(created));
      router.refresh();
    });
  };

  // Persist a drag-reorder of this row's children, optimistically first.
  const reorderChildren = (orderedIds: string[]) => {
    setChildren((prev) => {
      const byId = new Map(prev.map((c) => [c.id, c]));
      const next = orderedIds
        .map((id) => byId.get(id))
        .filter((c): c is PageNode => Boolean(c));
      // Keep any not-in-order items (e.g. mid-delete) appended.
      const seen = new Set(orderedIds);
      return [...next, ...prev.filter((c) => !seen.has(c.id))];
    });
    startTransition(async () => {
      await reorderWorkspacePages(orderedIds);
      broadcastWorkspaceTreeChanged();
    });
  };

  if (ctx?.hiddenIds.has(node.id)) return null;

  const visibleChildren = excludeHidden(children, ctx?.hiddenIds ?? new Set());

  return (
    <div>
      <div
        ref={setNodeRef}
        {...attributes}
        {...listeners}
        className={cn(
          "group/row flex items-center gap-1 rounded px-1 hover:bg-muted",
          active && "bg-muted",
        )}
        style={{
          ...sortableStyle,
          paddingLeft: depth > 0 ? `${depth * 12}px` : undefined,
        }}
      >
        {canNest ? (
          <button
            type="button"
            onClick={toggleExpand}
            aria-label={expanded ? "Collapse" : "Expand"}
            className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-muted-foreground/10"
          >
            {loading ? (
              <span className="h-3 w-3 animate-spin rounded-full border border-muted-foreground/30 border-t-muted-foreground" />
            ) : (
              <ChevronRight
                className={cn(
                  "h-3.5 w-3.5 transition-transform",
                  expanded && "rotate-90",
                )}
              />
            )}
          </button>
        ) : (
          <span className="w-5 shrink-0" />
        )}

        {renaming ? (
          <input
            autoFocus
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            onBlur={handleRename}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleRename();
              if (e.key === "Escape") setRenaming(false);
            }}
            className="my-0.5 flex-1 rounded border border-border bg-background px-1.5 py-0.5 text-sm outline-none"
          />
        ) : (
          <>
            <Link
              href={to}
              draggable={false}
              onMouseEnter={roomPrefetch.onMouseEnter}
              onMouseLeave={roomPrefetch.onMouseLeave}
              className="flex min-w-0 flex-1 items-center gap-2 py-1"
            >
              {node.icon ? (
                <RenderStoredIcon value={node.icon} size={18} />
              ) : (
                pageIcon(node.page_type)
              )}
              <span className="truncate">{displayTitle || "Untitled"}</span>
            </Link>

            <DropdownMenu>
              <DropdownMenuTrigger
                onClick={(e) => e.preventDefault()}
                aria-label="Page actions"
                className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-muted-foreground opacity-0 transition-opacity hover:bg-muted-foreground/10 hover:text-foreground group-hover/row:opacity-100 data-[state=open]:opacity-100"
              >
                <MoreHorizontal className="h-3.5 w-3.5" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                <DropdownMenuItem
                  onClick={() => {
                    setRenameValue(displayTitle);
                    setRenaming(true);
                  }}
                >
                  <Pencil className="mr-2 h-4 w-4" /> Rename
                </DropdownMenuItem>
                <DropdownMenuItem onClick={addSubpage}>
                  <FilePlus2 className="mr-2 h-4 w-4" /> Add subpage
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onClick={() => ctx?.deletePage(node)}
                >
                  <Trash2 className="mr-2 h-4 w-4" /> Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        )}
      </div>

      {expanded && (
        <div className="mt-0.5">
          {visibleChildren.length > 0 ? (
            <SortableList
              nodes={visibleChildren}
              depth={depth + 1}
              onReorder={reorderChildren}
            />
          ) : loaded ? (
            <div
              className="px-2 py-1 text-xs text-muted-foreground/60"
              style={{ paddingLeft: `${(depth + 1) * 12 + 8}px` }}
            >
              No pages inside
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

/**
 * Notion-style workspace sidebar: Home + New page, a "+" create menu, the
 * teamspace / private page tree (expandable, per-page actions), Favorites, and
 * Templates / Trash. No OKR nav.
 */
export function WorkspaceSidebar({
  pages,
  teamspaces,
  favorites,
  orgId,
  orgSlug,
  organizations = [],
  currentOrgId = "",
  canRenameCurrent = false,
  strayCount = 0,
}: {
  pages: PageNode[];
  teamspaces: TeamspaceNode[];
  favorites: FavNode[];
  orgId: string;
  orgSlug: string;
  organizations?: { id: string; name: string; slug: string }[];
  currentOrgId?: string;
  canRenameCurrent?: boolean;
  strayCount?: number;
}) {
  const router = useRouter();
  const userCtx = useUserSafe();
  const sidebarUserId = userCtx?.user?.id ?? null;
  const [pending, startTransition] = useTransition();
  const [importOpen, setImportOpen] = useState(false);
  const [teamspaceOpen, setTeamspaceOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  // Sidebar body view — the tab strip swaps the page tree for the inbox or
  // search panel (tabs, not popovers). `unread` drives the Inbox badge.
  const [view, setView] = useState<"pages" | "inbox" | "search">("pages");
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    getUnreadCount().then(setUnread).catch(() => {});
  }, []);
  // Live badge — bump on any new notification for this person.
  useEffect(() => {
    if (!sidebarUserId) return;
    const supabase = createClient();
    const channel = supabase
      .channel("sidebar-inbox")
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "notifications",
          filter: `person_id=eq.${sidebarUserId}`,
        },
        () => setUnread((n) => n + 1),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [sidebarUserId]);
  // Which create action is mid-flight, so its trigger can show a spinner during
  // the ~2s create+navigate round trip instead of looking frozen.
  const [creating, setCreating] = useState<null | "page" | "db">(null);
  // Optimistically-removed page ids — keeps a deleted row gone the instant the
  // user clicks Delete, before the server round trip + refresh lands.
  const [hiddenIds, setHiddenIds] = useState<Set<string>>(new Set());
  // Local copy of the page list so drag-reorder reflects instantly; re-synced
  // whenever fresh server props arrive.
  const [localPages, setLocalPages] = useState<PageNode[]>(pages);
  useEffect(() => setLocalPages(pages), [pages]);

  // Sidebar collapse (Notion-style). Persisted to localStorage so it survives
  // navigation/refresh. Collapsed → a thin rail with just expand + Home + New.
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    setCollapsed(localStorage.getItem("ws-sidebar-collapsed") === "1");
  }, []);
  const toggleCollapsed = () =>
    setCollapsed((v) => {
      const next = !v;
      localStorage.setItem("ws-sidebar-collapsed", next ? "1" : "0");
      return next;
    });

  // Live sync: any workspace tree mutation (here, on Home, or elsewhere)
  // broadcasts WORKSPACE_TREE_CHANGED_EVENT. This sidebar is server-prop-fed,
  // so on that signal we re-run the layout to pull a fresh tree. Without this,
  // deleting a page from the Home grid left it lingering in the sidebar.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onChange = () => router.refresh();
    window.addEventListener(WORKSPACE_TREE_CHANGED_EVENT, onChange);
    return () =>
      window.removeEventListener(WORKSPACE_TREE_CHANGED_EVENT, onChange);
  }, [router]);

  // Cross-process live sync: when ANY writer — most importantly an MCP agent
  // running in the background, or another device — inserts/updates/deletes a
  // page in this org, Supabase Realtime fires and we pull a fresh tree. This
  // is what makes MCP-added pages appear without a manual reload (Sir's
  // report). Debounced so a bulk MCP import coalesces into a single refresh
  // instead of one per row. Requires workspace_pages in the supabase_realtime
  // publication (migration) and the viewer's RLS to permit SELECT on their
  // org's pages (true for any org member).
  useEffect(() => {
    if (!orgId) return;
    const supabase = createClient();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const bump = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 400);
    };
    const channel = supabase
      .channel(`ws-pages:${orgId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "workspace_pages",
          filter: `org_id=eq.${orgId}`,
        },
        bump,
      )
      .subscribe();
    return () => {
      if (timer) clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [orgId, router]);

  // Cmd/Ctrl+K opens page search from anywhere in the workspace shell.
  // Listen on the CAPTURE phase (and stop propagation) so it fires before the
  // BlockNote editor's own Cmd+K (link shortcut) or the browser default can
  // swallow it when focus is inside a page.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        e.stopPropagation();
        setSearchOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  const go = (p: { id: string; title: string | null } | null) => {
    if (p) router.push(href(p));
    broadcastWorkspaceTreeChanged();
    router.refresh();
    // The sidebar lives in the layout and does NOT unmount on navigation, so we
    // must clear `creating` ourselves — otherwise the "Creating…" spinner stays
    // stuck on the row forever after the new page opens.
    setCreating(null);
  };

  const newPage = () => {
    setCreating("page");
    startTransition(async () => go(await createPage(null, "", "page")));
  };
  const newDatabase = () => {
    setCreating("db");
    startTransition(async () =>
      go(await createDatabase(null, "Untitled", undefined, null)),
    );
  };
  // Create a top-level page scoped to a specific teamspace. Without passing the
  // teamspace id, createPage defaults teamspace_id to NULL and the page lands in
  // "Private" instead of inside the teamspace the user created it from.
  const newPageInTeamspace = (teamspaceId: string) => {
    setCreating("page");
    startTransition(async () =>
      go(await createPage(null, "", "page", teamspaceId)),
    );
  };
  const newDatabaseInTeamspace = (teamspaceId: string) => {
    setCreating("db");
    startTransition(async () =>
      go(await createDatabase(null, "Untitled", undefined, teamspaceId)),
    );
  };
  const newTeamspace = () => setTeamspaceOpen(true);
  const submitTeamspace = (input: {
    name: string;
    icon: string | null;
    visibility: "public" | "private" | "members";
    memberIds: string[];
  }) => {
    const trimmed = input.name.trim();
    // Loader: creation runs server-side then revalidates the tree, so show a
    // pending toast until the teamspace lands instead of a silent gap.
    const tid = toast.loading(`Creating teamspace "${trimmed}"…`);
    startTransition(async () => {
      // 'team' mode isn't exposed in this flow, so teamId is always null.
      const ts = await createTeamspace(
        trimmed,
        input.icon,
        input.visibility,
        null,
        input.memberIds,
      );
      broadcastWorkspaceTreeChanged();
      router.refresh();
      if (ts) {
        toast.success(`Teamspace "${trimmed}" created`, { id: tid });
      } else {
        toast.error("Couldn't create the teamspace", { id: tid });
      }
    });
  };

  const hide = (id: string) =>
    setHiddenIds((s) => new Set(s).add(id));
  const unhide = (id: string) =>
    setHiddenIds((s) => {
      const next = new Set(s);
      next.delete(id);
      return next;
    });

  // Confirm first (themed alert-card, not a hardcoded box), then delete →
  // Trash with an Undo toast (Notion-native). Optimistically hides the row,
  // archives on the server, and offers a one-click restore.
  const confirm = useConfirm();
  const deletePage = useCallback(
    async (node: PageNode) => {
      const label = node.title || "Untitled";
      const confirmed = await confirm({
        title: "Are you sure you want to delete this?",
        description: `"${label}" and any sub-pages will be moved to Trash. You can restore it later from Bin & Restore.`,
        confirmLabel: "Delete",
        cancelLabel: "Cancel",
        destructive: true,
      });
      if (!confirmed) return;
      hide(node.id);
      startTransition(async () => {
        const ok = await archivePage(node.id);
        if (!ok) {
          unhide(node.id);
          toast.error(`Couldn't delete "${label}"`);
          return;
        }
        broadcastWorkspaceTreeChanged();
        router.refresh();
        toast.success(`"${label}" moved to Trash`, {
          action: {
            label: "Undo",
            onClick: () =>
              startTransition(async () => {
                const restored = await restorePage(node.id);
                if (restored) {
                  unhide(node.id);
                  broadcastWorkspaceTreeChanged();
                  router.refresh();
                } else {
                  toast.error("Couldn't restore the page");
                }
              }),
          },
        });
      });
    },
    [router, confirm],
  );

  const treeCtx: SidebarTreeCtx = {
    hiddenIds,
    deletePage,
    orgRefresh: router.refresh,
  };

  const topFor = (tsId: string | null) =>
    excludeHidden(pagesInTeamspace(localPages, tsId), hiddenIds);

  // Persist a drag-reorder of a top-level group, optimistically first. Only the
  // dragged group's ids are repositioned; they keep their slots in the flat
  // list so other groups are untouched.
  const reorderTopLevel = (orderedIds: string[]) => {
    setLocalPages((prev) => {
      const idSet = new Set(orderedIds);
      const byId = new Map(prev.map((p) => [p.id, p]));
      const newOrder = orderedIds
        .map((id) => byId.get(id))
        .filter((p): p is PageNode => Boolean(p));
      let k = 0;
      return prev.map((p) => (idSet.has(p.id) ? newOrder[k++] : p));
    });
    startTransition(async () => {
      await reorderWorkspacePages(orderedIds);
      broadcastWorkspaceTreeChanged();
    });
  };

  const Row = ({
    icon,
    label,
    onClick,
    href: to,
    loading,
  }: {
    icon: React.ReactNode;
    label: string;
    onClick?: () => void;
    href?: string;
    loading?: boolean;
  }) => {
    const cls =
      "flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-muted";
    return to ? (
      <Link href={to} className={cls}>
        {icon}
        {label}
      </Link>
    ) : (
      <button type="button" onClick={onClick} disabled={pending} className={cls}>
        {loading ? (
          <BusyInline label="Creating" />
        ) : (
          <>
            {icon}
            {label}
          </>
        )}
      </button>
    );
  };

  // Collapsed: render a thin rail with the expand toggle + the two most-used
  // actions (Home, New page), keeping the workspace reachable with one click.
  if (collapsed) {
    const railBtn =
      "flex h-9 w-9 items-center justify-center rounded-xl text-muted-foreground/80 transition-all duration-200 hover:bg-muted hover:text-foreground active:scale-95";
    return (
      <aside className="flex h-screen w-14 shrink-0 flex-col items-center gap-1.5 border-r bg-background py-4">
        {/* Brand mark doubles as Home — keeps identity + a one-click way back. */}
        <Link
          href="/workspace"
          title="Workspace home"
          aria-label="Workspace home"
          className="flex h-9 w-9 items-center justify-center rounded-xl bg-foreground text-background shadow-sm transition-transform duration-200 hover:scale-105"
        >
          <LayoutGrid className="h-[18px] w-[18px]" />
        </Link>
        <div className="my-1.5 h-px w-5 bg-border/50" />
        <button
          type="button"
          onClick={toggleCollapsed}
          title="Expand sidebar"
          aria-label="Expand sidebar"
          className={railBtn}
        >
          <PanelLeft className="h-[18px] w-[18px]" />
        </button>
        <button
          type="button"
          onClick={() => setSearchOpen(true)}
          title="Search pages"
          aria-label="Search pages"
          className={railBtn}
        >
          <Search className="h-[18px] w-[18px]" />
        </button>
        <button
          type="button"
          onClick={newPage}
          disabled={pending}
          title="New page"
          aria-label="New page"
          className={railBtn}
        >
          <FilePlus2 className="h-[18px] w-[18px]" />
        </button>

        {/* Account pinned to the bottom: avatar + sign out. */}
        <div className="mt-auto flex flex-col items-center gap-1.5 pt-2">
          <div className="h-px w-5 bg-border/50" />
          <WorkspaceAccount compact />
        </div>

        <WorkspaceSearchDialog
          open={searchOpen}
          onOpenChange={setSearchOpen}
          orgId={orgId}
          orgSlug={orgSlug}
        />
      </aside>
    );
  }

  return (
    <TreeContext.Provider value={treeCtx}>
      <aside className="flex h-screen w-64 shrink-0 flex-col overflow-hidden border-r bg-background text-sm">
        <div className="border-b">
          {/* Row 1: workspace switcher */}
          <div className="flex min-w-0 items-center gap-1 px-3 pb-1 pt-3">
            <Link
              href="/workspace"
              data-tour="home"
              title="Workspace home"
              aria-label="Workspace home"
              className="shrink-0 rounded p-1 hover:bg-muted"
            >
              <LayoutGrid className="h-4 w-4" />
            </Link>
            {organizations.length > 0 && currentOrgId ? (
              <WorkspaceSwitcher
                organizations={organizations}
                currentOrgId={currentOrgId}
                canRenameCurrent={canRenameCurrent}
              />
            ) : (
              <span className="font-semibold">Workspace</span>
            )}
          </div>

          {/* Row 2: tab strip — Home | Inbox | Search … collapse. Each tab is
              icon-only and reveals its label on hover (slide+fade) with a
              playful icon wiggle; the strip has a hand-drawn dashed boundary so
              it reads less rigid. Way back from Inbox/Search → Home. */}
          <div className="mx-2 mb-2 mt-1.5 flex items-center gap-0.5 rounded-xl border border-dashed border-border/70 p-1">
            <button
              type="button"
              onClick={() => {
                // Home should both show the pages tree in the sidebar AND take
                // the main view back to the workspace home — clicking it from a
                // sub-page used to only switch the sidebar panel, leaving the
                // open page on screen (read as "Home isn't clickable").
                setView("pages");
                router.push("/workspace");
              }}
              title="Home"
              className={cn(
                "group flex items-center rounded-lg border-2 border-dashed px-1.5 py-1 text-sm transition-colors hover:bg-muted",
                view === "pages"
                  ? "border-foreground/30 bg-muted font-medium text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              <House className="h-4 w-4 shrink-0 transition-transform duration-200 group-hover:-rotate-12" />
              <span className="max-w-0 overflow-hidden whitespace-nowrap opacity-0 transition-all duration-200 group-hover:ml-1.5 group-hover:max-w-[60px] group-hover:opacity-100">
                Home
              </span>
            </button>
            <button
              type="button"
              onClick={() => setView("inbox")}
              title="Inbox"
              className={cn(
                "group relative flex items-center rounded-lg border-2 border-dashed px-1.5 py-1 text-sm transition-colors hover:bg-muted",
                view === "inbox"
                  ? "border-foreground/30 bg-muted font-medium text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              <Inbox className="h-4 w-4 shrink-0 transition-transform duration-200 group-hover:-rotate-12" />
              <span className="max-w-0 overflow-hidden whitespace-nowrap opacity-0 transition-all duration-200 group-hover:ml-1.5 group-hover:max-w-[60px] group-hover:opacity-100">
                Inbox
              </span>
              {unread > 0 && (
                <span className="ml-1 flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-destructive px-1 text-[9px] font-medium leading-none text-destructive-foreground">
                  {unread > 99 ? "99+" : unread}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setView("search")}
              title="Search"
              className={cn(
                "group flex items-center rounded-lg border-2 border-dashed px-1.5 py-1 text-sm transition-colors hover:bg-muted",
                view === "search"
                  ? "border-foreground/30 bg-muted font-medium text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              <Search className="h-4 w-4 shrink-0 transition-transform duration-200 group-hover:-rotate-12" />
              <span className="max-w-0 overflow-hidden whitespace-nowrap opacity-0 transition-all duration-200 group-hover:ml-1.5 group-hover:max-w-[60px] group-hover:opacity-100">
                Search
              </span>
            </button>
            <button
              type="button"
              onClick={toggleCollapsed}
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
              className="ml-auto shrink-0 rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          </div>
        </div>

        {view === "inbox" ? (
          <WorkspaceInboxPanel onReadChange={setUnread} />
        ) : view === "search" ? (
          <WorkspaceSearchPanel orgId={orgId} />
        ) : (
          <>
        <div className="px-2 py-2">
          {/* Home / Inbox / Search live in the header tab strip above. */}
          <div data-tour="new-page">
            {teamspaces.length === 0 ? (
              // No teamspaces yet → a new page can only be Private, so skip the
              // prompt and create it directly.
              <Row
                icon={<FilePlus2 className="h-4 w-4 text-muted-foreground" />}
                label="New page"
                onClick={newPage}
                loading={creating === "page"}
              />
            ) : (
              // Teamspaces exist → ask where the page should live (Private or a
              // specific teamspace) instead of silently dropping it in Private.
              <DropdownMenu>
                <DropdownMenuTrigger
                  disabled={pending}
                  className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-muted"
                >
                  {creating === "page" ? (
                    <BusyInline label="Creating" />
                  ) : (
                    <>
                      <FilePlus2 className="h-4 w-4 text-muted-foreground" />
                      New page
                    </>
                  )}
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-56">
                  <div className="px-2 py-1 text-[10px] uppercase tracking-wide text-muted-foreground">
                    Create page in…
                  </div>
                  <DropdownMenuItem onClick={newPage}>
                    <Lock className="mr-2 h-4 w-4" /> Private
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  {teamspaces.map((ts) => (
                    <DropdownMenuItem
                      key={ts.id}
                      onClick={() => newPageInTeamspace(ts.id)}
                    >
                      <Users className="mr-2 h-4 w-4" />
                      <span className="truncate">{ts.name}</span>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </div>

        <nav className="scrollbar-thin flex-1 space-y-2 overflow-y-auto px-2 py-1">
          {favorites.length > 0 && (
            <CollapsibleGroup label="Favorites" defaultOpen>
              {favorites.map((f) => (
                <Link
                  key={f.id}
                  href={href(f)}
                  className="flex items-center gap-2 rounded px-2 py-1 hover:bg-muted"
                >
                  <Star className="h-4 w-4 shrink-0 text-primary" />
                  <span className="truncate">{f.title || "Untitled"}</span>
                </Link>
              ))}
            </CollapsibleGroup>
          )}

          <div className="mb-1 flex items-center justify-between px-2 pt-2">
            <Link
              href="/workspace/teamspaces"
              className="rounded px-1 text-xs font-bold uppercase tracking-wide text-foreground hover:bg-muted hover:underline"
            >
              Teamspaces
            </Link>
            <DropdownMenu>
              <DropdownMenuTrigger
                data-tour="add"
                className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                title="Add"
              >
                <Plus className="h-3.5 w-3.5" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-56">
                <DropdownMenuItem onClick={newPage}>
                  <FilePlus2 className="mr-2 h-4 w-4" /> New Page
                </DropdownMenuItem>
                <DropdownMenuItem onClick={newDatabase}>
                  <DatabaseZap className="mr-2 h-4 w-4" /> New Database
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link href="/workspace/templates">
                    <LayoutGrid className="mr-2 h-4 w-4" /> Start from template
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link href="/workspace/templates">
                    <LayoutTemplate className="mr-2 h-4 w-4" /> Manage templates
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setImportOpen(true)}>
                  <Download className="mr-2 h-4 w-4" /> Import markdown
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={newTeamspace}>
                  <Users className="mr-2 h-4 w-4" /> New Teamspace
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          {teamspaces.map((ts) => {
            const items = topFor(ts.id);
            const group = (
              <CollapsibleGroup
                key={ts.id}
                label={ts.name}
                href={`/workspace/teamspace/${ts.id}`}
                icon={
                  ts.icon ? (
                    <RenderStoredIcon value={ts.icon} size={18} />
                  ) : (
                    <House className="h-[18px] w-[18px] text-muted-foreground" />
                  )
                }
                action={
                  <CreateMenu
                    ariaLabel={`Add to ${ts.name}`}
                    onNewPage={() => newPageInTeamspace(ts.id)}
                    onNewDatabase={() => newDatabaseInTeamspace(ts.id)}
                  />
                }
              >
                {items.length > 0 ? (
                  <SortableList
                    nodes={items}
                    depth={0}
                    onReorder={reorderTopLevel}
                  />
                ) : (
                  <div className="px-2 py-1 text-xs text-muted-foreground/60">
                    No pages yet
                  </div>
                )}
              </CollapsibleGroup>
            );
            // Tag the Strays teamspace so the onboarding tour can spotlight it.
            return ts.name === "Strays" ? (
              <div key={ts.id} data-tour="strays">
                {group}
              </div>
            ) : (
              group
            );
          })}

          <CollapsibleGroup
            label="Private"
            icon={<Lock className="h-[18px] w-[18px] text-muted-foreground" />}
            action={
              <CreateMenu
                ariaLabel="Add to Private"
                onNewPage={newPage}
                onNewDatabase={newDatabase}
              />
            }
          >
            {topFor(null).length > 0 ? (
              <SortableList
                nodes={topFor(null)}
                depth={0}
                onReorder={reorderTopLevel}
              />
            ) : (
              <div className="px-2 py-1 text-xs text-muted-foreground/60">
                No pages yet
              </div>
            )}
          </CollapsibleGroup>
        </nav>
          </>
        )}

        <div className="space-y-1 border-t px-2 py-3">
          {/* Strays — a hidden, built-in surface in every workspace. Only
              appears once something breaks (an orphaned/malformed entity gets
              logged into workspace_strays); stays out of sight when the count
              is zero so it never clutters a healthy workspace. */}
          {strayCount > 0 && (
            <Link
              href="/workspace/strays"
              className="flex w-full items-center gap-2 rounded px-2 py-1.5 hover:bg-muted"
            >
              <Unlink className="h-4 w-4 text-primary" />
              <span className="flex-1">Strays</span>
              <span className="rounded-full bg-primary/10 px-1.5 text-xs font-medium text-primary">
                {strayCount}
              </span>
            </Link>
          )}
          {/* Bin & Restore — deleted pages live here and are restored from this
              page. Pulled out of the Settings menu into its own entry so it's
              one click away. */}
          <Link
            href="/workspace/trash"
            className="flex w-full items-center gap-2 rounded px-2 py-1.5 hover:bg-muted"
          >
            <Trash2 className="h-4 w-4 text-muted-foreground" />
            Bin &amp; Restore
          </Link>
          {/* Templates / Import / Integrations live under one Settings menu so
              they don't eat vertical nav space. */}
          <DropdownMenu>
            <DropdownMenuTrigger
              data-tour="settings"
              className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-muted"
            >
              <Settings className="h-4 w-4 text-muted-foreground" />
              Settings
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" side="top" className="w-52">
              <DropdownMenuItem
                onClick={() =>
                  window.dispatchEvent(new Event(START_TOUR_EVENT))
                }
              >
                <Sparkles className="mr-2 h-4 w-4" /> Take a tour
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link href="/workspace/templates">
                  <LayoutTemplate className="mr-2 h-4 w-4" /> Templates
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setImportOpen(true)}>
                <Download className="mr-2 h-4 w-4" /> Import
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href="/workspace/integrations">
                  <Plug className="mr-2 h-4 w-4" /> Integrations
                </Link>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <div className="mt-1 border-t pt-1">
            <WorkspaceAccount />
          </div>
        </div>

        <WorkspaceSearchDialog
          open={searchOpen}
          onOpenChange={setSearchOpen}
          orgId={orgId}
          orgSlug={orgSlug}
        />
        <ImportMarkdownDialog open={importOpen} onOpenChange={setImportOpen} />
        <CreateTeamspaceDialog
          open={teamspaceOpen}
          onOpenChange={setTeamspaceOpen}
          onSubmit={submitTeamspace}
        />
      </aside>
    </TreeContext.Provider>
  );
}
