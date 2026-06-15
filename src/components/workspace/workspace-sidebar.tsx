"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Star,
  FileText,
  Database,
  Trash2,
  LayoutTemplate,
  Home,
  Plus,
  FilePlus2,
  DatabaseZap,
  LayoutGrid,
  Download,
  Users,
  ChevronRight,
} from "lucide-react";
import { BusyInline } from "@/components/ui/spinner";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { buildPageSlug } from "@/lib/utils/page-slug";
import {
  createTeamspace,
  createPage,
  createDatabase,
} from "@/lib/actions/workspace";
import { ImportMarkdownDialog } from "./import-markdown-dialog";
import { RenderStoredIcon } from "./render-stored-icon";

interface PageNode {
  id: string;
  title: string;
  icon: string | null;
  page_type: string;
  parent_id: string | null;
  teamspace_id: string | null;
}
interface FavNode {
  id: string;
  title: string;
  icon: string | null;
  page_type: string;
}
interface TeamspaceNode {
  id: string;
  name: string;
  icon: string | null;
}

const href = (p: { id: string; title: string | null }) =>
  `/workspace/${buildPageSlug(p.title ?? null, p.id)}`;

function pageIcon(type: string) {
  return type === "database" ? (
    <Database className="h-4 w-4 shrink-0 text-muted-foreground" />
  ) : (
    <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
  );
}

/**
 * A collapsible sidebar section. Default-collapsed so the tree stays short and
 * the sidebar itself doesn't need to scroll — only an expanded group reveals its
 * rows, and any overflow scrolls inside the nav, not the whole shell.
 */
