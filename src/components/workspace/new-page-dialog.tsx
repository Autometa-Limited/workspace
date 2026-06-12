"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { FileText, Sparkle, Layout, BookTemplate, Check } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  createPage,
  applyTemplateToPage,
  getAllOrgTemplates,
} from "@/lib/actions/workspace";
import { broadcastWorkspaceTreeChanged } from "@/lib/workspace/tree-broadcast";
import { workspacePageHref } from "@/lib/utils/page-slug";
import { useGlobalLoading } from "@/components/ui/global-loading-bar";

interface OrgTemplate {
  id: string;
  name: string;
  icon: string | null;
  database_name: string | null;
}

interface NewPageDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  parentId: string | null;
  teamspaceId?: string | null;
  orgSlug: string;
  onCreated?: (pageId: string) => void;
}

type Mode = "blank" | "template";

export function NewPageDialog({
  open,
  onOpenChange,
  parentId,
  teamspaceId,
  orgSlug,
  onCreated,
}: NewPageDialogProps) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("blank");
  const [title, setTitle] = useState("");
  const [templates, setTemplates] = useState<OrgTemplate[]>([]);
  const [loadingTemplates, setLoadingTemplates] = useState(false);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(
    null,
  );
  const [templateFilter, setTemplateFilter] = useState("");

  useEffect(() => {
    if (!open) return;
    setMode("blank");
    setTitle("");
    setSelectedTemplateId(null);
    setTemplateFilter("");
  }, [open]);

  // Templates fetched once on first open — cheap enough, no need to
  // re-fetch on every reopen since the set rarely changes during a session.
  useEffect(() => {
    if (!open || templates.length > 0 || loadingTemplates) return;
    setLoadingTemplates(true);
    getAllOrgTemplates()
      .then(setTemplates)
      .finally(() => setLoadingTemplates(false));
  }, [open, templates.length, loadingTemplates]);

  const filteredTemplates = templates.filter((t) =>
    t.name.toLowerCase().includes(templateFilter.toLowerCase()),
  );

  const canCreate =
    mode === "blank" || (mode === "template" && selectedTemplateId !== null);

  const loading = useGlobalLoading();
  const handleCreate = () => {
    if (!canCreate) return;
    const finalTitle = title.trim() || "New page";
    // Optimistic navigation — same shape as createDatabaseRow callers.
    // Without this the dialog sat on "Creating…" for the full server
    // round-trip (insert + revalidatePath layout-wide) plus the new
    // route's RSC fetch — read by users as "naya page bnati or intezar
    // kr rhi hoi". Now we close the dialog and push to the new URL on
    // the same tick the click registers; createPage + applyTemplateToPage
    // settle in the background and revalidatePath fires from the server
    // action so the sidebar reconciles when the row lands.
    const newId = crypto.randomUUID();
    onOpenChange(false);
    onCreated?.(newId);
    router.push(workspacePageHref(orgSlug, { id: newId, title: finalTitle }));

    // Tracing: emit a structured `[page-create]` start log on every
    // dialog-driven create so when a user reports a 404-on-create
    // (Hammad's nested-create chain) we can correlate the optimistic
    // navigation with the server-side createPage outcome in Vercel
    // logs. Behaviour intentionally unchanged — purely observability.
    const tStart =
      typeof performance !== "undefined" ? performance.now() : Date.now();
    console.log(
      `[page-create] start newId=${newId} parentId=${parentId ?? "null"} teamspaceId=${teamspaceId ?? "null"} title="${finalTitle}" mode=${mode}`,
    );

    const templateId = mode === "template" ? selectedTemplateId : null;
    // Wrap the entire background create+template+refresh flow with the
    // global loading bar so the user sees activity at the top of the
    // page from click to settle, instead of staring at the new route's
    // skeleton and wondering whether the click landed.
    void loading.withLoading(
      (async () => {
        let newPage: Awaited<ReturnType<typeof createPage>> = null;
        let threw: unknown = undefined;
        try {
          newPage = await createPage(
            parentId,
            finalTitle,
            "page",
            teamspaceId,
            newId,
          );
        } catch (err) {
          threw = err;
        }
        const elapsedMs = Math.round(
          (typeof performance !== "undefined"
            ? performance.now()
            : Date.now()) - tStart,
        );
        if (!newPage) {
          // Tracing only — no behaviour change. The user is still left
          // on the optimistic URL (route will 404 on hard reload); this
          // log gives us the breadcrumb to find why on next occurrence.
          console.error(
            `[page-create] FAILED newId=${newId} parentId=${parentId ?? "null"} teamspaceId=${teamspaceId ?? "null"} title="${finalTitle}" elapsedMs=${elapsedMs} threw=${threw ? String(threw) : "no"} — server returned null (likely auth/parent-missing/RLS; check workspace.ts createPage console.errors for the matching server-side reason)`,
            threw ?? undefined,
          );
        } else {
          console.log(
            `[page-create] ok newId=${newId} -> ${newPage.id} elapsedMs=${elapsedMs}`,
          );
        }
        if (newPage && templateId) {
          await applyTemplateToPage(newPage.id, templateId);
        }
        // Server's revalidatePath busts the data cache but the client
        // Router Cache keeps serving the pre-create sidebar tree. Force
        // a refresh + broadcast so the just-created page shows up in
        // the left rail without a hard reload.
        broadcastWorkspaceTreeChanged();
        router.refresh();
      })(),
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>New page</DialogTitle>
          <DialogDescription>
            Start from scratch or pick a template to skip the blank canvas.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1 block">
              Title (optional)
            </label>
            <Input
              placeholder="Untitled"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              autoFocus
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setMode("blank")}
              className={`flex items-start gap-3 rounded-lg border p-3 text-left transition-colors ${
                mode === "blank"
                  ? "border-primary bg-primary/5"
                  : "border-border hover:bg-muted/50"
              }`}
            >
              <FileText className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />
              <div className="min-w-0">
                <div className="text-sm font-medium">Blank page</div>
                <div className="text-xs text-muted-foreground">
                  Start from scratch
                </div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setMode("template")}
              className={`flex items-start gap-3 rounded-lg border p-3 text-left transition-colors ${
                mode === "template"
                  ? "border-primary bg-primary/5"
                  : "border-border hover:bg-muted/50"
              }`}
            >
              <Layout className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />
              <div className="min-w-0">
                <div className="text-sm font-medium">From template</div>
                <div className="text-xs text-muted-foreground">
                  {templates.length > 0
                    ? `${templates.length} available`
                    : "Pick a saved structure"}
                </div>
              </div>
            </button>
          </div>

          {mode === "template" && (
            <div className="space-y-2">
              <Input
                placeholder="Search templates…"
                value={templateFilter}
                onChange={(e) => setTemplateFilter(e.target.value)}
                className="h-8 text-sm"
              />
              <ScrollArea className="h-56 rounded-md border">
                {loadingTemplates ? (
                  <div className="p-4 text-center text-sm text-muted-foreground">
                    <Sparkle className="mx-auto mb-1 h-4 w-4 animate-pulse" />
                    Loading templates…
                  </div>
                ) : filteredTemplates.length === 0 ? (
                  <div className="p-6 text-center text-sm text-muted-foreground">
                    <BookTemplate className="mx-auto mb-2 h-5 w-5 opacity-40" />
                    {templates.length === 0
                      ? "No custom templates yet — create one from any page's overflow menu."
                      : "No templates match your search."}
                  </div>
                ) : (
                  <div className="p-1">
                    {filteredTemplates.map((t) => {
                      const selected = t.id === selectedTemplateId;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setSelectedTemplateId(t.id)}
                          className={`flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm transition-colors ${
                            selected ? "bg-primary/10" : "hover:bg-muted/60"
                          }`}
                        >
                          <BookTemplate className="h-4 w-4 shrink-0 text-muted-foreground" />
                          <span className="flex-1 truncate">{t.name}</span>
                          {t.database_name && (
                            <span className="ml-2 max-w-[110px] truncate text-[10px] uppercase tracking-wide text-muted-foreground/70">
                              {t.database_name}
                            </span>
                          )}
                          {selected && (
                            <Check className="h-4 w-4 text-primary shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </ScrollArea>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleCreate} disabled={!canCreate}>
            Create page
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
