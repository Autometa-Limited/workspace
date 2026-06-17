"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CaretRight as ChevronRight } from "@phosphor-icons/react/dist/csr/CaretRight";
import { CaretLeft as ChevronLeft } from "@phosphor-icons/react/dist/csr/CaretLeft";
import { FileText } from "@phosphor-icons/react/dist/csr/FileText";
import { Database } from "@phosphor-icons/react/dist/csr/Database";
import { House as Home } from "@phosphor-icons/react/dist/csr/House";
import { DotsThree as MoreHorizontal } from "@phosphor-icons/react/dist/csr/DotsThree";
import { Trash as Trash2 } from "@phosphor-icons/react/dist/csr/Trash";
import { ClockCounterClockwise as History } from "@phosphor-icons/react/dist/csr/ClockCounterClockwise";
import { Star } from "@phosphor-icons/react/dist/csr/Star";
import { SquaresFour as LayoutTemplate } from "@phosphor-icons/react/dist/csr/SquaresFour";
import { DownloadSimple as Download } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { Copy } from "@phosphor-icons/react/dist/csr/Copy";
import { FolderOpen } from "@phosphor-icons/react/dist/csr/FolderOpen";
import { Lock } from "@phosphor-icons/react/dist/csr/Lock";
import { Users } from "@phosphor-icons/react/dist/csr/Users";
import { LockOpen } from "@phosphor-icons/react/dist/csr/LockOpen";
import { Sliders } from "@phosphor-icons/react/dist/csr/Sliders";
import { MoveToTeamspaceDialog } from "./move-to-teamspace-dialog";
import { CustomizePageDialog } from "./customize-page-dialog";
import type { PageCustomize } from "@/lib/actions/workspace";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  archivePage,
  updatePageIcon,
  toggleFavoritePage,
  createTemplateFromRow,
  duplicatePage,
  setPageLock,
} from "@/lib/actions/workspace";
import {
  exportPageAsMarkdown,
  exportDatabaseAsCsv,
} from "@/lib/actions/workspace-export";
import { workspacePageHref } from "@/lib/utils/page-slug";
import { NotificationBell } from "@/components/layout/notification-bell";
import { AvatarStack } from "./avatar-stack";
import { RenderStoredIcon } from "./render-stored-icon";
import { ShareDialog } from "./share-dialog";
import { toast } from "sonner";

interface BreadcrumbItem {
  id: string;
  title: string;
  icon?: string | null;
}

interface TeamspaceNode {
  id: string | null;
  name: string;
  icon: string | null;
  pages: {
    id: string;
    title: string;
    page_type: string;
    icon: string | null;
  }[];
}

interface WorkspaceHeaderProps {
  orgSlug: string;
  pageId?: string;
  pageIcon?: string | null;
  pageType?: string;
  breadcrumbs: BreadcrumbItem[];
  // Teamspace tree for the root dropdown — each teamspace expands to its
  // top-level pages. Optional so callers that haven't been updated yet
  // degrade to an empty dropdown instead of crashing.
  teamspaces?: TeamspaceNode[];
  // Current teamspace label shown as the root breadcrumb (the thing
  // BEFORE the "…"). Inferred from the page's teamspace_id upstream.
  currentTeamspaceName?: string;
  currentTeamspaceIcon?: string | null;
  // The page's teamspace id: null = Private, a string = inside that
  // teamspace, undefined = unknown. Drives the leading breadcrumb glyph
  // (lock for Private, members for a teamspace, home otherwise).
  currentTeamspaceId?: string | null;
  // Org members to render as the overlapping avatar stack on the
  // right side of the header. The current viewer's avatar gets a
  // ring highlight so they can spot themselves in the cluster.
  members?: { id: string; name: string }[];
  currentUserId?: string;
  // Pages the viewer has starred. Surfaced at the top of the teamspace
  // popover under a "Favorites" section so they're always one click away.
  favorites?: {
    id: string;
    title: string;
    icon: string | null;
    page_type: string;
  }[];
  // Whether the CURRENT page is starred — drives the filled/outline state
  // of the star toggle button next to the title.
  isFavorited?: boolean;
  // Lock state for the lock/unlock menu item label + optimistic flip.
  isLocked?: boolean;
  // Per-page display preferences (Notion's "Customize page").
  customize?: PageCustomize | null;
  actions?: React.ReactNode;
  onToggleHistory?: () => void;
}