function CollapsibleGroup({
  label,
  defaultOpen = false,
  action,
  children,
}: {
  label: string;
  defaultOpen?: boolean;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Collapsible defaultOpen={defaultOpen} className="group/cg">
      <div className="flex items-center justify-between pr-1">
        <CollapsibleTrigger className="flex flex-1 items-center gap-1 rounded px-2 py-1 text-xs font-bold uppercase tracking-wide text-foreground hover:bg-muted">
          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform group-data-[state=open]/cg:rotate-90" />
          <span className="truncate">{label}</span>
        </CollapsibleTrigger>
        {action}
      </div>
      <CollapsibleContent className="mt-0.5 space-y-0.5">
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
}

/**
 * Notion-style workspace sidebar: Home + New page, a "+" create menu, the
 * teamspace / private page tree, Favorites, and Templates / Trash. No OKR nav.
 */
export function WorkspaceSidebar({
  pages,
  teamspaces,
  favorites,
}: {
  pages: PageNode[];
  teamspaces: TeamspaceNode[];
  favorites: FavNode[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [importOpen, setImportOpen] = useState(false);
  // Which create action is mid-flight, so its trigger can show a spinner during
  // the ~2s create+navigate round trip instead of looking frozen.
  const [creating, setCreating] = useState<null | "page" | "db">(null);

  const go = (p: { id: string; title: string | null } | null) => {
    if (p) router.push(href(p));
    router.refresh();
    // The sidebar lives in the layout and does NOT unmount on navigation, so we
    // must clear `creating` ourselves — otherwise the "Creating…" spinner stays
    // stuck on the row forever after the new page opens.
    setCreating(null);
  };

  const newPage = () => {
    setCreating("page");
    startTransition(async () => go(await createPage(null, "Untitled", "page")));
  };
  const newDatabase = () => {
    setCreating("db");
    startTransition(async () =>
      go(await createDatabase(null, "Untitled", undefined, null)),
    );
  };
  const newTeamspace = () => {
    const name = window.prompt("Teamspace name");
    if (!name?.trim()) return;
    startTransition(async () => {
      await createTeamspace(name.trim());
      router.refresh();
    });
  };

  const top = pages.filter(
    (p) => !p.parent_id && p.page_type !== "database_row",
  );
  const byTeamspace = (tsId: string | null) =>
    top.filter((p) => (p.teamspace_id ?? null) === tsId);

  const Item = (p: PageNode) => (
    <Link
      key={p.id}
      href={href(p)}
      className="flex items-center gap-2 rounded px-2 py-1 hover:bg-muted"
    >
      {p.icon ? <RenderStoredIcon value={p.icon} size={16} /> : pageIcon(p.page_type)}
      <span className="truncate">{p.title || "Untitled"}</span>
    </Link>
  );

  const Row = ({
    icon,
    label,
    onClick,
    href: to,
    loading,
  }: {
    icon: React.ReactNode;
    label: string;
    onClick?: () => void;
    href?: string;
    loading?: boolean;
  }) => {
    const cls =
      "flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-muted";
    return to ? (
      <Link href={to} className={cls}>
        {icon}
        {label}
      </Link>
    ) : (
      <button type="button" onClick={onClick} disabled={pending} className={cls}>
        {loading ? (
          <BusyInline label="Creating" />
        ) : (
          <>
            {icon}
            {label}
          </>
        )}
      </button>
    );
  };

  return (
    <aside className="flex h-screen w-64 shrink-0 flex-col overflow-hidden border-r bg-background text-sm">
      <div className="border-b px-3 py-3">
        <Link
          href="/workspace"
          className="flex items-center gap-2 font-semibold"
        >
          <LayoutGrid className="h-4 w-4" />
          Workspace
        </Link>
      </div>

      <div className="px-2 py-2">
        <Row icon={<Home className="h-4 w-4 text-muted-foreground" />} label="Home" href="/workspace" />
        <Row icon={<FilePlus2 className="h-4 w-4 text-muted-foreground" />} label="New page" onClick={newPage} loading={creating === "page"} />
      </div>

      <nav className="scrollbar-thin flex-1 space-y-2 overflow-y-auto px-2 py-1">
        {favorites.length > 0 && (
          <CollapsibleGroup label="Favorites" defaultOpen>
            {favorites.map((f) => (
              <Link
                key={f.id}
                href={href(f)}
                className="flex items-center gap-2 rounded px-2 py-1 hover:bg-muted"
              >
                <Star className="h-4 w-4 shrink-0 text-primary" />
                <span className="truncate">{f.title || "Untitled"}</span>
              </Link>
            ))}
          </CollapsibleGroup>
        )}

        <div className="mb-1 flex items-center justify-between px-2 pt-2">
          <span className="text-xs font-bold uppercase tracking-wide text-foreground">
            Teamspaces
          </span>
          <DropdownMenu>
            <DropdownMenuTrigger
              className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              title="Add"
            >
              <Plus className="h-3.5 w-3.5" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-56">
              <DropdownMenuItem onClick={newPage}>
                <FilePlus2 className="mr-2 h-4 w-4" /> New Page
              </DropdownMenuItem>
              <DropdownMenuItem onClick={newDatabase}>
                <DatabaseZap className="mr-2 h-4 w-4" /> New Database
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href="/workspace/templates">
                  <LayoutGrid className="mr-2 h-4 w-4" /> Start from template
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href="/workspace/templates">
                  <LayoutTemplate className="mr-2 h-4 w-4" /> Manage templates
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setImportOpen(true)}>
                <Download className="mr-2 h-4 w-4" /> Import markdown
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={newTeamspace}>
                <Users className="mr-2 h-4 w-4" /> New Teamspace
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {teamspaces.map((ts) => {
          const items = byTeamspace(ts.id);
          return (
            <CollapsibleGroup key={ts.id} label={ts.name}>
              {items.length > 0 ? (
                items.map(Item)
              ) : (
                <div className="px-2 py-1 text-xs text-muted-foreground/60">
                  No pages yet
                </div>
              )}
            </CollapsibleGroup>
          );
        })}

        {byTeamspace(null).length > 0 && (
          <CollapsibleGroup label="Private">
            {byTeamspace(null).map(Item)}
          </CollapsibleGroup>
        )}
      </nav>

      <div className="space-y-1 border-t px-2 py-3">
        <Row icon={<LayoutTemplate className="h-4 w-4 text-muted-foreground" />} label="Templates" href="/workspace/templates" />
        <Row icon={<Download className="h-4 w-4 text-muted-foreground" />} label="Import" onClick={() => setImportOpen(true)} />
        <Row icon={<Trash2 className="h-4 w-4 text-muted-foreground" />} label="Trash" href="/workspace/trash" />
      </div>

      <ImportMarkdownDialog open={importOpen} onOpenChange={setImportOpen} />
    </aside>
  );
}
