"use client";

import Link from "next/link";
import {
  Star,
  FileText,
  Database,
  Trash2,
  LayoutTemplate,
  Home,
} from "lucide-react";
import { buildPageSlug } from "@/lib/utils/page-slug";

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
 * Clean, workspace-only sidebar — Favorites, the page/teamspace tree, Templates
 * and Trash. No OKR app navigation.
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
      {pageIcon(p.page_type)}
      <span className="truncate">{p.title || "Untitled"}</span>
    </Link>
  );

  return (
    <aside className="flex h-screen w-64 shrink-0 flex-col overflow-y-auto border-r bg-background">
      <div className="border-b px-4 py-3">
        <Link href="/workspace" className="flex items-center gap-2 font-semibold">
          <Home className="h-4 w-4" />
          Workspace
        </Link>
      </div>

      <nav className="flex-1 space-y-5 px-2 py-3 text-sm">
        {favorites.length > 0 && (
          <div>
            <div className="mb-1 px-2 text-xs font-medium uppercase text-muted-foreground">
              Favorites
            </div>
            {favorites.map((f) => (
              <Link
                key={f.id}
                href={href(f)}
                className="flex items-center gap-2 rounded px-2 py-1 hover:bg-muted"
              >
                <Star className="h-4 w-4 shrink-0 text-amber-500" />
                <span className="truncate">{f.title || "Untitled"}</span>
              </Link>
            ))}
          </div>
        )}

        <div>
          <div className="mb-1 px-2 text-xs font-medium uppercase text-muted-foreground">
            Workspace
          </div>
          {teamspaces.map((ts) => {
            const items = byTeamspace(ts.id);
            if (items.length === 0) return null;
            return (
              <div key={ts.id} className="mb-2">
                <div className="px-2 py-1 text-xs font-medium text-muted-foreground">
                  {ts.name}
                </div>
                {items.map(Item)}
              </div>
            );
          })}
          {byTeamspace(null).length > 0 && (
            <div className="mb-2">
              <div className="px-2 py-1 text-xs font-medium text-muted-foreground">
                Private
              </div>
              {byTeamspace(null).map(Item)}
            </div>
          )}
        </div>
      </nav>

      <div className="space-y-1 border-t px-2 py-3 text-sm">
        <Link
          href="/workspace/templates"
          className="flex items-center gap-2 rounded px-2 py-1 hover:bg-muted"
        >
          <LayoutTemplate className="h-4 w-4 text-muted-foreground" />
          Templates
        </Link>
        <Link
          href="/workspace/trash"
          className="flex items-center gap-2 rounded px-2 py-1 hover:bg-muted"
        >
          <Trash2 className="h-4 w-4 text-muted-foreground" />
          Trash
        </Link>
      </div>
    </aside>
  );
}