const EMOJI_OPTIONS = [
  "📄",
  "📝",
  "📋",
  "📊",
  "📈",
  "📁",
  "🗂️",
  "💡",
  "🎯",
  "🚀",
  "⚡",
  "🔥",
  "✅",
  "❌",
  "⭐",
  "💎",
  "🎨",
  "🔧",
  "📦",
  "🏗️",
  "🧪",
  "📐",
  "🔍",
  "💬",
  "📢",
  "🎬",
  "🎥",
  "🖥️",
  "📱",
  "🌐",
];

function PageIcon({
  icon,
  pageType,
  className = "h-4 w-4",
}: {
  icon?: string | null;
  pageType?: string;
  className?: string;
}) {
  if (icon) {
    // RenderStoredIcon handles both emoji strings and icon:Name[:color]
    // values so breadcrumbs/teamspace lists don't render "icon:Hexagon"
    // as literal text.
    return (
      <span className="shrink-0 inline-flex items-center justify-center">
        <RenderStoredIcon value={icon} size={16} />
      </span>
    );
  }
  if (pageType === "database") {
    return <Database className={className} />;
  }
  return <FileText className={className} />;
}

function TeamspaceIcon({
  icon,
  className = "h-4 w-4",
}: {
  icon?: string | null;
  className?: string;
}) {
  if (icon) {
    return (
      <span className="shrink-0 inline-flex items-center justify-center">
        <RenderStoredIcon value={icon} size={16} />
      </span>
    );
  }
  return <Home className={className} />;
}

