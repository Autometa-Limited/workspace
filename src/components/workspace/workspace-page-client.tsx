"use client";

import {
  useState,
  useTransition,
  useMemo,
  useEffect,
  useCallback,
  useContext,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { EmptyPageActions } from "@/components/workspace/empty-page-actions";
import type {
  WorkspacePage,
  DatabaseProperty,
  DatabaseView,
  DatabaseTemplate,
} from "@/lib/actions/workspace";
import {
  createPage,
  createDatabaseView,
  updateDatabaseView,
  deleteDatabaseView,
  updatePageTitle,
  updatePageIcon,
  updatePageCover,
  uploadWorkspaceFile,
  createDatabaseRow,
  createDatabaseRowFromTemplate,
  archivePage,
} from "@/lib/actions/workspace";
import type { SimplePerson } from "@/lib/types/people";
import {
  filterSortSearchRows,
  type ViewFilter,
} from "@/lib/workspace/database-rows-pipeline";
import { broadcastWorkspaceTreeChanged } from "@/lib/workspace/tree-broadcast";
import { cn } from "@/lib/utils";
import { useGlobalLoading } from "@/components/ui/global-loading-bar";
// Default Pipeline view is Table — keep it eager so first paint isn't
// blocked by a chunk fetch. Other views are user-opt-in, lazy-load them.
import { DatabaseTableView } from "./database-table-view";
import { BacklinksSection } from "./backlinks-section";
import { PageTitleOverrideContext } from "./workspace-page-layout";
import { RenderStoredIcon } from "./render-stored-icon";
import { FIGURE_LENS_EVENT, type FigureLensDetail } from "./mention";
import { useCommentHighlights } from "./comment-highlights";
import {
  computeAnchorFromSelection,
  type CommentAnchor,
} from "@/lib/utils/comment-anchor";
import { cacheSet } from "@/lib/cache/idb";
import { cacheKeys } from "@/lib/cache/keys";
import dynamic from "next/dynamic";

// Editor stack — already lazy. BlockNote+Yjs is the heaviest tree (~1MB).
const BlockEditor = dynamic(
  () => import("./block-editor").then((m) => m.BlockEditor),
  { ssr: false, loading: () => <div className="p-6 animate-pulse h-32" /> },
);
const CollaborativeRoomLazy = dynamic(
  () => import("./liveblocks-provider").then((m) => m.CollaborativeRoom),
  { ssr: false },
);

// Heavy chunks that only render in specific user flows — lazy so they
// don't bloat the initial workspace bundle.
const DatabaseBoardView = dynamic(
  () => import("./database-board-view").then((m) => m.DatabaseBoardView),
  { ssr: false, loading: () => <div className="p-6 animate-pulse h-64" /> },
);
const DatabaseCalendarView = dynamic(
  () => import("./database-calendar-view").then((m) => m.DatabaseCalendarView),
  { ssr: false, loading: () => <div className="p-6 animate-pulse h-64" /> },
);
const DatabaseGalleryView = dynamic(
  () => import("./database-gallery-view").then((m) => m.DatabaseGalleryView),
  { ssr: false, loading: () => <div className="p-6 animate-pulse h-64" /> },
);
const DatabaseListView = dynamic(
  () => import("./database-list-view").then((m) => m.DatabaseListView),
  { ssr: false, loading: () => <div className="p-4 animate-pulse h-32" /> },
);
const DatabaseTimelineView = dynamic(
  () => import("./database-timeline-view").then((m) => m.DatabaseTimelineView),
  { ssr: false, loading: () => <div className="p-6 animate-pulse h-64" /> },
);
const CommentsSidebar = dynamic(
  () => import("./comments-sidebar").then((m) => m.CommentsSidebar),
  { ssr: false },
);
const TemplateManager = dynamic(
  () => import("./template-manager").then((m) => m.TemplateManager),
  { ssr: false },
);
const TemplatePicker = dynamic(
  () => import("./template-picker").then((m) => m.TemplatePicker),
  { ssr: false },
);
const IconPicker = dynamic(
  () => import("./icon-picker").then((m) => m.IconPicker),
  { ssr: false },
);
const SubpageTemplateConfig = dynamic(
  () =>
    import("./subpage-template-config").then((m) => m.SubpageTemplateConfig),
  { ssr: false },
);
import { StaticBlocksPreview } from "./static-blocks-preview";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmbedSafeSelect } from "./embed-safe-menu";
import { Table as Table2 } from "@phosphor-icons/react/dist/csr/Table";
import { Columns as Columns3 } from "@phosphor-icons/react/dist/csr/Columns";
import { Calendar } from "@phosphor-icons/react/dist/csr/Calendar";
import { SquaresFour as GalleryIcon } from "@phosphor-icons/react/dist/csr/SquaresFour";
import { List as ListIcon } from "@phosphor-icons/react/dist/csr/List";
import { ChartBar as TimelineIcon } from "@phosphor-icons/react/dist/csr/ChartBar";
import { Database } from "@phosphor-icons/react/dist/csr/Database";
import { FileText } from "@phosphor-icons/react/dist/csr/FileText";
import { Plus } from "@phosphor-icons/react/dist/csr/Plus";
import { PencilSimple as Pencil } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { Trash as Trash2 } from "@phosphor-icons/react/dist/csr/Trash";
import { DotsThree as MoreHorizontal } from "@phosphor-icons/react/dist/csr/DotsThree";
import { Funnel as Filter } from "@phosphor-icons/react/dist/csr/Funnel";
import { ArrowsDownUp as ArrowUpDown } from "@phosphor-icons/react/dist/csr/ArrowsDownUp";
import { CaretDown } from "@phosphor-icons/react/dist/csr/CaretDown";
import { ChatCircle as MessageSquare } from "@phosphor-icons/react/dist/csr/ChatCircle";
import { MagnifyingGlass as Search } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import { X } from "@phosphor-icons/react/dist/csr/X";
import { Files } from "@phosphor-icons/react/dist/csr/Files";
import { Image as ImageIcon } from "@phosphor-icons/react/dist/csr/Image";
import { Smiley as Smile } from "@phosphor-icons/react/dist/csr/Smiley";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { parsePropertyOptions } from "./property-utils";
import { workspacePageHref } from "@/lib/utils/page-slug";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

interface InlineDatabase {
  page: WorkspacePage;
  properties: DatabaseProperty[];
  rows: WorkspacePage[];
  values: Record<string, Record<string, unknown>>;
  views: DatabaseView[];
  templates?: DatabaseTemplate[];
}

interface WorkspacePageClientProps {
  page: WorkspacePage;
  properties?: DatabaseProperty[];
  rows?: WorkspacePage[];
  values?: Record<string, Record<string, unknown>>;
  // When false, `rows`/`values` are only the first page (large database); the
  // client pulls the full set in the background. Undefined/true = complete.
  rowsComplete?: boolean;
  views?: DatabaseView[];
  people?: SimplePerson[];
  childPages?: WorkspacePage[];
  inlineDatabases?: InlineDatabase[];
  childDatabaseStubs?: WorkspacePage[];
  orgSlug: string;
  breadcrumbs: { id: string; title: string; icon?: string | null }[];
  currentUserId?: string;
  currentUserName?: string;
  initialThreadsState?: string | null;
  commentCount?: number;
  workspacePages?: { id: string; title: string; icon: string | null }[];
  templates?: DatabaseTemplate[];
  backlinks?: WorkspacePage[];
  parentPageType?: string | null;
}

const COVER_GRADIENTS = [
  "linear-gradient(135deg, #667eea 0%, #764ba2 100%)",
  "linear-gradient(135deg, #f093fb 0%, #f5576c 100%)",
  "linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)",
  "linear-gradient(135deg, #43e97b 0%, #38f9d7 100%)",
  "linear-gradient(135deg, #fa709a 0%, #fee140 100%)",
  "linear-gradient(135deg, #a18cd1 0%, #fbc2eb 100%)",
  "linear-gradient(135deg, #f6d365 0%, #fda085 100%)",
  "linear-gradient(135deg, #e0c3fc 0%, #8ec5fc 100%)",
  "linear-gradient(135deg, #0093E9 0%, #80D0C7 100%)",
  "linear-gradient(to right, #434343 0%, black 100%)",
  "linear-gradient(135deg, #2c3e50, #3498db)",
  "linear-gradient(135deg, #1a1a2e, #16213e)",
];

