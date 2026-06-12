"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { Database, Plus, X, ChevronLeft, Search, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  listLinkableWorkspacePages,
  listDatabaseRows,
  type LinkableWorkspacePage,
} from "@/lib/actions/workspace-links";
import { createDatabaseRow } from "@/lib/actions/workspace";
import {
  linkTaskToWorkspaceRow,
  unlinkTaskWorkspaceRef,
} from "@/lib/actions/task-workspace-refs";
import type { TaskWorkspaceRefView } from "@/lib/types/task-workspace-refs";

interface DeliveryLinksProps {
  taskId: string;
  refs: TaskWorkspaceRefView[];
  orgSlug: string;
  /** Optional per-org alias map (settings.aliases) keyed by canonical label. */
  aliases?: Record<string, string>;
}

/**
 * Delivery context: links this feature to Workspace rows (its Product, Client,
 * BRD …). The "kind" is the linked row's database — generic, no fixed roles.
 * Distinct from Hats (people) and from Doc links (free URLs).
 */
export function DeliveryLinks({
  taskId,
  refs,
  orgSlug,
  aliases,
}: DeliveryLinksProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  const label = (title?: string | null) =>
    (title && (aliases?.[title] || title)) || "Other";

  // Group linked refs by their database (the "kind").
  const grouped = useMemo(() => {
    const m = new Map<string, TaskWorkspaceRefView[]>();
    for (const r of refs) {
      const key = label(r.database?.title);
      (m.get(key) ?? m.set(key, []).get(key)!).push(r);
    }
    return Array.from(m.entries());
  }, [refs]); // eslint-disable-line react-hooks/exhaustive-deps

  const unlink = (id: string) =>
    startTransition(async () => {
      const res = await unlinkTaskWorkspaceRef(id);
      if (res.success) router.refresh();
      else toast.error("Failed to unlink", { description: res.error });
    });

  return (
    <Card data-testid="delivery-context">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center justify-between text-base">
          <span className="flex items-center gap-2">
            <Database className="h-4 w-4 text-brand" />
            Delivery context
          </span>
          <AddLinkDialog
            taskId={taskId}
            open={open}
            setOpen={setOpen}
            onDone={() => router.refresh()}
          />
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {refs.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No Product / Client linked yet. Use{" "}
            <span className="font-medium">Link</span> to connect this feature to
            a Workspace record.
          </p>
        ) : (
          grouped.map(([kind, items]) => (
            <div key={kind}>
              <div className="mb-1 text-xs font-medium text-muted-foreground">
                {kind}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {items.map((r) => (
                  <span
                    key={r.id}
                    className="inline-flex items-center gap-1 rounded-full bg-orange-50 px-2 py-0.5 text-xs text-orange-700 dark:bg-orange-950/30 dark:text-orange-300"
                  >
                    {r.page ? (
                      <Link
                        href={`/org/${orgSlug}/workspace/${r.page.id}`}
                        className="hover:underline"
                      >
                        {r.page.title || "Untitled"}
                      </Link>
                    ) : (
                      "Untitled"
                    )}
                    <button
                      onClick={() => unlink(r.id)}
                      disabled={pending}
                      className="opacity-60 hover:opacity-100"
                      aria-label="Unlink"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}

/** Two-step picker: choose a database → choose/create a row → link. */
function AddLinkDialog({
  taskId,
  open,
  setOpen,
  onDone,
}: {
  taskId: string;
  open: boolean;
  setOpen: (v: boolean) => void;
  onDone: () => void;
}) {
  const [databases, setDatabases] = useState<LinkableWorkspacePage[]>([]);
  const [pages, setPages] = useState<LinkableWorkspacePage[]>([]);
  const [selectedDb, setSelectedDb] = useState<LinkableWorkspacePage | null>(
    null,
  );
  const [rows, setRows] = useState<LinkableWorkspacePage[]>([]);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState("");
  const [, startTransition] = useTransition();

  useEffect(() => {
    if (!open) {
      setSelectedDb(null);
      setRows([]);
      setQuery("");
      return;
    }
    setLoading(true);
    void listLinkableWorkspacePages().then((p) => {
      setDatabases(p.filter((x) => x.page_type === "database"));
      // Plain docs (BRD / Requirements / Meeting notes) can be linked directly.
      setPages(p.filter((x) => x.page_type === "page"));
      setLoading(false);
    });
  }, [open]);

  const openDb = (db: LinkableWorkspacePage) => {
    setSelectedDb(db);
    setLoading(true);
    setQuery("");
    void listDatabaseRows(db.id).then((r) => {
      setRows(r);
      setLoading(false);
    });
  };

  const doLink = (pageId: string, msg: string) =>
    linkTaskToWorkspaceRow(taskId, pageId).then((res) => {
      if (res.success) {
        toast.success(msg);
        setOpen(false);
        onDone();
      } else {
        toast.error("Failed to link", { description: res.error });
      }
    });

  const linkRow = (row: LinkableWorkspacePage) =>
    startTransition(async () => {
      await doLink(row.id, `Linked ${row.title}`);
    });

  const createAndLink = () =>
    startTransition(async () => {
      if (!selectedDb) return;
      const created = await createDatabaseRow(selectedDb.id, "Untitled");
      if (!created) {
        toast.error(`Could not create a row in "${selectedDb.title}"`);
        return;
      }
      await doLink(created.id, `Created + linked in ${selectedDb.title}`);
    });

  const filteredDbs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? databases.filter((d) => d.title.toLowerCase().includes(q)) : databases;
  }, [databases, query]);
  const filteredPages = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? pages.filter((p) => p.title.toLowerCase().includes(q)) : pages;
  }, [pages, query]);
  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? rows.filter((r) => r.title.toLowerCase().includes(q)) : rows;
  }, [rows, query]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" className="h-7 px-2">
          <Plus className="mr-1 h-4 w-4" />
          Link
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {selectedDb && (
              <button
                onClick={() => setSelectedDb(null)}
                className="text-muted-foreground hover:text-foreground"
                aria-label="Back"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
            )}
            {selectedDb ? selectedDb.title : "Link a record or doc"}
          </DialogTitle>
        </DialogHeader>

        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={selectedDb ? "Search rows…" : "Search docs & databases…"}
            className="pl-8"
          />
        </div>

        <div className="max-h-72 overflow-y-auto rounded-md border">
          {loading ? (
            <p className="p-3 text-sm text-muted-foreground">Loading…</p>
          ) : !selectedDb ? (
            filteredDbs.length === 0 && filteredPages.length === 0 ? (
              <p className="p-3 text-sm text-muted-foreground">
                No databases or docs found.
              </p>
            ) : (
              <>
                {/* Plain docs — link directly (BRD / Requirements / Meeting). */}
                {filteredPages.length > 0 && (
                  <div className="px-3 pb-1 pt-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                    Docs
                  </div>
                )}
                {filteredPages.map((pg) => (
                  <button
                    key={pg.id}
                    onClick={() => linkRow(pg)}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted"
                  >
                    <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <span className="truncate">{pg.title}</span>
                  </button>
                ))}
                {/* Databases — drill in to pick/create a row. */}
                {filteredDbs.length > 0 && (
                  <div className="px-3 pb-1 pt-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                    Databases
                  </div>
                )}
                {filteredDbs.map((db) => (
                  <button
                    key={db.id}
                    onClick={() => openDb(db)}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted"
                  >
                    <Database className="h-4 w-4 shrink-0 text-brand" />
                    <span className="truncate">{db.title}</span>
                  </button>
                ))}
              </>
            )
          ) : (
            <>
              <button
                onClick={createAndLink}
                className="flex w-full items-center gap-2 border-b px-3 py-2 text-left text-sm hover:bg-muted"
              >
                <Plus className="h-4 w-4 shrink-0 text-brand" />
                <span>New row in {selectedDb.title}</span>
              </button>
              {filteredRows.length === 0 ? (
                <p className="p-3 text-sm text-muted-foreground">
                  No rows yet — create one above.
                </p>
              ) : (
                filteredRows.map((row) => (
                  <button
                    key={row.id}
                    onClick={() => linkRow(row)}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted"
                  >
                    <span className="truncate">{row.title}</span>
                  </button>
                ))
              )}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
