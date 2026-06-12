"use client";

import { useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileText, Database, Plus, FolderOpen, Star, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { createPage, createDatabase } from "@/lib/actions/workspace";
import { workspacePageHref } from "@/lib/utils/page-slug";
import { WorkspaceThemePicker } from "./workspace-theme-picker";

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

// A light, hand-drawn-style workspace doodle. Uses currentColor only, so it
// inherits the active theme (no hardcoded colors).
function WorkspaceDoodle() {
  return (
    <svg
      viewBox="0 0 240 200"
      fill="none"
      className="h-44 w-56 text-foreground/80"
      aria-hidden
    >
      <g
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {/* back page */}
        <rect x="46" y="40" width="96" height="120" rx="8" className="opacity-40" />
        {/* mid page */}
        <rect x="66" y="28" width="96" height="120" rx="8" className="opacity-70" />
        {/* front page */}
        <rect x="86" y="16" width="100" height="124" rx="8" fill="hsl(var(--background))" />
        <line x1="100" y1="44" x2="160" y2="44" />
        <line x1="100" y1="62" x2="172" y2="62" className="opacity-70" />
        <line x1="100" y1="80" x2="150" y2="80" className="opacity-70" />
        {/* little database stack */}
        <ellipse cx="62" cy="170" rx="26" ry="8" className="text-primary" />
        <path d="M36 170v14c0 4.4 11.6 8 26 8s26-3.6 26-8v-14" className="text-primary" />
        {/* sparkle */}
        <path d="M196 30l3 9 9 3-9 3-3 9-3-9-9-3 9-3 3-9z" className="text-primary" />
        {/* swoosh */}
        <path d="M24 96c-10 16-8 30 6 36" className="opacity-50" strokeDasharray="3 7" />
      </g>
    </svg>
  );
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
          <span className="text-lg leading-none">{page.icon}</span>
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
}: {
  pages: PageNode[];
  teamspaces: TeamspaceNode[];
  favorites: FavNode[];
  initialThemeId: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const top = pages.filter(
    (p) => !p.parent_id && p.page_type !== "database_row",
  );
  const databases = top.filter((p) => p.page_type === "database");
  const docs = top.filter((p) => p.page_type === "page");

  const newPage = () =>
    startTransition(async () => {
      const p = await createPage(null, "Untitled", "page");
      if (p) router.push(workspacePageHref("staging", p));
      router.refresh();
    });
  const newDatabase = () =>
    startTransition(async () => {
      const d = await createDatabase(null, "Untitled", undefined, null);
      if (d) router.push(workspacePageHref("staging", d));
      router.refresh();
    });

  return (
    <div className="mx-auto max-w-5xl px-6 py-14 sm:px-10">
      {/* Hero */}
      <section className="flex flex-col items-start justify-between gap-8 md:flex-row md:items-center">
        <div className="max-w-xl">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-muted-foreground">
            Workspace
          </p>
          <h1
            className="mt-4 text-4xl font-bold leading-[1.05] tracking-tight sm:text-5xl"
            style={{ fontFamily: "var(--font-heading)" }}
          >
            Your all-in-one
            <br />
            workspace.
          </h1>
          <p
            className="mt-4 text-lg text-muted-foreground"
            style={{ fontFamily: "var(--font-body)" }}
          >
            One place for your docs, databases and ideas — for your whole team.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-2">
            <Button onClick={newPage} disabled={pending}>
              <Plus className="mr-1.5 h-4 w-4" /> New page
            </Button>
            <Button variant="outline" onClick={newDatabase} disabled={pending}>
              <Database className="mr-1.5 h-4 w-4" /> New database
            </Button>
            <WorkspaceThemePicker initialThemeId={initialThemeId} />
          </div>
        </div>
        <WorkspaceDoodle />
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
          <h2 className="mb-4 text-sm font-bold uppercase tracking-wide text-muted-foreground">
            Teamspaces
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {teamspaces.map((ts) => (
              <div
                key={ts.id}
                className="flex items-center gap-3 rounded-xl border border-border bg-card p-4"
              >
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                  {ts.icon ? (
                    <span className="text-lg leading-none">{ts.icon}</span>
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
      <h2 className="mb-4 flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-muted-foreground">
        {icon}
        {title}
        <ArrowRight className="h-3.5 w-3.5 opacity-0" />
      </h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{children}</div>
    </div>
  );
}
