"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  FileText,
  Database,
  Plus,
  FolderOpen,
  Star,
  ArrowRight,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { createPage, createDatabase } from "@/lib/actions/workspace";
import { workspacePageHref } from "@/lib/utils/page-slug";
import { WorkspaceThemePicker } from "./workspace-theme-picker";
import { RenderStoredIcon } from "./render-stored-icon";
import { Display, SectionLabel } from "./typography";
import { WorkspaceIllustration } from "./workspace-illustration";
import type { HomeIllustration } from "@/lib/actions/workspace-preferences";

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

function Card({
  page,
}: {
  page: { id: string; title: string; icon: string | null; page_type: string };
}) {
  const isDb = page.page_type === "database";
  return (
    <Link
      href={workspacePageHref("staging", page)}
      className="group flex flex-col gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-foreground/30 hover:bg-muted"
    >
      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-muted text-muted-foreground group-hover:bg-background">
        {page.icon ? (
          <RenderStoredIcon value={page.icon} size={18} />
        ) : isDb ? (
          <Database className="h-4 w-4" />
        ) : (
          <FileText className="h-4 w-4" />
        )}
      </div>
      <div className="min-w-0">
        <div className="truncate font-medium">{page.title || "Untitled"}</div>
        <div className="text-xs text-muted-foreground">
          {isDb ? "Database" : "Page"}
        </div>
      </div>
    </Link>
  );
}

export function WorkspaceHome({
  pages,
  teamspaces,
  favorites,
  initialThemeId,
  initialHomeIllustration,
}: {
  pages: PageNode[];
  teamspaces: TeamspaceNode[];
  favorites: FavNode[];
  initialThemeId: string;
  initialHomeIllustration: HomeIllustration;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [creating, setCreating] = useState<null | "page" | "db">(null);
  const hasTeam = teamspaces.length > 0;

  const top = pages.filter(
    (p) => !p.parent_id && p.page_type !== "database_row",
  );
  const databases = top.filter((p) => p.page_type === "database");
  const docs = top.filter((p) => p.page_type === "page");

  // Page/db creation hits the DB then navigates — a ~2s round trip. Flag which
  // action is in flight so its button can show a spinner + "Creating…" instead
  // of sitting dead, which reads as a frozen UI. We don't clear `creating` on
  // success: navigation unmounts this view, so the spinner stays until the new
  // page paints (no flash back to the idle label).
  const newPage = () => {
    setCreating("page");
    startTransition(async () => {
      const p = await createPage(null, "Untitled", "page");
      if (p) router.push(workspacePageHref("staging", p));
      else setCreating(null);
      router.refresh();
    });
  };
  const newDatabase = () => {
    setCreating("db");
    startTransition(async () => {
      const d = await createDatabase(null, "Untitled", undefined, null);
      if (d) router.push(workspacePageHref("staging", d));
      else setCreating(null);
      router.refresh();
    });
  };

  return (
    <div className="mx-auto max-w-5xl px-6 py-10 sm:px-10">
      {/* Hero */}
      <section className="flex flex-col items-start justify-between gap-8 md:flex-row md:items-center">
        <div className="max-w-xl">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-muted-foreground">
            Workspace
          </p>
          <Display className="mt-4">
            Your all-in-one
            <br />
            workspace.
          </Display>
          <p
            className="mt-4 text-lg text-muted-foreground"
            style={{ fontFamily: "var(--font-body)" }}
          >
            One place for your docs, databases and ideas — for your whole team.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-2">
            <Button onClick={newPage} disabled={pending}>
              {creating === "page" ? (
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
              ) : (
                <Plus className="mr-1.5 h-4 w-4" />
              )}
              {creating === "page" ? "Creating…" : "New page"}
            </Button>
            <Button variant="outline" onClick={newDatabase} disabled={pending}>
              {creating === "db" ? (
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
              ) : (
                <Database className="mr-1.5 h-4 w-4" />
              )}
              {creating === "db" ? "Creating…" : "New database"}
            </Button>
            <WorkspaceThemePicker initialThemeId={initialThemeId} />
          </div>
        </div>
        <WorkspaceIllustration hasTeam={hasTeam} initial={initialHomeIllustration} />
      </section>

      <hr className="my-12 border-border" />

      {/* Favorites */}
      {favorites.length > 0 && (
        <Section title="Favorites" icon={<Star className="h-4 w-4 text-primary" />}>
          {favorites.map((f) => (
            <Card key={f.id} page={f} />
          ))}
        </Section>
      )}

      {/* Recent docs */}
      {docs.length > 0 && (
        <Section title="Pages">
          {docs.slice(0, 12).map((p) => (
            <Card key={p.id} page={p} />
          ))}
        </Section>
      )}

      {/* Databases */}
      {databases.length > 0 && (
        <Section title="Databases">
          {databases.slice(0, 12).map((p) => (
            <Card key={p.id} page={p} />
          ))}
        </Section>
      )}

      {/* Teamspaces */}
      {teamspaces.length > 0 && (
        <div className="mt-12">
          <div className="mb-4">
            <SectionLabel>Teamspaces</SectionLabel>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {teamspaces.map((ts) => (
              <div
                key={ts.id}
                className="flex items-center gap-3 rounded-xl border border-border bg-card p-4"
              >
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                  {ts.icon ? (
                    <RenderStoredIcon value={ts.icon} size={18} />
                  ) : (
                    <FolderOpen className="h-4 w-4" />
                  )}
                </div>
                <span className="font-medium">{ts.name}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Empty state */}
      {top.length === 0 && favorites.length === 0 && (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border py-16 text-center">
          <p className="text-muted-foreground">Nothing here yet.</p>
          <Button onClick={newPage} disabled={pending}>
            <Plus className="mr-1.5 h-4 w-4" /> Create your first page
          </Button>
        </div>
      )}
    </div>
  );
}

function Section({
  title,
  icon,
  children,
}: {
  title: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="mb-10">
      <div className="mb-4 flex items-center gap-2">
        {icon}
        <SectionLabel>{title}</SectionLabel>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{children}</div>
    </div>
  );
}
