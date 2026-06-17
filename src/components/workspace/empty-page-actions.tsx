"use client";

import { useState, useEffect } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { Sparkle as Sparkles } from "@phosphor-icons/react/dist/csr/Sparkle";
import { Database } from "@phosphor-icons/react/dist/csr/Database";
import { FileText } from "@phosphor-icons/react/dist/csr/FileText";
import { Layout as LayoutTemplate } from "@phosphor-icons/react/dist/csr/Layout";
import { DotsThree as MoreHorizontal } from "@phosphor-icons/react/dist/csr/DotsThree";
import { Table as Table2 } from "@phosphor-icons/react/dist/csr/Table";
import { Kanban as KanbanSquare } from "@phosphor-icons/react/dist/csr/Kanban";
import { CalendarBlank as CalendarDays } from "@phosphor-icons/react/dist/csr/CalendarBlank";
import { List as ListIcon } from "@phosphor-icons/react/dist/csr/List";
import { ChartBar as GanttChartSquare } from "@phosphor-icons/react/dist/csr/ChartBar";
import { GridFour as LayoutGrid } from "@phosphor-icons/react/dist/csr/GridFour";
import { Upload } from "@phosphor-icons/react/dist/csr/Upload";
import { Plus } from "@phosphor-icons/react/dist/csr/Plus";
import { MagicWand as Wand2 } from "@phosphor-icons/react/dist/csr/MagicWand";
import { Books as BookTemplate } from "@phosphor-icons/react/dist/csr/Books";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  createDatabase,
  getAllOrgTemplates,
  applyTemplateToPage,
} from "@/lib/actions/workspace";
import { workspacePageHref } from "@/lib/utils/page-slug";
import { broadcastWorkspaceTreeChanged } from "@/lib/workspace/tree-broadcast";
import { toast } from "sonner";
import { AskAiDialog } from "./ask-ai-dialog";
// CreateTemplateDialog renders a BlockNote editor preview, and BlockNote
// touches `window` during useMemo at module init. Importing eagerly inside
// a "use client" component still gets SSR'd by Next.js (client components
// dual-render), which crashed with "window is not defined" and triggered
// the 404 page. ssr:false skips the server pass for this dialog.
const CreateTemplateDialog = dynamic(
  () => import("./create-template-dialog").then((m) => m.CreateTemplateDialog),
  { ssr: false },
);

interface OrgTemplate {
  id: string;
  name: string;
  icon: string | null;
  database_name: string | null;
}

interface EmptyPageActionsProps {
  pageId: string;
  orgSlug: string;
  pageTitle?: string;
}

type ViewType = "table" | "board" | "calendar";

