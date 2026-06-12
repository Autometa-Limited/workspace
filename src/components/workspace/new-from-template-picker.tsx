"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  createDatabaseRowFromTemplate,
  getAllOrgTemplates,
} from "@/lib/actions/workspace";
import { workspacePageHref } from "@/lib/utils/page-slug";
import { RenderStoredIcon } from "./render-stored-icon";
import { FileText } from "@phosphor-icons/react/dist/csr/FileText";
import { Database } from "@phosphor-icons/react/dist/csr/Database";
import { MagnifyingGlass } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";

// Shared template picker surfaced from the sidebar "+" menu and the
// workspace dashboard. Lists every template in the org grouped by the
// database that owns it; picking one creates a row in that database
// from the template and routes to the new row.

type TemplateRow = {
  id: string;
  name: string;
  icon: string | null;
  database_id: string;
  database_name: string | null;
};

export function NewFromTemplatePicker({
  open,
  onOpenChange,
  orgSlug,
  trigger: _trigger,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orgSlug: string;
  trigger?: React.ReactNode;
}) {
  const router = useRouter();
  const [templates, setTemplates] = useState<TemplateRow[] | null>(null);
  const [query, setQuery] = useState("");
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    (async () => {
      const list = await getAllOrgTemplates();
      if (!cancelled) setTemplates(list);
    })();
    return () => {
      cancelled = true;
    };
  }, [open]);

  const grouped = useMemo(() => {
    if (!templates)
      return [] as {
        databaseId: string;
        dbName: string;
        items: TemplateRow[];
      }[];
    const q = query.trim().toLowerCase();
    const filtered = q
      ? templates.filter(
          (t) =>
            t.name.toLowerCase().includes(q) ||
            (t.database_name || "").toLowerCase().includes(q),
        )
      : templates;
    const map = new Map<string, { dbName: string; items: TemplateRow[] }>();
    for (const t of filtered) {
      const key = t.database_id;
      const existing = map.get(key);
      if (existing) existing.items.push(t);
      else
        map.set(key, {
          dbName: t.database_name || "Untitled database",
          items: [t],
        });
    }
    return Array.from(map.entries()).map(([databaseId, v]) => ({
      databaseId,
      dbName: v.dbName,
      items: v.items,
    }));
  }, [templates, query]);

  const handlePick = (t: TemplateRow) => {
    if (isPending) return;
    // Optimistic id + immediate navigation: the dialog closes and the
    // user lands on the new row's URL the same tick they pick a
    // template, instead of staring at a still-open dialog while the
    // server roundtrip resolves.
    const newId = crypto.randomUUID();
    onOpenChange(false);
    router.push(workspacePageHref(orgSlug, { id: newId, title: "Untitled" }));
    startTransition(async () => {
      await createDatabaseRowFromTemplate(
        t.database_id,
        t.id,
        "Untitled",
        [],
        newId,
      );
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl p-0 gap-0">
        <DialogHeader className="px-4 pt-4 pb-2">
          <DialogTitle className="text-base">Start from a template</DialogTitle>
        </DialogHeader>
        <div className="px-4 pb-2">
          <div className="relative">
            <MagnifyingGlass className="h-4 w-4 absolute left-2.5 top-2.5 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search templates…"
              className="w-full pl-8 pr-3 py-2 text-sm rounded-md border bg-background focus:outline-none focus:ring-1 focus:ring-ring"
            />
          </div>
        </div>
        <div className="max-h-[420px] overflow-y-auto px-2 pb-3">
          {templates === null ? (
            <p className="px-3 py-6 text-sm text-muted-foreground text-center">
              Loading templates…
            </p>
          ) : templates.length === 0 ? (
            <p className="px-3 py-6 text-sm text-muted-foreground text-center">
              No templates yet. Open any database and use the blue
              &quot;New&quot; button to create one.
            </p>
          ) : grouped.length === 0 ? (
            <p className="px-3 py-6 text-sm text-muted-foreground text-center">
              No templates match &quot;{query}&quot;.
            </p>
          ) : (
            grouped.map((g) => (
              <div key={g.databaseId} className="mb-2">
                <div className="px-2 py-1.5 text-[11px] uppercase tracking-wide text-muted-foreground/70 flex items-center gap-1.5">
                  <Database className="h-3 w-3" />
                  <span className="truncate">{g.dbName}</span>
                </div>
                {g.items.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => handlePick(t)}
                    disabled={isPending}
                    className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-sm text-left hover:bg-muted/60 transition-colors disabled:opacity-50"
                  >
                    {t.icon ? (
                      <span className="shrink-0 inline-flex items-center">
                        <RenderStoredIcon value={t.icon} size={16} />
                      </span>
                    ) : (
                      <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
                    )}
                    <span className="truncate">{t.name}</span>
                  </button>
                ))}
              </div>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