function CoverPicker({
  onSelect,
  pageId,
}: {
  onSelect: (cover: string) => void;
  pageId?: string;
}) {
  const [tab, setTab] = useState<"gradients" | "upload">("gradients");
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      if (pageId) fd.append("pageId", pageId);
      const res = await uploadWorkspaceFile(fd);
      if (!res?.url) {
        setError("Upload failed");
        return;
      }
      onSelect(res.url);
    } catch (err) {
      console.error("[CoverPicker] upload failed", err);
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
      // Reset the input so re-selecting the same file fires onChange.
      e.target.value = "";
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex border-b border-border/60">
        <button
          onClick={() => setTab("gradients")}
          className={cn(
            "text-xs font-medium px-2.5 py-1.5 border-b-2 -mb-px transition-colors",
            tab === "gradients"
              ? "border-primary text-foreground"
              : "border-transparent text-muted-foreground hover:text-foreground",
          )}
        >
          Gradients
        </button>
        <button
          onClick={() => setTab("upload")}
          className={cn(
            "text-xs font-medium px-2.5 py-1.5 border-b-2 -mb-px transition-colors",
            tab === "upload"
              ? "border-primary text-foreground"
              : "border-transparent text-muted-foreground hover:text-foreground",
          )}
        >
          Upload
        </button>
      </div>
      {tab === "gradients" && (
        <div className="grid grid-cols-4 gap-1.5">
          {COVER_GRADIENTS.map((gradient) => (
            <button
              key={gradient}
              onClick={() => onSelect(gradient)}
              className="h-10 rounded-md hover:ring-2 hover:ring-primary transition-all"
              style={{ background: gradient }}
            />
          ))}
        </div>
      )}
      {tab === "upload" && (
        <div className="space-y-2">
          <label className="block">
            <span className="text-xs text-muted-foreground block mb-1.5">
              JPG, PNG, GIF, or WebP. Wide aspect (3:1 or 4:1) looks best.
            </span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/gif,image/webp"
              onChange={handleFile}
              disabled={uploading}
              className="block w-full text-xs file:mr-3 file:py-1 file:px-3 file:rounded-md file:border file:bg-muted file:text-xs hover:file:bg-muted/80 cursor-pointer disabled:opacity-50"
            />
          </label>
          {uploading && (
            <div className="text-xs text-muted-foreground">Uploading…</div>
          )}
          {error && <div className="text-xs text-destructive">{error}</div>}
        </div>
      )}
    </div>
  );
}

const viewIcons: Record<string, typeof Table2> = {
  table: Table2,
  board: Columns3,
  calendar: Calendar,
  gallery: GalleryIcon,
  list: ListIcon,
  timeline: TimelineIcon,
};