export function WorkspaceHeader({
  orgSlug,
  pageId,
  pageIcon,
  pageType,
  breadcrumbs,
  teamspaces = [],
  currentTeamspaceName,
  currentTeamspaceIcon,
  currentTeamspaceId,
  members = [],
  currentUserId,
  favorites = [],
  isFavorited = false,
  isLocked = false,
  customize,
  actions,
  onToggleHistory,
}: WorkspaceHeaderProps) {
  const router = useRouter();
  const [rootOpen, setRootOpen] = useState(false);
  // Left pane's active row. "__favorites" is a synthetic id for the
  // favourites section; teamspace ids are strings or null (private).
  const [expandedTsId, setExpandedTsId] = useState<string | null | undefined>(
    () => {
      const match = teamspaces.find((t) => t.name === currentTeamspaceName);
      return match ? match.id : teamspaces[0]?.id;
    },
  );
  const [favoritesExpanded, setFavoritesExpanded] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [moveDialogOpen, setMoveDialogOpen] = useState(false);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  // Optimistic lock state so the menu label flips immediately on
  // click; reconciles to prop on the next refresh.
  const [lockOptimistic, setLockOptimistic] = useState<boolean | null>(null);
  const lockNow = lockOptimistic ?? isLocked;
  const [isPending, startTransition] = useTransition();
  // Optimistic mirror so the star toggle flips instantly while the
  // server action runs. Reconciles to `isFavorited` prop on refresh.
  const [favOptimistic, setFavOptimistic] = useState<boolean | null>(null);
  const favNow = favOptimistic ?? isFavorited;

  const handleToggleFavorite = () => {
    if (!pageId) return;
    setFavOptimistic(!favNow);
    startTransition(async () => {
      const res = await toggleFavoritePage(pageId);
      if (res) {
        setFavOptimistic(null);
        router.refresh();
      } else {
        // Revert on failure
        setFavOptimistic(null);
      }
    });
  };

  const handleSaveAsTemplate = () => {
    if (!pageId) return;
    const lastCrumb = breadcrumbs[breadcrumbs.length - 1];
    const suggested = lastCrumb?.title || "Untitled template";
    const name = prompt("Template name", suggested);
    if (!name || !name.trim()) return;
    startTransition(async () => {
      const tmpl = await createTemplateFromRow(pageId, name.trim());
      if (tmpl) {
        toast.success(`Saved "${tmpl.name}" as a template.`);
        router.refresh();
      } else {
        toast.error(
          "Could not save this row as a template. Open the parent database and try again from there.",
        );
      }
    });
  };

  const pageUrl = (page: { id: string; title?: string | null }) =>
    workspacePageHref(orgSlug, page);

  // After archive/delete, navigate to the parent page if there is one,
  // otherwise to the workspace landing page. Previously this used
  // `topLevelPages[0]?.id || ""` which produced an empty URL → 404.
  const navigateAfterRemove = () => {
    // breadcrumbs is [...ancestors, currentPage]; second-to-last is the parent.
    const parent = breadcrumbs[breadcrumbs.length - 2];
    if (parent?.id) {
      router.push(workspacePageHref(orgSlug, parent));
    } else {
      router.push(`/workspace`);
    }
  };

  // Explicit Back for a database row's full page: the breadcrumb's parent
  // crumbs collapse on narrow widths (hidden md:flex), leaving an opened row
  // with no visible way back to its database. This always-visible button
  // navigates to the parent (the database).
  const parentCrumb = breadcrumbs[breadcrumbs.length - 2];
  const goBack = () => {
    if (parentCrumb?.id) router.push(workspacePageHref(orgSlug, parentCrumb));
    else router.push("/workspace");
  };

  const handleToggleLock = () => {
    if (!pageId) return;
    const next = !lockNow;
    setLockOptimistic(next);
    startTransition(async () => {
      const ok = await setPageLock(pageId, next);
      if (!ok) {
        // Revert optimistic flip on failure.
        setLockOptimistic(!next);
      } else {
        router.refresh();
      }
    });
  };

  const handleDuplicate = () => {
    if (!pageId) return;
    startTransition(async () => {
      const copy = await duplicatePage(pageId);
      if (copy) {
        // Navigate to the duplicate so the user can rename it
        // immediately. workspacePageHref needs orgSlug + the page id.
        router.push(`/workspace/${copy.id}`);
      } else {
        toast.error("Could not duplicate this page.");
      }
    });
  };

  const handleDelete = () => {
    if (!pageId) return;
    // Soft delete — sends the page to Trash where it can be restored.
    // Hard delete lives in the Trash view's "Delete forever" action.
    //
    // Navigate to the parent the same tick the click registers, then
    // fire archivePage in the background. Without this the user sat
    // on the now-doomed page for the full archive roundtrip + sidebar
    // revalidation (~500-1500ms) before the URL changed — read as
    // "delete jaam ho gaya". On the rare server failure the page row
    // stays in the sidebar and the user can navigate back and retry.
    navigateAfterRemove();
    void archivePage(pageId);
  };

  const handleIconChange = (emoji: string | null) => {
    if (!pageId) return;
    startTransition(async () => {
      await updatePageIcon(pageId, emoji);
      setEmojiOpen(false);
      router.refresh();
    });
  };

  return (
    <header className="sticky top-0 z-10 flex h-12 items-center border-b bg-background/95 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      {/* Breadcrumb trail */}
      <nav className="flex items-center gap-1 min-w-0 overflow-hidden text-sm">
        {/* Workspace home — always-available way back to the home grid. The
            leading glyph reflects the page's scope: a lock for Private pages,
            a members icon inside a teamspace, else home. It still links to
            /workspace (accessible name stays "Workspace home"); the title
            tooltip carries the scope hint. */}
        {(() => {
          const isPrivate = currentTeamspaceId === null;
          const inTeamspace = typeof currentTeamspaceId === "string";
          const ScopeIcon = isPrivate ? Lock : inTeamspace ? Users : Home;
          const tip = isPrivate
            ? "Private · back to workspace home"
            : inTeamspace
              ? `${currentTeamspaceName || "Teamspace"} · back to workspace home`
              : "Workspace home";
          return (
            <Link
              href="/workspace"
              title={tip}
              aria-label="Workspace home"
              className="mr-0.5 flex shrink-0 items-center justify-center rounded px-1.5 py-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <ScopeIcon className="h-4 w-4" />
            </Link>
          );
        })()}
        {pageType === "database_row" && (
          <button
            type="button"
            onClick={goBack}
            title={parentCrumb ? `Back to ${parentCrumb.title}` : "Back"}
            aria-label="Back"
            className="mr-1 flex shrink-0 items-center gap-1 rounded px-1.5 py-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <ChevronLeft className="h-4 w-4" />
            <span className="hidden text-xs sm:inline">Back</span>
          </button>
        )}
        {/* Workspace root — Notion-style teamspaces dropdown. Shows the
            current teamspace name as the label, opens to a two-pane list
            (teamspaces on left, pages of the expanded teamspace on right)
            so users can hop across teamspaces without going to the sidebar. */}
        <Popover open={rootOpen} onOpenChange={setRootOpen}>
          <PopoverTrigger asChild>
            <button className="flex items-center gap-1.5 px-1.5 py-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors shrink-0 max-w-[160px]">
              <TeamspaceIcon icon={currentTeamspaceIcon} className="h-4 w-4" />
              <span className="hidden sm:inline truncate">
                {currentTeamspaceName || "Workspace"}
              </span>
            </button>
          </PopoverTrigger>
          <PopoverContent
            className="w-[calc(100vw-2rem)] max-w-[380px] p-0"
            align="start"
          >
            {teamspaces.length === 0 && favorites.length === 0 ? (
              <div className="p-4 text-sm text-muted-foreground">
                No teamspaces yet.
              </div>
            ) : (
              <div className="flex divide-x divide-border/60 max-h-[min(70vh,500px)]">
                {/* Left pane: favourites + teamspaces list */}
                <div className="w-[140px] sm:w-[170px] py-1 overflow-y-auto">
                  {favorites.length > 0 && (
                    <>
                      <div className="px-3 py-1.5 text-[11px] uppercase tracking-wide text-muted-foreground/70">
                        Favorites
                      </div>
                      <button
                        onMouseEnter={() => setFavoritesExpanded(true)}
                        onClick={() => setFavoritesExpanded(true)}
                        className={
                          "w-full flex items-center gap-2 px-3 py-1.5 text-sm text-left hover:bg-muted/60 transition-colors " +
                          (favoritesExpanded ? "bg-muted/70" : "")
                        }
                      >
                        <Star
                          weight="fill"
                          className="h-4 w-4 text-amber-500"
                        />
                        <span className="truncate flex-1">Starred</span>
                        <span className="text-xs text-muted-foreground/60 tabular-nums shrink-0">
                          {favorites.length}
                        </span>
                      </button>
                    </>
                  )}
                  <div className="px-3 py-1.5 mt-1 text-[11px] uppercase tracking-wide text-muted-foreground/70">
                    Teamspaces
                  </div>
                  {teamspaces.map((ts) => {
                    const expanded =
                      !favoritesExpanded && expandedTsId === ts.id;
                    return (
                      <button
                        key={ts.id ?? "__private"}
                        onMouseEnter={() => {
                          setExpandedTsId(ts.id);
                          setFavoritesExpanded(false);
                        }}
                        onClick={() => {
                          setExpandedTsId(ts.id);
                          setFavoritesExpanded(false);
                        }}
                        className={
                          "w-full flex items-center gap-2 px-3 py-1.5 text-sm text-left hover:bg-muted/60 transition-colors " +
                          (expanded ? "bg-muted/70" : "")
                        }
                      >
                        <TeamspaceIcon
                          icon={ts.icon}
                          className="h-4 w-4 text-muted-foreground"
                        />
                        <span className="truncate flex-1">{ts.name}</span>
                        <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/60 shrink-0" />
                      </button>
                    );
                  })}
                </div>

                {/* Right pane: favourites OR pages of expanded teamspace */}
                <div className="flex-1 py-1 min-w-0 overflow-y-auto">
                  {favoritesExpanded ? (
                    <>
                      <div className="px-3 py-1.5 text-[11px] uppercase tracking-wide text-muted-foreground/70">
                        Starred pages
                      </div>
                      {favorites.length === 0 ? (
                        <div className="px-3 py-2 text-xs text-muted-foreground/70">
                          No favourites yet.
                        </div>
                      ) : (
                        favorites.map((p) => (
                          <button
                            key={p.id}
                            onClick={() => {
                              setRootOpen(false);
                              router.push(pageUrl(p));
                            }}
                            className="w-full flex items-center gap-2 px-3 py-1.5 text-sm text-left hover:bg-muted/60 transition-colors"
                          >
                            <PageIcon
                              icon={p.icon}
                              pageType={p.page_type}
                              className="h-4 w-4 text-muted-foreground"
                            />
                            <span className="truncate">{p.title}</span>
                          </button>
                        ))
                      )}
                    </>
                  ) : (
                    (() => {
                      const ts = teamspaces.find((t) => t.id === expandedTsId);
                      if (!ts)
                        return (
                          <div className="px-3 py-2 text-xs text-muted-foreground/70">
                            Hover a teamspace to see its pages.
                          </div>
                        );
                      if (ts.pages.length === 0)
                        return (
                          <div className="px-3 py-2 text-xs text-muted-foreground/70">
                            No pages in {ts.name}.
                          </div>
                        );
                      return (
                        <>
                          <div className="px-3 py-1.5 text-[11px] uppercase tracking-wide text-muted-foreground/70 truncate">
                            {ts.name}
                          </div>
                          {ts.pages.map((p) => (
                            <button
                              key={p.id}
                              onClick={() => {
                                setRootOpen(false);
                                router.push(pageUrl(p));
                              }}
                              className="w-full flex items-center gap-2 px-3 py-1.5 text-sm text-left hover:bg-muted/60 transition-colors"
                            >
                              <PageIcon
                                icon={p.icon}
                                pageType={p.page_type}
                                className="h-4 w-4 text-muted-foreground"
                              />
                              <span className="truncate">{p.title}</span>
                            </button>
                          ))}
                        </>
                      );
                    })()
                  )}
                </div>
              </div>
            )}
          </PopoverContent>
        </Popover>

        {/* Breadcrumb items */}
        {breadcrumbs.map((crumb, idx) => {
          const isLast = idx === breadcrumbs.length - 1;

          return (
            <div
              key={crumb.id}
              className={
                "flex items-center gap-1 min-w-0 " +
                (isLast ? "" : "hidden md:flex")
              }
            >
              <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/60 shrink-0" />
              {isLast ? (
                <span
                  className="flex items-center gap-1.5 px-1.5 py-1 text-foreground font-medium truncate"
                  title={crumb.title}
                >
                  {pageId && (
                    <Popover open={emojiOpen} onOpenChange={setEmojiOpen}>
                      <PopoverTrigger asChild>
                        <button
                          className="hover:bg-muted rounded p-0.5 transition-colors shrink-0"
                          title="Change icon"
                        >
                          <PageIcon icon={pageIcon} className="h-4 w-4" />
                        </button>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-2" align="start">
                        <div className="grid grid-cols-10 gap-1">
                          {EMOJI_OPTIONS.map((emoji) => (
                            <button
                              key={emoji}
                              className="h-7 w-7 flex items-center justify-center rounded hover:bg-muted transition-colors text-sm"
                              onClick={() => handleIconChange(emoji)}
                            >
                              {emoji}
                            </button>
                          ))}
                        </div>
                        {pageIcon && (
                          <button
                            className="mt-2 w-full text-xs text-muted-foreground hover:text-foreground py-1"
                            onClick={() => handleIconChange(null)}
                          >
                            Remove icon
                          </button>
                        )}
                      </PopoverContent>
                    </Popover>
                  )}
                  {!pageId && (
                    <PageIcon icon={crumb.icon} className="h-4 w-4 shrink-0" />
                  )}
                  <span className="truncate">{crumb.title}</span>
                </span>
              ) : (
                <Link
                  href={pageUrl(crumb)}
                  title={crumb.title}
                  className="flex items-center gap-1.5 px-1.5 py-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors truncate"
                >
                  <PageIcon icon={crumb.icon} className="h-4 w-4 shrink-0" />
                  <span className="truncate max-w-[120px]">{crumb.title}</span>
                </Link>
              )}
            </div>
          );
        })}
      </nav>

      {/* Right side actions */}
      <div className="flex items-center gap-1 sm:gap-2 ml-auto shrink-0">
        {pageId && (
          <ShareDialog
            pageId={pageId}
            pageTitle={
              breadcrumbs[breadcrumbs.length - 1]?.title ?? "Untitled"
            }
          />
        )}
        {pageId && (
          <button
            onClick={handleToggleFavorite}
            disabled={isPending}
            title={favNow ? "Remove from favorites" : "Add to favorites"}
            className={
              "h-7 w-7 flex items-center justify-center rounded-md transition-colors " +
              (favNow
                ? "text-amber-500 hover:bg-muted"
                : "text-muted-foreground hover:text-foreground hover:bg-muted")
            }
          >
            <Star className="h-4 w-4" weight={favNow ? "fill" : "regular"} />
          </button>
        )}
        {pageId && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="h-7 w-7 flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors">
                <MoreHorizontal className="h-4 w-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              {onToggleHistory && pageType !== "database" && (
                <>
                  <DropdownMenuItem onClick={onToggleHistory}>
                    <History className="h-4 w-4 mr-2" />
                    Page history
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                </>
              )}
              {pageType === "database_row" && (
                <>
                  <DropdownMenuItem
                    onClick={handleSaveAsTemplate}
                    disabled={isPending}
                  >
                    <LayoutTemplate className="h-4 w-4 mr-2" />
                    Save as template
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                </>
              )}
              {/* Export — Markdown for regular pages, CSV for databases.
                  Triggers a client-side download via Blob. */}
              {pageType !== "database" && (
                <DropdownMenuItem
                  onClick={async () => {
                    try {
                      const result = await exportPageAsMarkdown(pageId);
                      if (!result) {
                        const { toast } = await import("sonner");
                        toast.error(
                          "Couldn't export this page — you may not have access, or the page lives in a different org.",
                        );
                        return;
                      }
                      downloadText(result.filename, result.content);
                    } catch (err) {
                      console.error("[Export as Markdown] failed", err);
                      const { toast } = await import("sonner");
                      toast.error(
                        `Export failed: ${err instanceof Error ? err.message : "Unknown error"}`,
                      );
                    }
                  }}
                  disabled={isPending}
                >
                  <Download className="h-4 w-4 mr-2" />
                  Export as Markdown
                </DropdownMenuItem>
              )}
              {pageType === "database" && (
                <DropdownMenuItem
                  onClick={async () => {
                    try {
                      const result = await exportDatabaseAsCsv(pageId);
                      if (!result) {
                        const { toast } = await import("sonner");
                        toast.error(
                          "Couldn't export this database — you may not have access, or it lives in a different org.",
                        );
                        return;
                      }
                      downloadText(result.filename, result.content);
                    } catch (err) {
                      console.error("[Export as CSV] failed", err);
                      const { toast } = await import("sonner");
                      toast.error(
                        `Export failed: ${err instanceof Error ? err.message : "Unknown error"}`,
                      );
                    }
                  }}
                  disabled={isPending}
                >
                  <Download className="h-4 w-4 mr-2" />
                  Export as CSV
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={handleDuplicate} disabled={isPending}>
                <Copy className="h-4 w-4 mr-2" />
                Duplicate
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => setMoveDialogOpen(true)}
                disabled={isPending}
              >
                <FolderOpen className="h-4 w-4 mr-2" />
                Move to teamspace
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => setCustomizeOpen(true)}
                disabled={isPending}
              >
                <Sliders className="h-4 w-4 mr-2" />
                Customize page
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={handleToggleLock}
                disabled={isPending}
              >
                {lockNow ? (
                  <>
                    <LockOpen className="h-4 w-4 mr-2" />
                    Unlock page
                  </>
                ) : (
                  <>
                    <Lock className="h-4 w-4 mr-2" />
                    Lock page
                  </>
                )}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-destructive focus:text-destructive"
                onClick={handleDelete}
                disabled={isPending}
              >
                <Trash2 className="h-4 w-4 mr-2" />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        {members.length > 0 && (
          <div className="hidden sm:flex">
            <AvatarStack members={members} currentUserId={currentUserId} />
          </div>
        )}
        <NotificationBell />
        {actions}
      </div>
      {pageId && (
        <MoveToTeamspaceDialog
          open={moveDialogOpen}
          onOpenChange={setMoveDialogOpen}
          pageId={pageId}
        />
      )}
      {pageId && (
        <CustomizePageDialog
          open={customizeOpen}
          onOpenChange={setCustomizeOpen}
          pageId={pageId}
          initial={customize ?? {}}
        />
      )}
    </header>
  );
}

// Client-side file download. Safe to call from any event handler —
// creates a Blob, temporarily anchors it, clicks it, revokes the URL.
function downloadText(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