export function EmptyPageActions({
  pageId,
  orgSlug,
  pageTitle,
}: EmptyPageActionsProps) {
  const router = useRouter();
  const [isCreating, setIsCreating] = useState(false);
  const [askAiOpen, setAskAiOpen] = useState(false);
  const [createTemplateOpen, setCreateTemplateOpen] = useState(false);
  const [createTemplateInitialPrompt, setCreateTemplateInitialPrompt] =
    useState("");
  const [templates, setTemplates] = useState<OrgTemplate[]>([]);
  const [templatesLoaded, setTemplatesLoaded] = useState(false);
  const [applyingTemplate, setApplyingTemplate] = useState(false);

  // Lazy-load templates the first time the user opens the dropdown
  const loadTemplates = async () => {
    if (templatesLoaded) return;
    const list = await getAllOrgTemplates();
    setTemplates(list);
    setTemplatesLoaded(true);
  };

  // Force a re-fetch (ignores the loaded guard). Used after creating a
  // template so the just-saved one shows in the dropdowns immediately —
  // otherwise the cached list hides it and the user thinks it vanished.
  const reloadTemplates = async () => {
    const list = await getAllOrgTemplates();
    setTemplates(list);
    setTemplatesLoaded(true);
  };

  // Avoid an unused-import warning if useEffect ends up unused; this hook
  // intentionally runs only once to make the import side-effect free.
  useEffect(() => {
    /* no-op: templates load on demand */
  }, []);

  const handleApplyTemplate = async (templateId: string) => {
    if (applyingTemplate) return;
    setApplyingTemplate(true);
    try {
      const ok = await applyTemplateToPage(pageId, templateId);
      if (ok) {
        toast.success("Template applied to this page");
        router.refresh();
      } else {
        toast.error("Couldn't apply the template. Please try again.");
      }
    } finally {
      setApplyingTemplate(false);
    }
  };

  const handleCreateDatabase = async (viewType: ViewType) => {
    if (isCreating) return;
    setIsCreating(true);
    try {
      // Create the database as a child of the current page, then open it.
      // The regular page renderer doesn't surface child databases inline, so
      // staying put left the DB invisible ("db nahi bnta"). Navigating to the
      // new database page lands the user on the working table/board/calendar.
      const db = await createDatabase(
        pageId,
        "Untitled",
        undefined,
        undefined,
        viewType,
      );
      if (db) {
        broadcastWorkspaceTreeChanged();
        router.push(workspacePageHref(orgSlug, { id: db.id, title: db.title }));
      }
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <TooltipProvider delayDuration={200}>
      <div className="max-w-4xl mx-auto px-8 pt-2 pb-6">
        <div className="text-xs text-muted-foreground/60 mb-2">
          Get started with
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* Ask AI — workspace knowledge assistant */}
          <button
            onClick={() => setAskAiOpen(true)}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-sm bg-muted/40 hover:bg-muted/70 text-foreground/80 hover:text-foreground transition-colors"
          >
            <Sparkles className="h-4 w-4" />
            Ask AI
          </button>

          {/* Database — working dropdown */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                disabled={isCreating}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-sm bg-muted/40 hover:bg-muted/70 text-foreground/80 hover:text-foreground transition-colors disabled:opacity-50"
              >
                <Database className="h-4 w-4" />
                Database
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-44">
              <DropdownMenuItem onClick={() => handleCreateDatabase("table")}>
                <Table2 className="h-4 w-4 mr-2" />
                Table
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleCreateDatabase("board")}>
                <KanbanSquare className="h-4 w-4 mr-2" />
                Board
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => handleCreateDatabase("calendar")}
              >
                <CalendarDays className="h-4 w-4 mr-2" />
                Calendar
              </DropdownMenuItem>
              <ComingSoonItem
                icon={<ListIcon className="h-4 w-4 mr-2" />}
                label="List"
              />
              <ComingSoonItem
                icon={<GanttChartSquare className="h-4 w-4 mr-2" />}
                label="Timeline"
              />
              <ComingSoonItem
                icon={<LayoutGrid className="h-4 w-4 mr-2" />}
                label="Gallery"
              />
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Form — coming soon */}
          <ComingSoonButton
            icon={<FileText className="h-4 w-4" />}
            label="Form"
          />

          {/* Templates — apply an org template to this page */}
          <DropdownMenu onOpenChange={(o) => o && loadTemplates()}>
            <DropdownMenuTrigger asChild>
              <button
                disabled={applyingTemplate}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-sm bg-muted/40 hover:bg-muted/70 text-foreground/80 hover:text-foreground transition-colors disabled:opacity-50"
              >
                <LayoutTemplate className="h-4 w-4" />
                Templates
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="start"
              className="w-56 max-h-80 overflow-y-auto"
            >
              {!templatesLoaded ? (
                <DropdownMenuItem disabled>Loading…</DropdownMenuItem>
              ) : templates.length === 0 ? (
                <DropdownMenuItem disabled>No templates yet</DropdownMenuItem>
              ) : (
                templates.map((t) => (
                  <DropdownMenuItem
                    key={t.id}
                    onClick={() => handleApplyTemplate(t.id)}
                  >
                    <LayoutTemplate className="h-4 w-4 mr-2" />
                    <span className="truncate">{t.name}</span>
                    {t.database_name && (
                      <span className="ml-auto text-[10px] uppercase tracking-wide opacity-60 truncate max-w-[80px]">
                        {t.database_name}
                      </span>
                    )}
                  </DropdownMenuItem>
                ))
              )}
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Overflow / more — extra actions */}
          <DropdownMenu onOpenChange={(o) => o && loadTemplates()}>
            <DropdownMenuTrigger asChild>
              <button
                aria-label="More"
                className="inline-flex items-center justify-center h-8 w-8 rounded-full bg-muted/40 hover:bg-muted/70 text-foreground/70 hover:text-foreground transition-colors"
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-56">
              <DropdownMenuItem onClick={() => setCreateTemplateOpen(true)}>
                <Wand2 className="h-4 w-4 mr-2" />
                Generate template with AI
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleCreateDatabase("table")}>
                <Plus className="h-4 w-4 mr-2" />
                New inline database
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setCreateTemplateOpen(true)}>
                <BookTemplate className="h-4 w-4 mr-2" />
                Create custom template
              </DropdownMenuItem>
              <div className="my-1 h-px bg-border" />
              <div className="px-2 py-1 text-[10px] uppercase tracking-wide text-muted-foreground">
                Custom templates
              </div>
              {!templatesLoaded ? (
                <DropdownMenuItem disabled>Loading…</DropdownMenuItem>
              ) : templates.length === 0 ? (
                <DropdownMenuItem disabled>
                  <BookTemplate className="h-4 w-4 mr-2" />
                  No custom templates
                </DropdownMenuItem>
              ) : (
                templates.slice(0, 6).map((t) => (
                  <DropdownMenuItem
                    key={t.id}
                    onClick={() => handleApplyTemplate(t.id)}
                  >
                    <BookTemplate className="h-4 w-4 mr-2" />
                    <span className="truncate">{t.name}</span>
                  </DropdownMenuItem>
                ))
              )}
              <div className="my-1 h-px bg-border" />
              <ComingSoonItem
                icon={<Upload className="h-4 w-4 mr-2" />}
                label="Import"
              />
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      <AskAiDialog
        open={askAiOpen}
        onOpenChange={setAskAiOpen}
        pageTitle={pageTitle}
        pageId={pageId}
        onCreateTemplate={(desc) => {
          setCreateTemplateInitialPrompt(desc);
          setCreateTemplateOpen(true);
        }}
      />
      <CreateTemplateDialog
        open={createTemplateOpen}
        onOpenChange={(o) => {
          setCreateTemplateOpen(o);
          if (!o) setCreateTemplateInitialPrompt("");
        }}
        initialPrompt={createTemplateInitialPrompt}
        orgSlug={orgSlug}
        onCreated={reloadTemplates}
      />
    </TooltipProvider>
  );
}

function ComingSoonButton({
  icon,
  label,
}: {
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          disabled
          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-sm bg-muted/30 text-foreground/40 cursor-not-allowed"
        >
          {icon}
          {label}
        </button>
      </TooltipTrigger>
      <TooltipContent>Coming soon</TooltipContent>
    </Tooltip>
  );
}

function ComingSoonItem({
  icon,
  label,
}: {
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <DropdownMenuItem disabled className="text-foreground/40">
      {icon}
      {label}
      <span className="ml-auto text-[10px] uppercase tracking-wide opacity-60">
        Soon
      </span>
    </DropdownMenuItem>
  );
}
