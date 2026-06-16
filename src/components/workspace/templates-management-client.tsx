"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Database } from "@phosphor-icons/react/dist/csr/Database";
import { FileText } from "@phosphor-icons/react/dist/csr/FileText";
import { MagnifyingGlass } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import { Star } from "@phosphor-icons/react/dist/csr/Star";
import { Trash } from "@phosphor-icons/react/dist/csr/Trash";
import { Pencil } from "@phosphor-icons/react/dist/csr/Pencil";
import { Plus } from "@phosphor-icons/react/dist/csr/Plus";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  createDatabaseRowFromTemplate,
  deleteTemplate,
  updateTemplate,
} from "@/lib/actions/workspace";
import { workspacePageHref } from "@/lib/utils/page-slug";
import { RenderStoredIcon } from "./render-stored-icon";
import { CreateTemplateDialog } from "./create-template-dialog";
import { useConfirm } from "./confirm-dialog";

type TemplateRow = {
  id: string;
  name: string;
  icon: string | null;
  database_id: string;
  database_name: string | null;
  is_default: boolean;
  updated_at: string;
};

export function TemplatesManagementClient({
  templates: initialTemplates,
  orgSlug,
}: {
  templates: TemplateRow[];
  orgSlug: string;
}) {
  const router = useRouter();
  const confirm = useConfirm();
  const [templates, setTemplates] = useState(initialTemplates);
  const [query, setQuery] = useState("");
  const [isPending, startTransition] = useTransition();
  const [createOpen, setCreateOpen] = useState(false);

  const grouped = useMemo(() => {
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
      const existing = map.get(t.database_id);
      if (existing) existing.items.push(t);
      else
        map.set(t.database_id, {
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

  const handleUse = (t: TemplateRow) => {
    startTransition(async () => {
      const row = await createDatabaseRowFromTemplate(
        t.database_id,
        t.id,
        "Untitled",
        [],
      );
      if (row) router.push(workspacePageHref(orgSlug, row));
    });
  };

  const handleDelete = async (t: TemplateRow) => {
    if (
      !(await confirm({
        title: `Delete template "${t.name}"?`,
        description: "Existing rows created from it stay intact.",
        destructive: true,
        confirmLabel: "Delete",
      }))
    )
      return;
    startTransition(async () => {
      const ok = await deleteTemplate(t.id);
      if (ok) {
        setTemplates((prev) => prev.filter((x) => x.id !== t.id));
      }
    });
  };

  const handleToggleDefault = (t: TemplateRow) => {
    const next = !t.is_default;
    // Optimistic update — clears other defaults in the same database
    // to mirror what the server-side action will do.
    setTemplates((prev) =>
      prev.map((x) =>
        x.database_id === t.database_id
          ? { ...x, is_default: x.id === t.id ? next : false }
          : x,
      ),
    );
    startTransition(async () => {
      await updateTemplate(t.id, { is_default: next });
      router.refresh();
    });
  };

  return (
    <div className="max-w-4xl mx-auto px-6 py-10">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold">Templates</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Reusable page scaffolds for this workspace&apos;s databases.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href={`/workspace`}>Back to workspace</Link>
          </Button>
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-3.5 w-3.5 mr-1.5" />
            New template
          </Button>
        </div>
      </div>

      <CreateTemplateDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        orgSlug={orgSlug}
      />

      <div className="relative mb-6">
        <MagnifyingGlass className="h-4 w-4 absolute left-2.5 top-2.5 text-muted-foreground" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search templates…"
          className="w-full pl-8 pr-3 py-2 text-sm rounded-md border bg-background focus:outline-none focus:ring-1 focus:ring-ring"
        />
      </div>

      {templates.length === 0 ? (
        <div className="text-center py-20 border rounded-lg bg-card">
          <p className="text-sm text-muted-foreground mb-4">
            No templates yet.
          </p>
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-3.5 w-3.5 mr-1.5" />
            New template
          </Button>
        </div>
      ) : grouped.length === 0 ? (
        <p className="text-center py-10 text-sm text-muted-foreground">
          No templates match &quot;{query}&quot;.
        </p>
      ) : (
        <div className="space-y-6">
          {grouped.map((g) => (
            <section key={g.databaseId}>
              <div className="flex items-center justify-between mb-2">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
                  <Database className="h-4 w-4" />
                  <Link
                    href={`/workspace/${g.databaseId}`}
                    className="hover:text-foreground transition-colors"
                  >
                    {g.dbName}
                  </Link>
                </h2>
                <span className="text-xs text-muted-foreground/60 tabular-nums">
                  {g.items.length}{" "}
                  {g.items.length === 1 ? "template" : "templates"}
                </span>
              </div>
              <div className="border rounded-lg divide-y overflow-hidden bg-card">
                {g.items.map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center gap-3 px-4 py-3 hover:bg-muted/40 transition-colors"
                  >
                    {t.icon ? (
                      <span className="shrink-0 inline-flex items-center">
                        <RenderStoredIcon value={t.icon} size={20} />
                      </span>
                    ) : (
                      <FileText className="h-5 w-5 text-muted-foreground shrink-0" />
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="font-medium text-sm truncate">{t.name}</p>
                        {t.is_default && (
                          <Badge
                            variant="secondary"
                            className="h-5 text-[10px] px-1.5"
                          >
                            Default
                          </Badge>
                        )}
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleUse(t)}
                      disabled={isPending}
                    >
                      <Plus className="h-3.5 w-3.5 mr-1.5" />
                      Use
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleToggleDefault(t)}
                      disabled={isPending}
                      title={
                        t.is_default
                          ? "Unset as default"
                          : "Set as default for new rows"
                      }
                    >
                      <Star
                        className="h-3.5 w-3.5"
                        weight={t.is_default ? "fill" : "regular"}
                      />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      asChild
                      title="Edit in database"
                    >
                      <Link href={`/workspace/${g.databaseId}`}>
                        <Pencil className="h-3.5 w-3.5" />
                      </Link>
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleDelete(t)}
                      disabled={isPending}
                      className="text-destructive hover:text-destructive"
                    >
                      <Trash className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
