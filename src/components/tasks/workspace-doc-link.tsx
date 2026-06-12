"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { FileText, Database, Search, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { workspacePageHref } from "@/lib/utils/page-slug";
import { createTaskReference } from "@/lib/actions/tasks";
import { createDatabaseRow } from "@/lib/actions/workspace";
import {
  listLinkableWorkspacePages,
  type LinkableWorkspacePage,
} from "@/lib/actions/workspace-links";

interface WorkspaceDocLinkProps {
  taskId: string;
  orgSlug: string;
  /** Default name for a row created inline (usually the feature's title). */
  defaultTitle?: string;
}

export function WorkspaceDocLink({
  taskId,
  orgSlug,
  defaultTitle,
}: WorkspaceDocLinkProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pages, setPages] = useState<LinkableWorkspacePage[]>([]);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState("");
  const [, startTransition] = useTransition();

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    void listLinkableWorkspacePages().then((p) => {
      setPages(p);
      setLoading(false);
    });
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    // Only databases — picking one creates a row there + links it.
    const dbs = pages.filter((p) => p.page_type === "database");
    const list = q ? dbs.filter((p) => p.title.toLowerCase().includes(q)) : dbs;
    return list.slice(0, 50);
  }, [pages, query]);

  const linkPage = (id: string, title: string, msg: string) =>
    createTaskReference({
      task_id: taskId,
      type: "workspace",
      url: workspacePageHref(orgSlug, { id, title }),
      title,
    }).then((res) => {
      if (res.success) {
        toast.success(msg);
        setOpen(false);
        setQuery("");
        router.refresh();
      } else {
        toast.error("Failed to link doc", { description: res.error });
      }
    });

  // Create a fresh row in the chosen database, then link it — one click.
  const createRow = (db: LinkableWorkspacePage) => {
    startTransition(async () => {
      const row = await createDatabaseRow(db.id, defaultTitle || "Untitled");
      if (!row) {
        toast.error(`Could not create a row in "${db.title}"`);
        return;
      }
      await linkPage(
        row.id,
        row.title || defaultTitle || "Untitled",
        `Created + linked in ${db.title}`,
      );
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" className="h-7 px-2">
          <FileText className="mr-1 h-4 w-4" />
          Link doc
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Add to a database</DialogTitle>
        </DialogHeader>
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search databases…"
            className="pl-8"
          />
        </div>
        <div className="max-h-72 overflow-y-auto rounded-md border">
          {loading ? (
            <p className="p-3 text-sm text-muted-foreground">Loading…</p>
          ) : filtered.length === 0 ? (
            <p className="p-3 text-sm text-muted-foreground">
              No databases found.
            </p>
          ) : (
            filtered.map((p) => (
              <button
                key={p.id}
                onClick={() => createRow(p)}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted"
              >
                <Database className="h-4 w-4 shrink-0 text-brand" />
                <span className="truncate">New row in {p.title}</span>
                <Plus className="ml-auto h-3.5 w-3.5 shrink-0 text-brand" />
              </button>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
