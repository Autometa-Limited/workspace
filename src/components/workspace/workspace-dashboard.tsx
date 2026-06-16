"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { FileText } from "@phosphor-icons/react/dist/csr/FileText";
import { Database } from "@phosphor-icons/react/dist/csr/Database";
import { Plus } from "@phosphor-icons/react/dist/csr/Plus";
import { CircleNotch } from "@phosphor-icons/react/dist/csr/CircleNotch";
import { CaretRight as ChevronRight } from "@phosphor-icons/react/dist/csr/CaretRight";
import { FolderOpen } from "@phosphor-icons/react/dist/csr/FolderOpen";
import { X } from "@phosphor-icons/react/dist/csr/X";
import { Star } from "@phosphor-icons/react/dist/csr/Star";
import { SquaresFour as LayoutTemplate } from "@phosphor-icons/react/dist/csr/SquaresFour";
import {
  DndContext,
  type DragEndEvent,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { NewFromTemplatePicker } from "./new-from-template-picker";
import { WorkspaceThemePicker } from "./workspace-theme-picker";
import { useConfirm } from "./confirm-dialog";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { workspacePageHref } from "@/lib/utils/page-slug";
import { RenderStoredIcon } from "./render-stored-icon";
import {
  createPage,
  createDatabase,
  createTeamspace,
  deleteTeamspace,
  movePage,
} from "@/lib/actions/workspace";
import { broadcastWorkspaceTreeChanged } from "@/lib/workspace/tree-broadcast";
import type {
  WorkspacePage,
  WorkspaceTeamspace,
} from "@/lib/actions/workspace";

interface WorkspaceDashboardProps {
  pages: WorkspacePage[];
  teamspaces: WorkspaceTeamspace[];
  favoritePages?: WorkspacePage[];
  orgSlug: string;
  initialTeamspaceId?: string;
  /** Per-user workspace theme id, server-fetched in the page route.
   *  Drives the Theme picker's initial selection. */
  initialThemeId: string;
}

// Grid card that is both a drag source (this page can be reparented) and,
// for page-type cards, a drop target (another page can be dropped onto
// this one to reparent under it). Databases are draggable but not
// droppable — they hold rows, not pages.
function DashboardPageCard({
  page,
  orgSlug,
}: {
  page: WorkspacePage;
  orgSlug: string;
}) {
  const Icon = page.page_type === "database" ? Database : FileText;
  const hasIcon = !!page.icon;
  const hasCover = !!page.cover_url;

  const {
    attributes: dragAttrs,
    listeners: dragListeners,
    setNodeRef: setDragRef,
    isDragging,
  } = useDraggable({ id: page.id });
  const { setNodeRef: setDropRef, isOver } = useDroppable({
    id: page.id,
    // Pages can host child pages/databases. Databases cannot host pages
    // (their children are rows, surfaced via the row editor instead), so
    // disable them as drop targets to avoid silently rejected drops.
    disabled: page.page_type !== "page",
  });
  const setRef = (node: HTMLElement | null) => {
    setDragRef(node);
    setDropRef(node);
  };

  return (
    <div
      ref={setRef}
      {...dragAttrs}
      {...dragListeners}
      className={`relative rounded-lg ${
        isOver ? "ring-2 ring-primary ring-offset-2 ring-offset-background" : ""
      } ${isDragging ? "opacity-50" : ""}`}
    >
      <Link
        href={workspacePageHref(orgSlug, page)}
        className="group flex flex-col rounded-lg border hover:border-primary/50 hover:shadow-md transition-all overflow-hidden bg-card"
      >
        {/* Cover thumbnail */}
        <div
          className="h-20 w-full shrink-0"
          style={
            hasCover
              ? page.cover_url!.startsWith("http")
                ? {
                    backgroundImage: `url(${page.cover_url})`,
                    backgroundSize: "cover",
                    backgroundPosition: "center",
                  }
                : { background: page.cover_url! }
              : undefined
          }
        >
          {!hasCover && (
            <div className="h-full bg-muted/40 flex items-center justify-center">
              <Icon className="h-8 w-8 text-muted-foreground/20" />
            </div>
          )}
        </div>

        {/* Page info */}
        <div className="px-3 pb-3 pt-2 flex-1 min-w-0">
          {hasIcon && (
            <span className="text-2xl leading-none block -mt-5 mb-1">
              <RenderStoredIcon value={page.icon} size={28} />
            </span>
          )}
          <h3 className="text-sm font-medium truncate group-hover:text-primary transition-colors m-0">
            {page.title || "Untitled"}
          </h3>
          <p className="text-xs text-muted-foreground capitalize mt-0.5">
            {page.page_type}
          </p>
        </div>
      </Link>
    </div>
  );
}

export function WorkspaceDashboard({
  pages,
  teamspaces,
  favoritePages = [],
  orgSlug,
  initialTeamspaceId,
  initialThemeId,
}: WorkspaceDashboardProps) {
  const router = useRouter();
  const confirm = useConfirm();
  const [isPending, startTransition] = useTransition();
  const [activeTeamspaceId, setActiveTeamspaceId] = useState(
    initialTeamspaceId || teamspaces[0]?.id || "",
  );

  const filteredPages = activeTeamspaceId
    ? pages.filter((p) => p.teamspace_id === activeTeamspaceId)
    : pages;

  // dnd-kit: 8px activation distance keeps card clicks alive — without
  // it, every card click would be hijacked by the drag sensor and the
  // page would never open. Mirrors the sidebar tree pattern.
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
  );

  // Reparent on drop: active.id = the card the user dragged, over.id =
  // the card it landed on (always a page — databases are disabled drop
  // targets in DashboardPageCard). movePage handles cycle detection
  // server-side, so we fire-and-forget and refresh on success.
  const onDragEnd = (e: DragEndEvent) => {
    const draggedId = String(e.active?.id ?? "");
    const overId = e.over?.id ? String(e.over.id) : null;
    if (!draggedId || !overId) return;
    if (draggedId === overId) return;
    void movePage(draggedId, overId).then((ok) => {
      if (ok) {
        broadcastWorkspaceTreeChanged();
        router.refresh();
      }
    });
  };

  const [templatePickerOpen, setTemplatePickerOpen] = useState(false);

  const [isCreating, setIsCreating] = useState(false);

  // Dedicated to the "New Page" button so its spinner only reflects page
  // creation — not every unrelated transition that also flips isPending.
  const [creatingPage, setCreatingPage] = useState(false);

  // Optimistic navigation — pre-allocate the page id, push to its URL
  // the same tick the click registers, fire createPage in the background.
  // Without this the dashboard "+ New page" sat for the full insert +
  // layout revalidation before navigating, which read as "click did
  // nothing" until the new route suddenly appeared. Database creation
  // keeps the await — createDatabase is three sequential inserts
  // (page + Title property + default view) and navigating before
  // properties/views land would render an empty database.
  const handleNewPage = () => {
    const newId = crypto.randomUUID();
    // Wrap the whole create+navigate in a transition so `isPending` stays
    // true from the click until the new page is ready — the button shows a
    // spinner and React keeps the dashboard on screen (instead of a blank
    // flash) until the destination route can render. Without this the
    // optimistic push read as "nothing happened" for the second or two the
    // insert + route load took.
    setCreatingPage(true);
    startTransition(async () => {
      try {
        router.push(
          workspacePageHref(orgSlug, { id: newId, title: "Untitled" }),
        );
        // Server action revalidates the data cache via revalidatePath, but the
        // client Router Cache still serves the dashboard/sidebar's pre-create
        // RSC payload until something busts it. router.refresh() after the
        // insert settles flushes that cache so the sidebar tree + dashboard
        // tiles pick up the new page on the next render without a hard reload.
        const created = await createPage(
          null,
          "Untitled",
          "page",
          activeTeamspaceId || undefined,
          newId,
        );
        if (!created) {
          // The optimistic push already moved us to the new URL, but the row
          // never landed. Surface it loudly instead of leaving the user on a
          // blank page wondering what happened.
          toast.error("Couldn't create the page", {
            id: "page-create-failed",
            description: "It didn't save. Please try again.",
          });
          return;
        }
        broadcastWorkspaceTreeChanged();
        router.refresh();
      } finally {
        setCreatingPage(false);
      }
    });
  };

  const handleNewDatabase = async () => {
    if (isCreating) return;
    setIsCreating(true);
    try {
      const db = await createDatabase(
        null,
        "Untitled Database",
        undefined,
        activeTeamspaceId || undefined,
      );
      if (db) {
        broadcastWorkspaceTreeChanged();
        router.push(workspacePageHref(orgSlug, db));
      } else {
        toast.error(
          "Could not create the database. Check the browser console for details.",
        );
      }
    } finally {
      setIsCreating(false);
    }
  };

  const handleDeleteTeamspace = async (tsId: string) => {
    if (
      !(await confirm({
        title: "Delete this teamspace?",
        description: "Pages will be unlinked but not deleted.",
        destructive: true,
        confirmLabel: "Delete",
      }))
    )
      return;
    startTransition(async () => {
      await deleteTeamspace(tsId);
      if (activeTeamspaceId === tsId) {
        setActiveTeamspaceId(teamspaces.find((t) => t.id !== tsId)?.id || "");
      }
      broadcastWorkspaceTreeChanged();
      router.refresh();
    });
  };

  const handleNewTeamspace = () => {
    startTransition(async () => {
      const ts = await createTeamspace("New Teamspace");
      if (ts) {
        setActiveTeamspaceId(ts.id);
        broadcastWorkspaceTreeChanged();
        router.refresh();
      }
    });
  };

  return (
    <div className="max-w-3xl mx-auto px-6 py-10">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Workspace</h1>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleNewPage}
            disabled={isCreating || isPending}
          >
            {creatingPage ? (
              <CircleNotch className="h-4 w-4 mr-1.5 animate-spin" />
            ) : (
              <Plus className="h-4 w-4 mr-1.5" />
            )}
            {creatingPage ? "Creating…" : "New Page"}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleNewDatabase}
            disabled={isCreating || isPending}
          >
            <Plus className="h-4 w-4 mr-1.5" />
            New Database
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setTemplatePickerOpen(true)}
            disabled={isCreating || isPending}
            title="Create a new page from an existing template"
          >
            <LayoutTemplate className="h-4 w-4 mr-1.5" />
            From template
          </Button>
          <WorkspaceThemePicker initialThemeId={initialThemeId} />
        </div>
      </div>

      <NewFromTemplatePicker
        open={templatePickerOpen}
        onOpenChange={setTemplatePickerOpen}
        orgSlug={orgSlug}
      />

      {/* Favourites strip — surfaces starred pages above the teamspace
          tabs so they're the first thing the viewer sees on landing. */}
      {favoritePages.length > 0 && (
        <div className="mb-6">
          <div className="flex items-center gap-1.5 mb-2">
            <Star
              weight="fill"
              className="h-3.5 w-3.5 text-amber-500 shrink-0"
            />
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground/60">
              Favorites
            </p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
            {favoritePages.map((page) => {
              const Icon = page.page_type === "database" ? Database : FileText;
              return (
                <Link
                  key={page.id}
                  href={workspacePageHref(orgSlug, page)}
                  className="group flex items-center gap-2 px-3 py-2 rounded-md border bg-card hover:border-primary/50 hover:shadow-sm transition-all min-w-0"
                >
                  {page.icon ? (
                    <span className="shrink-0 inline-flex items-center">
                      <RenderStoredIcon value={page.icon} size={16} />
                    </span>
                  ) : (
                    <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
                  )}
                  <span className="truncate text-sm group-hover:text-primary transition-colors">
                    {page.title || "Untitled"}
                  </span>
                </Link>
              );
            })}
          </div>
        </div>
      )}

      {/* Teamspace tabs */}
      {teamspaces.length > 0 && (
        <div className="flex items-center gap-1 mb-6 border-b">
          {teamspaces.map((ts) => (
            <button
              key={ts.id}
              onClick={() => setActiveTeamspaceId(ts.id)}
              className={`group flex items-center gap-1.5 px-3 py-2 text-sm font-medium border-b-2 transition-colors ${
                activeTeamspaceId === ts.id
                  ? "border-foreground text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              <FolderOpen className="h-4 w-4 shrink-0 text-muted-foreground" />
              {ts.name}
              <X
                className="h-3 w-3 ml-1 opacity-0 group-hover:opacity-50 hover:!opacity-100 transition-opacity cursor-pointer"
                onClick={(e) => {
                  e.stopPropagation();
                  handleDeleteTeamspace(ts.id);
                }}
              />
            </button>
          ))}
          <button
            onClick={handleNewTeamspace}
            disabled={isPending}
            className="flex items-center gap-1 px-2 py-2 text-sm text-muted-foreground/50 hover:text-muted-foreground border-b-2 border-transparent transition-colors"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {filteredPages.length === 0 ? (
        <div className="text-center py-20 text-muted-foreground">
          <p className="text-lg mb-2">No pages yet</p>
          <p className="text-sm">
            Create your first page or database to get started.
          </p>
        </div>
      ) : (
        <DndContext sensors={sensors} onDragEnd={onDragEnd}>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {filteredPages.map((page) => (
              <DashboardPageCard key={page.id} page={page} orgSlug={orgSlug} />
            ))}
          </div>
        </DndContext>
      )}
    </div>
  );
}