// Add View dialog
function AddViewDialog({
  databaseId,
  open,
  onOpenChange,
  onCreated,
  properties,
}: {
  databaseId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (viewId: string) => void;
  properties?: DatabaseProperty[];
}) {
  const [name, setName] = useState("");
  const [type, setType] = useState<
    "table" | "board" | "calendar" | "gallery" | "list" | "timeline"
  >("table");
  const [dateProperty, setDateProperty] = useState("");
  const [groupByProperty, setGroupByProperty] = useState("");
  const [isPending, startTransition] = useTransition();

  const dateProps = (properties || []).filter((p) => p.type === "date");
  const groupByProps = (properties || []).filter(
    (p) => p.type === "select" || p.type === "status",
  );

  const handleCreate = () => {
    if (!name.trim()) return;
    const config: Record<string, string> = {};
    if (type === "calendar" && dateProperty) {
      config.dateProperty = dateProperty;
    }
    if (type === "board" && groupByProperty) {
      config.groupBy = groupByProperty;
    }
    if (type === "timeline") {
      if (dateProperty) config.startDate = dateProperty;
      if (groupByProperty) config.endDate = groupByProperty;
    }
    startTransition(async () => {
      const view = await createDatabaseView(databaseId, {
        name: name.trim(),
        type,
        config,
      });
      if (view) {
        setName("");
        setType("table");
        setGroupByProperty("");
        onOpenChange(false);
        onCreated(view.id);
      }
    });
  };

  return (
    // modal={false} so the dialog is focus-safe inside an inline-DB embed
    // (ProseMirror). A modal dialog's focus-trap/scroll-lock fights the editor
    // and makes the embedded table jump/"reload" — same fix the table-view
    // dialogs already use (Configure rollup / Edit options / Add Property).
    <Dialog open={open} onOpenChange={onOpenChange} modal={false}>
      <DialogContent className="sm:max-w-[360px]">
        <DialogHeader>
          <DialogTitle>Add View</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <Input
            placeholder="View name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus
            onKeyDown={(e) => {
              if (e.key === "Enter") handleCreate();
            }}
          />
          <EmbedSafeSelect
            value={type}
            onValueChange={(v) =>
              setType(
                v as
                  | "table"
                  | "board"
                  | "calendar"
                  | "gallery"
                  | "list"
                  | "timeline",
              )
            }
            options={[
              { value: "table", label: "Table" },
              { value: "board", label: "Board" },
              { value: "calendar", label: "Calendar" },
              { value: "gallery", label: "Gallery" },
              { value: "list", label: "List" },
              { value: "timeline", label: "Timeline" },
            ]}
          />
          {type === "board" && groupByProps.length > 0 && (
            <EmbedSafeSelect
              value={groupByProperty}
              onValueChange={setGroupByProperty}
              placeholder="Group by (optional)"
              options={groupByProps.map((p) => ({
                value: p.name,
                label: p.name,
              }))}
            />
          )}
          {type === "calendar" && dateProps.length > 0 && (
            <EmbedSafeSelect
              value={dateProperty}
              onValueChange={setDateProperty}
              placeholder="Select date property"
              options={dateProps.map((p) => ({ value: p.id, label: p.name }))}
            />
          )}
          {type === "timeline" && dateProps.length > 0 && (
            <>
              <EmbedSafeSelect
                value={dateProperty}
                onValueChange={setDateProperty}
                placeholder="Start date property"
                options={dateProps.map((p) => ({
                  value: p.name,
                  label: p.name,
                }))}
              />
              <EmbedSafeSelect
                value={groupByProperty || "__none__"}
                onValueChange={(v) =>
                  setGroupByProperty(v === "__none__" ? "" : v)
                }
                placeholder="End date property (optional)"
                options={[
                  { value: "__none__", label: "None" },
                  ...dateProps.map((p) => ({ value: p.name, label: p.name })),
                ]}
              />
            </>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={handleCreate}
            disabled={
              !name.trim() ||
              isPending ||
              (type === "calendar" && dateProps.length > 0 && !dateProperty)
            }
          >
            Add
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// View tabs with add/context menus
function ViewTabsBar({
  databaseId,
  views,
  activeViewId,
  onViewChange,
  properties,
}: {
  databaseId: string;
  views: DatabaseView[];
  activeViewId: string;
  onViewChange: (id: string) => void;
  properties?: DatabaseProperty[];
}) {
  const router = useRouter();
  const [addViewOpen, setAddViewOpen] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [isPending, startTransition] = useTransition();

  const handleRenameBlur = (viewId: string) => {
    if (
      renameValue.trim() &&
      renameValue !== views.find((v) => v.id === viewId)?.name
    ) {
      startTransition(async () => {
        await updateDatabaseView(viewId, { name: renameValue.trim() });
        router.refresh();
      });
    }
    setRenamingId(null);
  };

  return (
    <div className="flex items-center gap-1 overflow-x-auto max-w-full scrollbar-thin">
      <Tabs value={activeViewId} onValueChange={onViewChange}>
        <TabsList className="h-8">
          {views.map((view) => {
            const Icon = viewIcons[view.type] || Table2;

            if (renamingId === view.id) {
              return (
                <div key={view.id} className="inline-flex items-center px-2">
                  <input
                    autoFocus
                    className="text-xs bg-transparent border-b border-primary outline-none w-20"
                    value={renameValue}
                    onChange={(e) => setRenameValue(e.target.value)}
                    onBlur={() => handleRenameBlur(view.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter")
                        (e.target as HTMLInputElement).blur();
                      if (e.key === "Escape") setRenamingId(null);
                    }}
                  />
                </div>
              );
            }

            return (
              <div
                key={view.id}
                className="group/tab relative inline-flex items-center"
              >
                <TabsTrigger value={view.id} className="text-xs gap-1.5 pr-6">
                  <Icon className="h-3.5 w-3.5" />
                  {view.name}
                </TabsTrigger>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      className="absolute right-1 top-1/2 -translate-y-1/2 h-4 w-4 flex items-center justify-center rounded opacity-0 group-hover/tab:opacity-100 hover:bg-muted transition-opacity"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <MoreHorizontal className="h-3 w-3" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-36">
                    <DropdownMenuItem
                      onClick={() => {
                        setRenamingId(view.id);
                        setRenameValue(view.name);
                      }}
                    >
                      <Pencil className="h-4 w-4 mr-2" />
                      Rename
                    </DropdownMenuItem>
                    {views.length > 1 && (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          className="text-destructive focus:text-destructive"
                          onClick={() => {
                            startTransition(async () => {
                              await deleteDatabaseView(view.id);
                              if (
                                activeViewId === view.id &&
                                views.length > 1
                              ) {
                                const other = views.find(
                                  (v) => v.id !== view.id,
                                );
                                if (other) onViewChange(other.id);
                              }
                              router.refresh();
                            });
                          }}
                          disabled={isPending}
                        >
                          <Trash2 className="h-4 w-4 mr-2" />
                          Delete
                        </DropdownMenuItem>
                      </>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            );
          })}
        </TabsList>
      </Tabs>
      <button
        className="h-6 w-6 flex items-center justify-center rounded text-muted-foreground/50 hover:text-muted-foreground hover:bg-muted/50 transition-colors"
        onClick={() => setAddViewOpen(true)}
        title="Add view"
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
      <AddViewDialog
        databaseId={databaseId}
        open={addViewOpen}
        onOpenChange={setAddViewOpen}
        properties={properties}
        onCreated={(id) => {
          onViewChange(id);
          router.refresh();
        }}
      />
    </div>
  );
}

const FILTER_OPERATORS = [
  { value: "equals", label: "is" },
  { value: "not_equals", label: "is not" },
  { value: "contains", label: "contains" },
  { value: "is_empty", label: "is empty" },
  { value: "is_not_empty", label: "is not empty" },
] as const;

function sortPropertyGlyph(type: string): string {
  switch (type) {
    case "title":
      return "Aa";
    case "person":
      return "●●";
    case "date":
      return "\u{1F4C5}";
    case "status":
      return "◎";
    case "select":
      return "▼";
    case "multi_select":
      return "☰";
    case "url":
      return "\u{1F517}";
    case "number":
      return "#";
    case "text":
      return "T";
    case "checkbox":
      return "✓";
    default:
      return "○";
  }
}

function SortDropdown({
  properties,
  activeView,
  onChange,
}: {
  properties: DatabaseProperty[];
  activeView: DatabaseView;
  onChange: (next: { sortBy: string | null; sortDir?: "asc" | "desc" }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const config = activeView.config as Record<string, unknown>;
  const currentSortBy =
    typeof config?.sortBy === "string" ? (config.sortBy as string) : null;
  const currentSortDir: "asc" | "desc" =
    config?.sortDir === "desc" ? "desc" : "asc";

  const sortableProps = properties.filter((p) => p.type !== "rollup");
  const filtered = query
    ? sortableProps.filter((p) =>
        p.name.toLowerCase().includes(query.toLowerCase()),
      )
    : sortableProps;

  const activeProp = currentSortBy
    ? properties.find((p) => p.id === currentSortBy)
    : null;

  const handleSelect = (propId: string) => {
    // Same property clicked again → flip direction; different property → asc.
    if (propId === currentSortBy) {
      onChange({
        sortBy: propId,
        sortDir: currentSortDir === "asc" ? "desc" : "asc",
      });
    } else {
      onChange({ sortBy: propId, sortDir: "asc" });
    }
    setOpen(false);
    setQuery("");
  };

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Popover
          open={open}
          onOpenChange={(o) => {
            setOpen(o);
            if (!o) setQuery("");
          }}
        >
          <PopoverTrigger asChild>
            <button
              className={cn(
                "inline-flex items-center gap-1 text-xs px-2 py-1 rounded-md transition-colors",
                activeProp
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground/60 hover:text-muted-foreground hover:bg-muted/50",
              )}
            >
              <ArrowUpDown className="h-3.5 w-3.5" />
              {activeProp && (
                <span className="font-medium">
                  {activeProp.name}
                  <span className="ml-1 opacity-60">
                    {currentSortDir === "asc" ? "↑" : "↓"}
                  </span>
                </span>
              )}
            </button>
          </PopoverTrigger>
          <PopoverContent
            align="end"
            className="w-[calc(100vw-1rem)] max-w-64 p-0"
          >
            <div className="border-b px-2 py-1.5">
              <Input
                autoFocus
                placeholder="Sort by..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="h-8 border-0 focus-visible:ring-0 shadow-none px-2 text-sm"
              />
            </div>
            {currentSortBy && (
              <button
                onClick={() => {
                  onChange({ sortBy: null });
                  setOpen(false);
                }}
                className="flex items-center gap-2 w-full px-3 py-1.5 text-xs text-muted-foreground hover:bg-muted/60 border-b transition-colors"
              >
                <X className="h-3 w-3" />
                Remove sort
              </button>
            )}
            <div className="max-h-72 overflow-y-auto py-1">
              {filtered.length === 0 ? (
                <div className="px-3 py-4 text-center text-xs text-muted-foreground">
                  No properties match
                </div>
              ) : (
                filtered.map((p) => {
                  const selected = p.id === currentSortBy;
                  return (
                    <button
                      key={p.id}
                      onClick={() => handleSelect(p.id)}
                      className={cn(
                        "flex items-center gap-2 w-full px-3 py-1.5 text-sm text-left hover:bg-muted/60 transition-colors",
                        selected && "bg-muted/40",
                      )}
                    >
                      <span className="inline-flex h-4 w-5 shrink-0 items-center justify-center text-[11px] text-muted-foreground">
                        {sortPropertyGlyph(p.type)}
                      </span>
                      <span className="flex-1 truncate">{p.name}</span>
                      {selected && (
                        <span className="text-xs text-muted-foreground">
                          {currentSortDir === "asc" ? "↑ Asc" : "↓ Desc"}
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </PopoverContent>
        </Popover>
      </TooltipTrigger>
      <TooltipContent>Sort</TooltipContent>
    </Tooltip>
  );
}

// Filter bar component
function FilterBar({
  properties,
  filters,
  onFiltersChange,
  people,
}: {
  properties: DatabaseProperty[];
  filters: ViewFilter[];
  onFiltersChange: (filters: ViewFilter[]) => void;
  people?: SimplePerson[];
}) {
  const [showAdd, setShowAdd] = useState(false);

  const filterableProps = properties.filter((p) => p.type !== "file");

  const addFilter = (propertyId: string) => {
    onFiltersChange([
      ...filters,
      { propertyId, operator: "equals", value: "" },
    ]);
    setShowAdd(false);
  };

  const updateFilter = (index: number, update: Partial<ViewFilter>) => {
    const next = [...filters];
    next[index] = { ...next[index], ...update };
    onFiltersChange(next);
  };

  const removeFilter = (index: number) => {
    onFiltersChange(filters.filter((_, i) => i !== index));
  };

  // Get value options for select/status/person properties
  const getValueOptions = (
    prop: DatabaseProperty,
  ): { label: string; value: string }[] => {
    if (
      prop.type === "select" ||
      prop.type === "status" ||
      prop.type === "multi_select"
    ) {
      return parsePropertyOptions(prop).map((o) => ({
        label: o.label,
        value: o.label,
      }));
    }
    if (prop.type === "person" && people) {
      return people.map((p) => ({ label: p.name, value: p.id }));
    }
    return [];
  };

  return (
    <div className="flex items-center gap-2 px-4 py-2 flex-wrap">
      {filters.map((filter, index) => {
        const prop = properties.find((p) => p.id === filter.propertyId);
        if (!prop) return null;
        const needsValue =
          filter.operator !== "is_empty" && filter.operator !== "is_not_empty";
        const valueOptions = getValueOptions(prop);

        return (
          <div
            key={index}
            className="inline-flex items-center gap-1 text-xs border rounded-md px-2 py-1 bg-muted/50"
          >
            {/* Property selector */}
            <select
              value={filter.propertyId}
              onChange={(e) =>
                updateFilter(index, { propertyId: e.target.value, value: "" })
              }
              className="bg-transparent font-medium outline-none cursor-pointer"
            >
              {filterableProps.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>

            {/* Operator selector */}
            <select
              value={filter.operator}
              onChange={(e) =>
                updateFilter(index, {
                  operator: e.target.value as ViewFilter["operator"],
                })
              }
              className="bg-transparent text-muted-foreground outline-none cursor-pointer"
            >
              {FILTER_OPERATORS.map((op) => (
                <option key={op.value} value={op.value}>
                  {op.label}
                </option>
              ))}
            </select>

            {/* Value input */}
            {needsValue &&
              (valueOptions.length > 0 ? (
                <select
                  value={filter.value}
                  onChange={(e) =>
                    updateFilter(index, { value: e.target.value })
                  }
                  className="bg-transparent outline-none cursor-pointer max-w-[120px]"
                >
                  <option value="">Select...</option>
                  {valueOptions.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  value={filter.value}
                  onChange={(e) =>
                    updateFilter(index, { value: e.target.value })
                  }
                  placeholder="value"
                  className="bg-transparent outline-none w-20 border-b border-border/50"
                />
              ))}

            {/* Remove filter */}
            <button
              onClick={() => removeFilter(index)}
              className="ml-1 text-muted-foreground/50 hover:text-muted-foreground"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        );
      })}

      {/* Add filter */}
      {showAdd ? (
        <div className="inline-flex items-center gap-1 text-xs border rounded-md px-2 py-1 bg-muted/50">
          <select
            autoFocus
            defaultValue=""
            onChange={(e) => {
              if (e.target.value) addFilter(e.target.value);
            }}
            onBlur={() => setShowAdd(false)}
            className="bg-transparent outline-none cursor-pointer"
          >
            <option value="" disabled>
              Pick property...
            </option>
            {filterableProps.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      ) : (
        <button
          onClick={() => setShowAdd(true)}
          className="inline-flex items-center gap-1 text-xs text-muted-foreground/60 hover:text-muted-foreground px-2 py-1 rounded-md hover:bg-muted/50 transition-colors"
        >
          <Plus className="h-3 w-3" />
          Add filter
        </button>
      )}
    </div>
  );
}

export function DatabaseViewWithFilters({
  databaseId,
  properties,
  rows,
  values,
  views,
  activeViewId,
  onViewChange,
  people,
  orgSlug,
  orgId,
  templates,
}: {
  databaseId: string;
  properties: DatabaseProperty[];
  rows: WorkspacePage[];
  values: Record<string, Record<string, unknown>>;
  views: DatabaseView[];
  activeViewId: string;
  onViewChange: (id: string) => void;
  people?: SimplePerson[];
  orgSlug: string;
  orgId?: string;
  templates?: DatabaseTemplate[];
}) {
  const activeView = views.find((v) => v.id === activeViewId) || views[0];
  const [filters, setFilters] = useState<ViewFilter[]>(() => {
    const cfg = activeView?.config as Record<string, unknown> | undefined;
    return (cfg?.filters as ViewFilter[]) || [];
  });
  const [showFilters, setShowFilters] = useState(() => filters.length > 0);
  const [searchQuery, setSearchQuery] = useState("");
  const [showSearch, setShowSearch] = useState(false);
  const [showTemplateManager, setShowTemplateManager] = useState(false);
  const [showSubpageConfig, setShowSubpageConfig] = useState(false);

  // Find the first select/status property that has stage values (for subpage template config)
  const selectProperty = properties.find(
    (p) =>
      (p.type === "select" || p.type === "status") &&
      ((p.options as Record<string, unknown>)?.values as string[])?.length > 0,
  );
  const router = useRouter();
  const [, startTransition] = useTransition();

  // Sync filters when view changes
  const handleViewChange = (id: string) => {
    onViewChange(id);
    const view = views.find((v) => v.id === id);
    const cfg = view?.config as Record<string, unknown> | undefined;
    const viewFilters = (cfg?.filters as ViewFilter[]) || [];
    setFilters(viewFilters);
    setShowFilters(viewFilters.length > 0);
  };

  // Save filters to view config
  const handleFiltersChange = (newFilters: ViewFilter[]) => {
    setFilters(newFilters);
    if (activeView) {
      startTransition(async () => {
        await updateDatabaseView(activeView.id, {
          config: { ...activeView.config, filters: newFilters },
        });
        router.refresh();
      });
    }
  };

  const titleProp = properties.find((p) => p.type === "title");
  const sortConfig = activeView?.config as Record<string, unknown> | undefined;
  const sortBy =
    typeof sortConfig?.sortBy === "string" ? sortConfig.sortBy : undefined;
  const sortDir: "asc" | "desc" =
    sortConfig?.sortDir === "desc" ? "desc" : "asc";

  // Memoised so an unrelated re-render (e.g. opening a dropdown) doesn't
  // re-run the whole filter → sort → search pipeline. Only recomputes when
  // an actual input changes — noticeable on databases with 100+ rows.
  const filteredRows = useMemo(
    () =>
      filterSortSearchRows({
        rows,
        values,
        filters,
        properties,
        sortBy,
        sortDir,
        searchQuery,
        titlePropId: titleProp?.id,
      }),
    [rows, values, filters, properties, sortBy, sortDir, searchQuery, titleProp?.id],
  );

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 px-2 sm:px-4 pt-3 pb-2">
        {views.length > 0 && (
          <ViewTabsBar
            databaseId={databaseId}
            views={views}
            activeViewId={activeViewId}
            onViewChange={handleViewChange}
            properties={properties}
          />
        )}
        <TooltipProvider delayDuration={300}>
          <div className="ml-auto flex items-center gap-0.5 flex-wrap">
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  onClick={() => setShowFilters(!showFilters)}
                  className={`inline-flex items-center gap-1 text-xs px-2 py-1 rounded-md transition-colors ${
                    showFilters || filters.length > 0
                      ? "bg-primary/10 text-primary"
                      : "text-muted-foreground/60 hover:text-muted-foreground hover:bg-muted/50"
                  }`}
                >
                  <Filter className="h-3.5 w-3.5" />
                  {filters.length > 0 && (
                    <span className="font-medium">{filters.length}</span>
                  )}
                </button>
              </TooltipTrigger>
              <TooltipContent>Filter</TooltipContent>
            </Tooltip>

            {activeView?.type === "board" &&
              (() => {
                const groupByProps = properties.filter(
                  (p) => p.type === "select" || p.type === "status",
                );
                const configRaw = activeView.config as Record<string, unknown>;
                const currentGroupBy = configRaw?.groupBy as
                  | string
                  | null
                  | undefined;
                const ungrouped = currentGroupBy === null;
                const activeGroupProp = ungrouped
                  ? null
                  : groupByProps.find((p) => p.name === currentGroupBy) ||
                    groupByProps[0];

                if (groupByProps.length === 0) return null;

                return (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <button className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded-md transition-colors text-muted-foreground/60 hover:text-muted-foreground hover:bg-muted/50">
                            <Columns3 className="h-3.5 w-3.5" />
                            <span className="text-foreground/70 font-medium">
                              {ungrouped
                                ? "No grouping"
                                : activeGroupProp?.name}
                            </span>
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-44">
                          <div className="px-2 py-1.5 text-[11px] font-medium text-muted-foreground/70 uppercase tracking-wide">
                            Group by
                          </div>
                          <DropdownMenuItem
                            className={cn(ungrouped && "bg-muted font-medium")}
                            onClick={() => {
                              startTransition(async () => {
                                await updateDatabaseView(activeView.id, {
                                  config: {
                                    ...configRaw,
                                    groupBy: null,
                                  },
                                });
                                router.refresh();
                              });
                            }}
                          >
                            <span className="text-muted-foreground">
                              No grouping
                            </span>
                          </DropdownMenuItem>
                          {groupByProps.map((p) => (
                            <DropdownMenuItem
                              key={p.id}
                              className={cn(
                                !ungrouped &&
                                  p.name === activeGroupProp?.name &&
                                  "bg-muted font-medium",
                              )}
                              onClick={() => {
                                startTransition(async () => {
                                  await updateDatabaseView(activeView.id, {
                                    config: {
                                      ...configRaw,
                                      groupBy: p.name,
                                    },
                                  });
                                  router.refresh();
                                });
                              }}
                            >
                              {p.name}
                            </DropdownMenuItem>
                          ))}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TooltipTrigger>
                    <TooltipContent>Group by</TooltipContent>
                  </Tooltip>
                );
              })()}

            {/* Sort */}
            {activeView && (
              <SortDropdown
                properties={properties}
                activeView={activeView}
                onChange={(newConfig) => {
                  startTransition(async () => {
                    await updateDatabaseView(activeView.id, {
                      config: { ...activeView.config, ...newConfig },
                    });
                    router.refresh();
                  });
                }}
              />
            )}

            {/* Search */}
            {showSearch ? (
              <div className="flex items-center gap-1 bg-muted/50 rounded-md px-2 py-0.5 border border-border/50">
                <Search className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                <input
                  autoFocus
                  data-testid="db-search-input"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      setShowSearch(false);
                      setSearchQuery("");
                    }
                  }}
                  placeholder="Search..."
                  className="bg-transparent border-none outline-none text-xs w-40 placeholder:text-muted-foreground/50"
                />
                <button
                  onClick={() => {
                    if (searchQuery) {
                      setSearchQuery("");
                    } else {
                      setShowSearch(false);
                    }
                  }}
                  className="text-muted-foreground hover:text-foreground shrink-0"
                  title={searchQuery ? "Clear" : "Close"}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    data-testid="db-search-toggle"
                    onClick={() => setShowSearch(true)}
                    className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded-md transition-colors text-muted-foreground/60 hover:text-muted-foreground hover:bg-muted/50"
                  >
                    <Search className="h-3.5 w-3.5" />
                  </button>
                </TooltipTrigger>
                <TooltipContent>Search</TooltipContent>
              </Tooltip>
            )}

            {/* Subpage Rules */}
            {selectProperty && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    onClick={() => setShowSubpageConfig(true)}
                    className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded-md transition-colors text-muted-foreground/60 hover:text-muted-foreground hover:bg-muted/50"
                  >
                    <Files className="h-3.5 w-3.5" />
                  </button>
                </TooltipTrigger>
                <TooltipContent>Subpage rules</TooltipContent>
              </Tooltip>
            )}

            {/* New button — blue, Notion-style with dropdown */}
            <TemplatePicker
              templates={templates || []}
              onSelectBlank={() => {
                const newId = crypto.randomUUID();
                router.push(
                  workspacePageHref(orgSlug, { id: newId, title: "Untitled" }),
                );
                void createDatabaseRow(
                  databaseId,
                  "Untitled",
                  undefined,
                  newId,
                );
              }}
              onSelectTemplate={(templateId) => {
                const newId = crypto.randomUUID();
                router.push(
                  workspacePageHref(orgSlug, { id: newId, title: "Untitled" }),
                );
                void createDatabaseRowFromTemplate(
                  databaseId,
                  templateId,
                  undefined,
                  undefined,
                  newId,
                );
              }}
              onNewTemplate={() => setShowTemplateManager(true)}
              trigger={
                <button className="ml-1 inline-flex items-center gap-1 bg-blue-500 hover:bg-blue-600 text-white text-xs font-medium pl-3 pr-2 py-1 rounded-md transition-colors shadow-sm">
                  New
                  <CaretDown className="h-3 w-3" />
                </button>
              }
            />
          </div>
        </TooltipProvider>
      </div>

      {showFilters && (
        <FilterBar
          properties={properties}
          filters={filters}
          onFiltersChange={handleFiltersChange}
          people={people}
        />
      )}

      <TemplateManager
        databaseId={databaseId}
        templates={templates || []}
        properties={properties}
        open={showTemplateManager}
        onOpenChange={setShowTemplateManager}
      />

      {selectProperty && (
        <SubpageTemplateConfig
          property={selectProperty}
          open={showSubpageConfig}
          onOpenChange={setShowSubpageConfig}
        />
      )}

      <DatabaseViewContent
        databaseId={databaseId}
        properties={properties}
        rows={filteredRows}
        values={values}
        activeView={activeView}
        people={people}
        orgSlug={orgSlug}
        orgId={orgId}
        templates={templates}
      />
    </>
  );
}

// Database content renderer
function DatabaseViewContent({
  databaseId,
  properties,
  rows,
  values,
  activeView,
  people,
  orgSlug,
  orgId,
  templates,
}: {
  databaseId: string;
  properties: DatabaseProperty[];
  rows: WorkspacePage[];
  values: Record<string, Record<string, unknown>>;
  activeView?: DatabaseView;
  people?: SimplePerson[];
  orgSlug: string;
  orgId?: string;
  templates?: DatabaseTemplate[];
}) {
  if (!activeView) return null;

  switch (activeView.type) {
    case "table":
      return (
        <DatabaseTableView
          databaseId={databaseId}
          properties={properties}
          rows={rows}
          values={values}
          people={people}
          orgSlug={orgSlug}
          orgId={orgId}
          templates={templates}
          view={activeView}
        />
      );
    case "board":
      return (
        <DatabaseBoardView
          databaseId={databaseId}
          properties={properties}
          rows={rows}
          values={values}
          view={activeView}
          people={people}
          orgSlug={orgSlug}
          templates={templates}
        />
      );
    case "calendar":
      return (
        <DatabaseCalendarView
          properties={properties}
          rows={rows}
          values={values}
          view={activeView}
          orgSlug={orgSlug}
          databaseId={databaseId}
        />
      );
    case "gallery":
      return (
        <DatabaseGalleryView
          properties={properties}
          rows={rows}
          values={values}
          view={activeView}
          orgSlug={orgSlug}
        />
      );
    case "list":
      return (
        <DatabaseListView
          properties={properties}
          rows={rows}
          values={values}
          view={activeView}
          orgSlug={orgSlug}
        />
      );
    case "timeline":
      return (
        <DatabaseTimelineView
          properties={properties}
          rows={rows}
          values={values}
          view={activeView}
          orgSlug={orgSlug}
        />
      );
    default:
      return null;
  }
}

function DatabasePageView({
  page,
  properties,
  rows,
  values,
  views,
  activeViewId,
  onViewChange,
  people,
  orgSlug,
  templates,
  childPages,
}: {
  page: WorkspacePage;
  properties: DatabaseProperty[];
  rows: WorkspacePage[];
  values: Record<string, Record<string, unknown>>;
  views?: DatabaseView[];
  activeViewId: string;
  onViewChange: (id: string) => void;
  people?: SimplePerson[];
  orgSlug: string;
  templates?: DatabaseTemplate[];
  // Direct page_type='page' children of this database. Database rows
  // render in the table; plain subpages (created via sidebar "Add
  // subpage" or movePage drop) get this Notion-style grid above the
  // views so they're discoverable without diving into the sidebar
  // tree. Database parents skip the shouldAutoAppend pageLink flow
  // because DatabasePageView doesn't render page.content — this
  // grid is the equivalent surface.
  childPages?: WorkspacePage[];
}) {
  const canEdit =
    page.viewer_access === undefined ||
    page.viewer_access === "admin" ||
    page.viewer_access === "edit";
  const router = useRouter();
  const [title, setTitle] = useState(page.title || "Untitled Database");
  const [isPending, startTransition] = useTransition();
  const [pageIcon, setPageIcon] = useState<string | null>(page.icon || null);
  const [pageCover, setPageCover] = useState<string | null>(
    page.cover_url || null,
  );
  const [showCoverPicker, setShowCoverPicker] = useState(false);

  useEffect(() => {
    if (!page.id || !page.title) return;
    if (typeof window === "undefined") return;
    const canonical = workspacePageHref(orgSlug, {
      id: page.id,
      title: page.title,
    });
    if (window.location.pathname !== canonical) {
      router.replace(canonical);
    }
  }, [page.id, page.title, orgSlug, router]);

  const globalLoading = useGlobalLoading();
  const handleTitleBlur = () => {
    const trimmed = title.trim() || "Untitled Database";
    if (trimmed !== page.title) {
      startTransition(async () => {
        await globalLoading.withLoading(updatePageTitle(page.id, trimmed));
        // router.replace to the new slug refetches just THIS page segment (the
        // shared layout is preserved, so it isn't re-fetched), updating the
        // title + breadcrumb. The sidebar updates from the tree-changed event
        // (a single targeted getWorkspaceTree refetch). The previous
        // router.refresh() refetched the ENTIRE layout RSC tree on top of the
        // navigation — the heavy duplicate `workspace?_rsc=` storm on rename.
        router.replace(
          workspacePageHref(orgSlug, { id: page.id, title: trimmed }),
        );
        broadcastWorkspaceTreeChanged();
      });
    }
  };

  const handleIconSelect = async (icon: string | null) => {
    setPageIcon(icon);
    await updatePageIcon(page.id, icon);
    // The header + breadcrumb icon are already optimistic via setPageIcon, so
    // only the sidebar needs nudging — broadcast (one targeted tree refetch)
    // instead of router.refresh() refetching the whole layout RSC tree.
    broadcastWorkspaceTreeChanged();
  };

  const handleCoverSelect = async (cover: string) => {
    setPageCover(cover);
    setShowCoverPicker(false);
    await updatePageCover(page.id, cover);
  };

  const handleRemoveCover = async () => {
    setPageCover(null);
    await updatePageCover(page.id, null);
  };

  return (
    <div className="flex flex-col h-full overflow-auto">
      {/* Notion-style database header */}
      <div className="group/header shrink-0">
        {/* Cover */}
        {pageCover && (
          <div
            className="relative w-full h-52"
            style={
              pageCover.startsWith("http")
                ? {
                    backgroundImage: `url(${pageCover})`,
                    backgroundSize: "cover",
                    backgroundPosition: "center",
                  }
                : { background: pageCover }
            }
          >
            <div className="absolute bottom-3 right-6 flex gap-2 opacity-0 group-hover/header:opacity-100 transition-opacity">
              <Popover open={showCoverPicker} onOpenChange={setShowCoverPicker}>
                <PopoverTrigger asChild>
                  <button className="text-xs bg-black/40 text-white px-3 py-1.5 rounded hover:bg-black/60 transition-colors">
                    Change cover
                  </button>
                </PopoverTrigger>
                <PopoverContent
                  className="w-[calc(100vw-1rem)] max-w-64 p-2"
                  align="end"
                >
                  <CoverPicker onSelect={handleCoverSelect} pageId={page.id} />
                </PopoverContent>
              </Popover>
              <button
                onClick={handleRemoveCover}
                className="text-xs bg-black/40 text-white px-3 py-1.5 rounded hover:bg-black/60 transition-colors"
              >
                Remove
              </button>
            </div>
          </div>
        )}

        {/* Icon + title */}
        <div className={`px-8 ${pageCover ? "pt-3" : "pt-8"}`}>
          <div className="flex items-center gap-1 mb-2 opacity-0 group-hover/header:opacity-100 transition-opacity">
            {!pageIcon && (
              <IconPicker
                value={pageIcon}
                onChange={handleIconSelect}
                trigger={
                  <button className="flex items-center gap-1.5 text-xs text-muted-foreground/60 hover:text-muted-foreground hover:bg-muted/60 px-2 py-1 rounded transition-colors">
                    <Smile className="h-3.5 w-3.5" />
                    Add icon
                  </button>
                }
              />
            )}
            {!pageCover && (
              <Popover open={showCoverPicker} onOpenChange={setShowCoverPicker}>
                <PopoverTrigger asChild>
                  <button className="flex items-center gap-1.5 text-xs text-muted-foreground/60 hover:text-muted-foreground hover:bg-muted/60 px-2 py-1 rounded transition-colors">
                    <ImageIcon className="h-3.5 w-3.5" />
                    Add cover
                  </button>
                </PopoverTrigger>
                <PopoverContent
                  className="w-[calc(100vw-1rem)] max-w-64 p-2"
                  align="start"
                >
                  <CoverPicker onSelect={handleCoverSelect} pageId={page.id} />
                </PopoverContent>
              </Popover>
            )}
          </div>

          {pageIcon && (
            <IconPicker
              value={pageIcon}
              onChange={handleIconSelect}
              trigger={
                <button
                  className={`mb-3 block hover:bg-muted/60 rounded-lg p-1.5 transition-colors -ml-2 ${pageCover ? "-mt-14 relative z-10" : ""}`}
                >
                  <RenderStoredIcon value={pageIcon} size={80} />
                </button>
              }
            />
          )}

          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={handleTitleBlur}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
            }}
            readOnly={!canEdit}
            className="text-3xl font-bold bg-transparent border-none outline-none focus:ring-0 p-0 w-full placeholder:text-muted-foreground/30 mb-2"
            placeholder="Untitled Database"
          />
        </div>
      </div>

      {/* Sub-pages — Notion-style grid of plain page children. Excludes
          database_rows (those render in the table below). Hidden when
          empty so the table sits right under the title for the common
          row-only case. */}
      {childPages && childPages.length > 0 && (
        <div className="px-8 pb-4">
          <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground/60 mb-2">
            Sub-pages
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {childPages.map((sub) => (
              <Link
                key={sub.id}
                href={workspacePageHref(orgSlug, sub)}
                className="flex items-center gap-2 px-3 py-2 rounded-md border border-border/50 bg-muted/20 hover:bg-muted/50 hover:border-border/80 transition-colors no-underline group/sub"
              >
                <span className="shrink-0 inline-flex items-center text-muted-foreground/70">
                  {sub.icon ? (
                    <RenderStoredIcon value={sub.icon} size={16} />
                  ) : (
                    <FileText className="h-4 w-4" />
                  )}
                </span>
                <span className="text-sm font-normal truncate text-foreground/80 group-hover/sub:text-foreground">
                  {sub.title || "Untitled"}
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Database views */}
      <div className="flex-1 min-h-0 overflow-auto border-t">
        {views && views.length > 0 ? (
          <DatabaseViewWithFilters
            databaseId={page.id}
            properties={properties}
            rows={rows}
            values={values}
            views={views}
            activeViewId={activeViewId}
            onViewChange={onViewChange}
            people={people}
            orgSlug={orgSlug}
            orgId={page.org_id}
            templates={templates}
          />
        ) : (
          <DatabaseViewContent
            databaseId={page.id}
            properties={properties}
            rows={rows}
            values={values}
            people={people}
            orgSlug={orgSlug}
            orgId={page.org_id}
            templates={templates}
          />
        )}
      </div>
    </div>
  );
}

export function WorkspacePageClient({
  page,
  properties,
  rows,
  values,
  rowsComplete,
  views,
  people,
  childPages,
  inlineDatabases: inlineDatabasesProp,
  childDatabaseStubs = [],
  orgSlug,
  currentUserId,
  currentUserName,
  initialThreadsState,
  commentCount = 0,
  workspacePages,
  templates,
  backlinks = [],
  parentPageType = null,
}: WorkspacePageClientProps) {
  const canEdit =
    page.viewer_access === undefined ||
    page.viewer_access === "admin" ||
    page.viewer_access === "edit";
  const canComment = canEdit || page.viewer_access === "comment";

  const [activeViewId, setActiveViewId] = useState<string>(
    views?.[0]?.id || "",
  );
  const [inlineDatabases, setInlineDatabases] = useState<InlineDatabase[]>(
    inlineDatabasesProp || [],
  );
  const prefetchedEmbedsMap = useMemo(() => {
    const m = new Map<
      string,
      {
        page: { id: string; title: string; icon: string | null };
        properties: unknown[];
        rows: unknown[];
        values: Record<string, Record<string, unknown>>;
        views: unknown[];
        templates?: unknown[];
      }
    >();
    for (const db of inlineDatabases) {
      m.set(db.page.id, {
        page: {
          id: db.page.id,
          title: db.page.title,
          icon: db.page.icon ?? null,
        },
        properties: db.properties,
        rows: db.rows,
        values: db.values,
        views: db.views,
        templates: db.templates,
      });
    }
    return m;
  }, [inlineDatabases]);

  useEffect(() => {
    if (!childDatabaseStubs.length) return;
    let cancelled = false;
    (async () => {
      const {
        getDatabaseProperties,
        getDatabaseRowsFirstPage,
        getDatabaseRowsPage,
        getDatabaseViews,
        getDatabaseTemplates,
      } = await import("@/lib/actions/workspace");
      for (const stub of childDatabaseStubs) {
        void (async () => {
          const [propsData, firstPage, viewsData, templatesData] =
            await Promise.all([
              getDatabaseProperties(stub.id),
              // Bounded first paint; remaining rows stream in via chunks below
              // (matches the main database page / embed) instead of one
              // unbounded select-all.
              getDatabaseRowsFirstPage(stub.id, 100),
              getDatabaseViews(stub.id),
              getDatabaseTemplates(stub.id, stub.org_id),
            ]);
          if (cancelled) return;
          const upsert = (
            rows: WorkspacePage[],
            values: Record<string, Record<string, unknown>>,
          ) =>
            setInlineDatabases((prev) => {
              const without = prev.filter((d) => d.page.id !== stub.id);
              return [
                ...without,
                {
                  page: stub,
                  properties: propsData,
                  rows,
                  values,
                  views: viewsData,
                  templates: templatesData,
                },
              ];
            });
          upsert(firstPage.rows, firstPage.values);
          if (firstPage.complete === false) {
            let allRows = firstPage.rows;
            let allValues = firstPage.values;
            let offset = 0;
            for (let i = 0; i < 5000 && !cancelled; i++) {
              const next = await getDatabaseRowsPage(stub.id, offset, 200);
              if (cancelled) return;
              if (next.rows.length > 0) {
                const seen = new Set(allRows.map((r) => r.id));
                const fresh = next.rows.filter((r) => !seen.has(r.id));
                if (fresh.length) {
                  allRows = [...allRows, ...fresh];
                  allValues = { ...allValues, ...next.values };
                  upsert(allRows, allValues);
                }
                offset += next.rows.length;
              }
              if (!next.hasMore) break;
            }
          }
        })();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [childDatabaseStubs]);

  // Fast first paint: page.tsx sends only the first page of rows for a large
  // database. Hold them in state, and if the set is incomplete, pull the full
  // set in the background and swap it in so filter / sort / search operate on
  // everything. Small databases arrive complete and skip the second fetch.
  const [liveRows, setLiveRows] = useState<WorkspacePage[] | undefined>(rows);
  const [liveValues, setLiveValues] = useState<
    Record<string, Record<string, unknown>> | undefined
  >(values);
  useEffect(() => {
    setLiveRows(rows);
    setLiveValues(values);
  }, [rows, values]);
  // Large database (rowsComplete === false): the SSR delivered only the first
  // page. Pull the remainder in bounded chunks and append, instead of one
  // unbounded select-all — so neither the query nor the payload is ever
  // unbounded and rows stream in progressively. Sort / filter / search keep
  // operating on the accumulated set. We start the offset at 0 and dedupe by id
  // against what's already loaded (cheap), which avoids depending on the SSR
  // page's exact size.
  useEffect(() => {
    if (rowsComplete !== false || !page.id) return;
    let cancelled = false;
    (async () => {
      const { getDatabaseRowsPage } = await import("@/lib/actions/workspace");
      const CHUNK = 200;
      let offset = 0;
      // Bounded loop (defensive cap); exits as soon as a chunk reports no more.
      for (let i = 0; i < 5000 && !cancelled; i++) {
        const next = await getDatabaseRowsPage(page.id, offset, CHUNK);
        if (cancelled) return;
        if (next.rows.length > 0) {
          setLiveRows((prev) => {
            const base = prev ?? [];
            const seen = new Set(base.map((r) => r.id));
            const fresh = next.rows.filter((r) => !seen.has(r.id));
            return fresh.length ? [...base, ...fresh] : base;
          });
          setLiveValues((prev) => ({ ...(prev ?? {}), ...next.values }));
          offset += next.rows.length;
        }
        if (!next.hasMore) break;
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [rowsComplete, page.id]);

  const activeView = views?.find((v) => v.id === activeViewId) || views?.[0];

  // Database page opened directly — show editor + database views
  if (page.page_type === "database" && properties && liveRows && liveValues) {
    return (
      <DatabasePageView
        page={page}
        properties={properties}
        rows={liveRows}
        values={liveValues}
        views={views}
        activeViewId={activeViewId}
        onViewChange={setActiveViewId}
        people={people}
        orgSlug={orgSlug}
        templates={templates}
        childPages={childPages}
      />
    );
  }

  const router = useRouter();
  const [, startTransition] = useTransition();

  useEffect(() => {
    if (!page.id || !page.title) return;
    if (typeof window === "undefined") return;
    const canonical = workspacePageHref(orgSlug, {
      id: page.id,
      title: page.title,
    });
    if (window.location.pathname !== canonical) {
      router.replace(canonical);
    }
  }, [page.id, page.title, orgSlug, router]);

  const globalLoading = useGlobalLoading();

  const hasInlineDbs = inlineDatabases && inlineDatabases.length > 0;

  const hasContent =
    Array.isArray(page.content) && (page.content as unknown[]).length > 0;
  const isRowSubpage = parentPageType === "database_row";
  const isEmptyPage =
    page.page_type === "page" && !hasContent && !hasInlineDbs && !isRowSubpage;
  // Customize toggles (Notion-parity). Defaults preserve current behavior
  // — hide_* flags are off, page width is default, text is normal.
  const customize = page.customize ?? {};
  const hideBacklinks = !!customize.hide_backlinks;
  const hideComments = !!customize.hide_comments;
  const isWide = customize.page_width === "wide";
  const isSmallText = !!customize.small_text;
  const [showPageComments, setShowPageComments] = useState(
    !hideComments && commentCount > 0,
  );

  // Figure lens: a figureRef pill (inserted via `&`) dispatches FIGURE_LENS_EVENT
  // on click; we open a right-side panel showing that image beside the prose so
  // the reader sees text and figure in parallel. State lives here (not in the
  // editor) so the panel is a sibling of the editor + comments columns.
  const [lensFigure, setLensFigure] = useState<FigureLensDetail | null>(null);
  const [lensZoom, setLensZoom] = useState(false);
  const [lensBroken, setLensBroken] = useState(false);
  useEffect(() => {
    const onLens = (e: Event) => {
      const detail = (e as CustomEvent<FigureLensDetail>).detail;
      if (!detail?.url) return;
      setLensZoom(false);
      setLensBroken(false);
      setLensFigure(detail);
    };
    window.addEventListener(FIGURE_LENS_EVENT, onLens as EventListener);
    return () =>
      window.removeEventListener(FIGURE_LENS_EVENT, onLens as EventListener);
  }, []);

  const widthClass = isWide
    ? "max-w-none mx-auto px-12"
    : "max-w-4xl mx-auto px-8";
  const widthClassPx4 = isWide
    ? "max-w-none mx-auto px-12"
    : "max-w-4xl mx-auto px-4";
  const {
    comments: pageComments,
    setComments: setPageComments,
    invalidateInFlightLoad: invalidatePageCommentLoad,
    notifyCommentMutation: notifyPageCommentMutation,
  } = useCommentHighlights({ pageId: page.id });
  const [selectedText, setSelectedText] = useState<string | null>(null);
  const [selectedAnchor, setSelectedAnchor] = useState<CommentAnchor | null>(
    null,
  );
  const [pageTitle, setPageTitle] = useState(page.title || "");
  const titleOverride = useContext(PageTitleOverrideContext);
  const [pageIcon, setPageIcon] = useState<string | null>(page.icon || null);
  const [pageCover, setPageCover] = useState<string | null>(
    page.cover_url || null,
  );
  const [showCoverPicker, setShowCoverPicker] = useState(false);
  // First-paint preview gate. Server-renders page.content as plain HTML
  // so the LCP element is a real paragraph in the SSR response, instead
  // of waiting ~24s for BlockEditor + Liveblocks + ProseMirror to mount
  // and emit `p.bn-inline-content`. BlockEditor calls `onReady` after
  // its first content render; we flip this and the preview is gone on
  // the next paint.
  const [editorReady, setEditorReady] = useState(false);

  useEffect(() => {
    void cacheSet(
      cacheKeys.pageMeta(page.id),
      {
        id: page.id,
        title: page.title,
        icon: page.icon,
        cover_url: page.cover_url,
        page_type: page.page_type,
        parent_id: page.parent_id,
        teamspace_id: page.teamspace_id,
      },
      page.updated_at,
    );
    void cacheSet(
      cacheKeys.pageContent(page.id),
      page.content ?? [],
      page.updated_at,
    );
  }, [
    page.id,
    page.title,
    page.icon,
    page.cover_url,
    page.page_type,
    page.parent_id,
    page.teamspace_id,
    page.content,
    page.updated_at,
  ]);

  const handleIconSelect = async (icon: string | null) => {
    setPageIcon(icon);
    await updatePageIcon(page.id, icon);
    // The header + breadcrumb icon are already optimistic via setPageIcon, so
    // only the sidebar needs nudging — broadcast (one targeted tree refetch)
    // instead of router.refresh() refetching the whole layout RSC tree.
    broadcastWorkspaceTreeChanged();
  };

  const handleCoverSelect = async (cover: string) => {
    setPageCover(cover);
    setShowCoverPicker(false);
    await updatePageCover(page.id, cover);
  };

  const handleRemoveCover = async () => {
    setPageCover(null);
    await updatePageCover(page.id, null);
  };

  const handleTitleBlur = () => {
    const trimmed = pageTitle.trim() || "Untitled";
    if (trimmed !== page.title) {
      titleOverride.setTitle(trimmed);
      if (page.parent_id) {
        void cacheSet(cacheKeys.children(page.parent_id), null, 0);
      }
      void cacheSet(
        cacheKeys.pageMeta(page.id),
        {
          id: page.id,
          title: trimmed,
          icon: page.icon,
          cover_url: page.cover_url,
          page_type: page.page_type,
          parent_id: page.parent_id,
          teamspace_id: page.teamspace_id,
        },
        Date.now(),
      );

      startTransition(async () => {
        await globalLoading.withLoading(updatePageTitle(page.id, trimmed));
        // Same as the database title above: navigate to the new slug (refetches
        // only this page segment) and let the sidebar update from the
        // tree-changed broadcast, instead of router.refresh() refetching the
        // whole layout tree.
        router.replace(
          workspacePageHref(orgSlug, { id: page.id, title: trimmed }),
        );
        broadcastWorkspaceTreeChanged();
      });
    }
  };

  useEffect(() => {
    if (titleOverride.title && titleOverride.title === page.title) {
      titleOverride.setTitle(null);
    }
  }, [page.title, titleOverride.title]);

  const handleCommentRequest = useCallback(
    (text: string, anchor?: CommentAnchor) => {
      setSelectedText(text);
      setSelectedAnchor(anchor ?? null);
      setShowPageComments(true);
    },
    [],
  );
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (
        (e.metaKey || e.ctrlKey) &&
        !e.altKey &&
        !e.shiftKey &&
        e.code === "KeyJ"
      ) {
        e.preventDefault();
        // Generous cap (~30k words) so large-block selections aren't
        // clipped — a clipped quote would break highlight re-location.
        const QUOTE_CAP = 200_000;
        const captured = computeAnchorFromSelection();
        if (captured) {
          handleCommentRequest(
            captured.text.slice(0, QUOTE_CAP),
            captured.anchor,
          );
          return;
        }
        const sel = globalThis.window?.getSelection?.();
        const text = sel?.toString().trim();
        if (text && text.length > 2) {
          handleCommentRequest(text.slice(0, QUOTE_CAP));
        }
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [handleCommentRequest]);

  // Regular page — always show editor, then child pages + inline databases below
  // Comments show in a right sidebar like Notion/Google Docs
  return (
    <div
      className={`h-full flex ${isSmallText ? "text-[14px] leading-snug" : ""}`}
    >
      {/* Main content area */}
      <div className="flex-1 min-w-0 overflow-auto">
        {page._blockReadFallback && (
          <div
            role="status"
            className="px-4 py-2 text-xs font-medium border-b bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 border-amber-200 dark:border-amber-900 flex items-center justify-between"
          >
            <span>
              Showing last-known content — the live block service hit a snag.
              Recent edits should still be here.
            </span>
            <button
              type="button"
              onClick={() => globalThis.window?.location.reload()}
              className="underline hover:no-underline ml-3"
            >
              Refresh
            </button>
          </div>
        )}
        {/* Notion-style page header: cover → icon → title */}
        <div className="group/header">
          {/* Full-width cover */}
          {pageCover && (
            <div
              className="relative w-full h-56"
              style={
                pageCover.startsWith("http")
                  ? {
                      backgroundImage: `url(${pageCover})`,
                      backgroundSize: "cover",
                      backgroundPosition: "center",
                    }
                  : { background: pageCover }
              }
            >
              <div className="absolute bottom-3 right-6 flex gap-2 opacity-0 group-hover/header:opacity-100 transition-opacity">
                <Popover
                  open={showCoverPicker}
                  onOpenChange={setShowCoverPicker}
                >
                  <PopoverTrigger asChild>
                    <button className="text-xs bg-black/40 text-white px-3 py-1.5 rounded hover:bg-black/60 transition-colors">
                      Change cover
                    </button>
                  </PopoverTrigger>
                  <PopoverContent
                    className="w-[calc(100vw-1rem)] max-w-64 p-2"
                    align="end"
                  >
                    <CoverPicker
                      onSelect={handleCoverSelect}
                      pageId={page.id}
                    />
                  </PopoverContent>
                </Popover>
                <button
                  onClick={handleRemoveCover}
                  className="text-xs bg-black/40 text-white px-3 py-1.5 rounded hover:bg-black/60 transition-colors"
                >
                  Remove
                </button>
              </div>
            </div>
          )}

          {/* Icon + title section */}
          <div className={`${widthClass} ${pageCover ? "pt-3" : "pt-10"}`}>
            {/* Big page icon */}
            {pageIcon && (
              <IconPicker
                value={pageIcon}
                onChange={handleIconSelect}
                trigger={
                  <button
                    className={`mb-4 block hover:bg-muted/60 rounded-lg p-1.5 transition-colors -ml-2 ${pageCover ? "-mt-16 relative z-10" : ""}`}
                  >
                    <RenderStoredIcon value={pageIcon} size={80} />
                  </button>
                }
              />
            )}

            {/* Notion-style action row: Add icon / Add cover / Add comment — visible on hover */}
            <div className="flex items-center gap-0.5 mb-4 opacity-0 group-hover/header:opacity-100 transition-opacity">
              {!pageIcon && (
                <IconPicker
                  value={pageIcon}
                  onChange={handleIconSelect}
                  trigger={
                    <button className="flex items-center gap-1.5 text-xs text-muted-foreground/50 hover:text-muted-foreground hover:bg-muted/60 px-2 py-1 rounded transition-colors">
                      <Smile className="h-3.5 w-3.5" />
                      Add icon
                    </button>
                  }
                />
              )}
              {!pageCover && (
                <Popover
                  open={showCoverPicker}
                  onOpenChange={setShowCoverPicker}
                >
                  <PopoverTrigger asChild>
                    <button className="flex items-center gap-1.5 text-xs text-muted-foreground/50 hover:text-muted-foreground hover:bg-muted/60 px-2 py-1 rounded transition-colors">
                      <ImageIcon className="h-3.5 w-3.5" />
                      Add cover
                    </button>
                  </PopoverTrigger>
                  <PopoverContent
                    className="w-[calc(100vw-1rem)] max-w-64 p-2"
                    align="start"
                  >
                    <CoverPicker
                      onSelect={handleCoverSelect}
                      pageId={page.id}
                    />
                  </PopoverContent>
                </Popover>
              )}
              {currentUserId && (
                <button
                  onClick={() => setShowPageComments(!showPageComments)}
                  className={`flex items-center gap-1.5 text-xs rounded px-2 py-1 transition-colors ${
                    showPageComments
                      ? "text-primary"
                      : "text-muted-foreground/50 hover:text-muted-foreground hover:bg-muted/60"
                  }`}
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  {commentCount > 0
                    ? `${commentCount} comment${commentCount !== 1 ? "s" : ""}`
                    : "Add comment"}
                </button>
              )}
            </div>

            <input
              value={pageTitle}
              onChange={(e) => setPageTitle(e.target.value)}
              onBlur={handleTitleBlur}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
              }}
              placeholder="New page"
              autoFocus={!page.title}
              readOnly={!canEdit}
              className="w-full text-4xl font-bold bg-transparent border-none outline-none placeholder:text-muted-foreground/30"
            />
          </div>
        </div>
        <div className={widthClass}>
          {/* First-paint preview: renders page.content as plain HTML so
              Chrome's LCP probe locks onto a real server-rendered
              paragraph immediately. Position absolute + same column
              width so BlockEditor stacks on top without layout shift;
              hidden via opacity once BlockEditor calls onReady. */}
          <div className="relative">
            {!editorReady && (
              <div className="pointer-events-none absolute inset-0">
                <StaticBlocksPreview
                  content={page.content}
                  orgSlug={orgSlug}
                />
              </div>
            )}
            <CollaborativeRoomLazy roomId={`workspace-${page.id}`}>
              <BlockEditor
                pageId={page.id}
                initialContent={
                  page.content && Array.isArray(page.content)
                    ? (page.content as unknown[])
                    : undefined
                }
                contentExternalRev={page.content_external_rev}
                initialThreadsState={initialThreadsState}
                editable={canEdit}
                showComments={false}
                currentUserId={currentUserId}
                currentUserName={currentUserName}
                people={people?.map((p) => ({ id: p.id, name: p.name }))}
                workspacePages={workspacePages}
                onCommentRequest={
                  currentUserId && canComment ? handleCommentRequest : undefined
                }
                orgId={page.org_id}
                orgSlug={orgSlug}
                pageTitle={page.title}
                prefetchedEmbeds={prefetchedEmbedsMap}
                onReady={() => setEditorReady(true)}
              />
            </CollaborativeRoomLazy>
          </div>
        </div>

        {/* Empty-state quick actions — Notion-style. Mounted for every page
            (not just empty ones) so an open "Generate template with AI" dialog
            survives the page turning non-empty mid-generation; the bar itself is
            gated by `visible`. */}
        {page.page_type === "page" && (
          <EmptyPageActions
            pageId={page.id}
            orgSlug={orgSlug}
            visible={isEmptyPage}
          />
        )}
        {!hideBacklinks && (
          <BacklinksSection backlinks={backlinks} orgSlug={orgSlug} />
        )}
      </div>

      {currentUserId && showPageComments && !hideComments && (
        <>
          <button
            type="button"
            aria-label="Close comments"
            className="md:hidden fixed inset-0 z-30 bg-black/40 backdrop-blur-[1px] cursor-default"
            onClick={() => setShowPageComments(false)}
          />
          <aside
            className={cn(
              "bg-card border-l overflow-y-auto",
              // mobile: fixed full-height drawer pinned to the right;
              // tap-out closes via the backdrop above
              "fixed inset-y-0 right-0 z-40 w-[88vw] max-w-[360px] shadow-xl",
              // md+: revert to in-flow column, no fixed positioning
              "md:relative md:inset-auto md:z-auto md:w-[320px] md:max-w-none md:shrink-0 md:shadow-none",
            )}
          >
            <CommentsSidebar
              pageId={page.id}
              pageTitle={page.title}
              currentUserId={currentUserId}
              currentUserName={currentUserName}
              orgId={page.org_id}
              orgSlug={orgSlug}
              people={people?.map((p) => ({ id: p.id, name: p.name }))}
              selectedText={selectedText}
              selectedAnchor={selectedAnchor}
              comments={pageComments}
              setComments={setPageComments}
              invalidateInFlightLoad={invalidatePageCommentLoad}
              notifyCommentMutation={notifyPageCommentMutation}
              onClearSelection={() => {
                setSelectedText(null);
                setSelectedAnchor(null);
              }}
              onClose={() => setShowPageComments(false)}
            />
          </aside>
        </>
      )}

      {/* Figure lens — opens when a figureRef pill is clicked. Mirrors the
          comments-sidebar drawer pattern: tap-out backdrop on mobile, in-flow
          column on md+. Shows the referenced image beside the prose. */}
      {lensFigure && (
        <>
          <button
            type="button"
            aria-label="Close figure"
            className="md:hidden fixed inset-0 z-30 bg-black/40 backdrop-blur-[1px] cursor-default"
            onClick={() => setLensFigure(null)}
          />
          <aside
            data-testid="figure-lens"
            className={cn(
              "bg-card border-l flex flex-col",
              "fixed inset-y-0 right-0 z-40 w-[88vw] max-w-[420px] shadow-xl",
              "md:relative md:inset-auto md:z-auto md:w-[380px] md:max-w-none md:shrink-0 md:shadow-none",
            )}
          >
            <div className="flex items-center gap-2 border-b px-4 py-3">
              <ImageIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span
                className="min-w-0 flex-1 truncate text-sm font-medium"
                title={lensFigure.caption}
              >
                {lensFigure.caption}
              </span>
              <a
                href={lensFigure.url}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                title="Open full size in new tab"
              >
                <Search className="h-4 w-4" />
              </a>
              <button
                type="button"
                aria-label="Close figure"
                className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                onClick={() => setLensFigure(null)}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-auto p-4">
              {lensBroken ? (
                <div className="flex min-h-40 flex-col items-center justify-center gap-2 rounded-md border border-dashed p-6 text-center">
                  <ImageIcon className="h-6 w-6 text-muted-foreground" />
                  <p className="text-sm text-muted-foreground">
                    Couldn&apos;t load this image here.
                  </p>
                  <a
                    href={lensFigure.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm text-primary underline underline-offset-2"
                  >
                    Open it in a new tab
                  </a>
                </div>
              ) : (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    data-testid="figure-lens-image"
                    src={lensFigure.url}
                    alt={lensFigure.caption}
                    onError={() => setLensBroken(true)}
                    onClick={() => setLensZoom((z) => !z)}
                    className={cn(
                      "min-h-40 rounded-md border bg-muted/30 object-contain",
                      lensZoom
                        ? "max-w-none cursor-zoom-out"
                        : "w-full cursor-zoom-in",
                    )}
                  />
                  <p className="mt-3 text-xs text-muted-foreground">
                    {lensZoom ? "Click image to fit" : "Click image to zoom"}
                  </p>
                </>
              )}
            </div>
          </aside>
        </>
      )}
    </div>
  );
}
