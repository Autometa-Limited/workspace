"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash as TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { ArrowCounterClockwise } from "@phosphor-icons/react/dist/csr/ArrowCounterClockwise";
import { MagnifyingGlass } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import { X } from "@phosphor-icons/react/dist/csr/X";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ProgressPill } from "@/components/ui/progress-pill";
import { RefreshButton } from "@/components/ui/refresh-button";
import { RenderStoredIcon } from "./render-stored-icon";
import { useConfirm } from "./confirm-dialog";
import {
  restorePage,
  deletePage,
  emptyTrash,
  type TrashedPage,
} from "@/lib/actions/workspace";

interface Props {
  pages: TrashedPage[];
  orgSlug: string;
}

function timeAgo(iso: string | null): string {
  if (!iso) return "";
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function typeLabel(t: TrashedPage["page_type"]): string {
  if (t === "database") return "Database";
  if (t === "database_row") return "Row";
  return "Page";
}

export function TrashClient({ pages: initialPages, orgSlug: _ }: Props) {
  const router = useRouter();
  const confirm = useConfirm();
  const [pages, setPages] = useState(initialPages);
  // Re-sync from the server whenever fresh props arrive (e.g. after a manual
  // Refresh or a router.refresh elsewhere) so the list reflects the latest
  // trash contents instead of the snapshot captured at mount.
  useEffect(() => setPages(initialPages), [initialPages]);
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [isEmptying, startEmptyTransition] = useTransition();
  const [isBulkDeleting, startBulkDeleteTransition] = useTransition();
  const [isBulkRestoring, startBulkRestoreTransition] = useTransition();
  // Live progress for the bulk op so a slow delete/restore shows a pill with a
  // percentage instead of a frozen-looking button. Each item updates `done` as
  // its server call resolves.
  const [progress, setProgress] = useState<{
    done: number;
    total: number;
    action: "delete" | "restore";
  } | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return pages;
    return pages.filter((p) => (p.title ?? "").toLowerCase().includes(q));
  }, [pages, query]);

  const allFilteredSelected =
    filtered.length > 0 && filtered.every((p) => selected.has(p.id));

  const removeFromSelected = (ids: string[]) => {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const id of ids) next.delete(id);
      return next;
    });
  };

  const toggleSelected = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    setSelected((prev) => {
      if (allFilteredSelected) {
        const next = new Set(prev);
        for (const p of filtered) next.delete(p.id);
        return next;
      }
      const next = new Set(prev);
      for (const p of filtered) next.add(p.id);
      return next;
    });
  };

  const clearSelection = () => setSelected(new Set());

  const handleRestore = async (page: TrashedPage) => {
    setBusyId(page.id);
    try {
      const ok = await restorePage(page.id);
      if (ok) {
        setPages((prev) => prev.filter((p) => p.id !== page.id));
        removeFromSelected([page.id]);
        router.refresh();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteForever = async (page: TrashedPage) => {
    if (
      !(await confirm({
        title: `Permanently delete "${page.title || "Untitled"}"?`,
        description: "This cannot be undone.",
        destructive: true,
        confirmLabel: "Delete forever",
      }))
    )
      return;
    setBusyId(page.id);
    try {
      const ok = await deletePage(page.id);
      if (ok) {
        setPages((prev) => prev.filter((p) => p.id !== page.id));
        removeFromSelected([page.id]);
        router.refresh();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleEmptyTrash = async () => {
    if (pages.length === 0) return;
    if (
      !(await confirm({
        title: `Permanently delete all ${pages.length} items in Trash?`,
        description: "This cannot be undone.",
        destructive: true,
        confirmLabel: "Empty Trash",
      }))
    )
      return;
    startEmptyTransition(async () => {
      await emptyTrash();
      setPages([]);
      clearSelection();
      router.refresh();
    });
  };

  const handleBulkDelete = async () => {
    const ids = Array.from(selected);
    if (ids.length === 0) return;
    if (
      !(await confirm({
        title: `Permanently delete ${ids.length} selected ${
          ids.length === 1 ? "item" : "items"
        }?`,
        description: "This cannot be undone.",
        destructive: true,
        confirmLabel: "Delete forever",
      }))
    )
      return;
    startBulkDeleteTransition(async () => {
      let completed = 0;
      setProgress({ done: 0, total: ids.length, action: "delete" });
      try {
        const results = await Promise.all(
          ids.map(async (id) => {
            const ok = await deletePage(id);
            completed += 1;
            setProgress({ done: completed, total: ids.length, action: "delete" });
            return { id, ok };
          }),
        );
        const deletedIds = results.filter((r) => r.ok).map((r) => r.id);
        if (deletedIds.length > 0) {
          const deletedSet = new Set(deletedIds);
          setPages((prev) => prev.filter((p) => !deletedSet.has(p.id)));
          removeFromSelected(deletedIds);
          router.refresh();
        }
      } finally {
        setProgress(null);
      }
    });
  };

  const handleBulkRestore = () => {
    const ids = Array.from(selected);
    if (ids.length === 0) return;
    startBulkRestoreTransition(async () => {
      let completed = 0;
      setProgress({ done: 0, total: ids.length, action: "restore" });
      try {
        const results = await Promise.all(
          ids.map(async (id) => {
            const ok = await restorePage(id);
            completed += 1;
            setProgress({
              done: completed,
              total: ids.length,
              action: "restore",
            });
            return { id, ok };
          }),
        );
        const restoredIds = results.filter((r) => r.ok).map((r) => r.id);
        if (restoredIds.length > 0) {
          const restoredSet = new Set(restoredIds);
          setPages((prev) => prev.filter((p) => !restoredSet.has(p.id)));
          removeFromSelected(restoredIds);
          router.refresh();
        }
      } finally {
        setProgress(null);
      }
    });
  };

  return (
    <div className="h-full flex flex-col">
      <div className="border-b px-6 py-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <TrashIcon className="h-5 w-5 text-muted-foreground" />
            <h1 className="text-xl font-semibold">Trash</h1>
            <span className="text-sm text-muted-foreground">
              {pages.length} {pages.length === 1 ? "item" : "items"}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <RefreshButton onRefresh={() => router.refresh()} />
            <Button
              variant="outline"
              size="sm"
              onClick={handleEmptyTrash}
              disabled={pages.length === 0 || isEmptying}
              className="text-destructive hover:text-destructive"
            >
              Empty Trash
            </Button>
          </div>
        </div>
        <p className="text-xs text-muted-foreground mt-2">
          Deleted pages stay here until you restore or permanently delete them.
        </p>
        {progress ? (
          <ProgressPill
            label={progress.action === "delete" ? "Deleting" : "Restoring"}
            done={progress.done}
            total={progress.total}
            className="mt-3"
          />
        ) : selected.size > 0 ? (
          <div className="mt-3 flex items-center gap-2 rounded-md border bg-muted px-3 py-2">
            <span className="text-sm text-muted-foreground">
              {selected.size} selected
            </span>
            <div className="ml-auto flex items-center gap-1">
              <Button
                variant="ghost"
                size="sm"
                onClick={handleBulkRestore}
                disabled={isBulkRestoring || isBulkDeleting}
                className="h-8"
              >
                <ArrowCounterClockwise className="h-3.5 w-3.5 mr-1" />
                Restore selected
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={handleBulkDelete}
                disabled={isBulkDeleting || isBulkRestoring}
                className="h-8 text-destructive hover:text-destructive"
              >
                Delete selected
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={clearSelection}
                disabled={isBulkDeleting || isBulkRestoring}
                className="h-8"
              >
                Clear
              </Button>
            </div>
          </div>
        ) : (
          <div className="relative mt-3 max-w-md">
            <MagnifyingGlass className="h-4 w-4 absolute left-2.5 top-2.5 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search trash…"
              className="w-full pl-8 pr-8 py-2 text-sm rounded-md border bg-background focus:outline-none focus:ring-1 focus:ring-ring"
            />
            {query && (
              <button
                onClick={() => setQuery("")}
                className="absolute right-2 top-2 text-muted-foreground hover:text-foreground"
                aria-label="Clear search"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        )}
      </div>

      <div className="flex-1 overflow-auto">
        {pages.length === 0 ? (
          <EmptyState />
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-muted-foreground">
            No matches for &ldquo;{query}&rdquo;.
          </div>
        ) : (
          <div className="divide-y">
            <div className="flex items-center gap-3 px-6 py-2 bg-muted/30">
              <Checkbox
                checked={allFilteredSelected}
                onCheckedChange={toggleSelectAll}
                aria-label="Select all"
              />
              <span className="text-xs text-muted-foreground">
                Select all{query ? " (filtered)" : ""}
              </span>
            </div>
            {filtered.map((page) => (
              <div
                key={page.id}
                className="flex items-center gap-3 px-6 py-3 hover:bg-muted/40 transition-colors"
              >
                <Checkbox
                  checked={selected.has(page.id)}
                  onCheckedChange={() => toggleSelected(page.id)}
                  onClick={(e) => e.stopPropagation()}
                  aria-label={`Select ${page.title || "Untitled"}`}
                />
                <span className="shrink-0 inline-flex items-center justify-center w-6 h-6">
                  {page.icon ? (
                    <RenderStoredIcon value={page.icon} size={18} />
                  ) : (
                    <TrashIcon className="h-4 w-4 text-muted-foreground/40" />
                  )}
                </span>
                <div className="flex-1 min-w-0">
                  <div className="text-sm truncate">
                    {page.title || "Untitled"}
                  </div>
                  <div className="text-xs text-muted-foreground/70 mt-0.5">
                    {typeLabel(page.page_type)} · {timeAgo(page.archived_at)}
                    {page.archived_by_name
                      ? ` · by ${page.archived_by_name}`
                      : ""}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleRestore(page)}
                    disabled={busyId === page.id}
                    className="h-8"
                  >
                    <ArrowCounterClockwise className="h-3.5 w-3.5 mr-1" />
                    Restore
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleDeleteForever(page)}
                    disabled={busyId === page.id}
                    className="h-8 text-destructive hover:text-destructive"
                  >
                    Delete forever
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      <TrashIcon className="h-10 w-10 text-muted-foreground/30 mb-3" />
      <div className="text-sm font-medium text-muted-foreground">
        Trash is empty
      </div>
      <div className="text-xs text-muted-foreground/70 mt-1 max-w-sm">
        Deleted pages will appear here. You can restore them or delete them
        permanently.
      </div>
    </div>
  );
}
