"use client";

import { useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileText, Database, Plus, FolderOpen, Star, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { createPage, createDatabase } from "@/lib/actions/workspace";
import { workspacePageHref } from "@/lib/utils/page-slug";
import { WorkspaceThemePicker } from "./workspace-theme-picker";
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

// A hand-drawn-style workspace scene — layered pages, a database, a check seal
// and a little plant. currentColor + theme tokens only, so it adapts to any
// theme (no hardcoded colors).
function WorkspaceDoodle() {
  return (
    <svg
      viewBox="0 0 280 230"
      fill="none"
      className="h-52 w-64 shrink-0 text-foreground"
      aria-hidden
    >
      {/* dashed orbit */}
      <path
        d="M40 150C10 120 30 60 100 56s150-6 150 60-110 78-170 44"
        stroke="currentColor"
        strokeWidth="1.5"
        className="opacity-20"
        strokeDasharray="2 9"
        strokeLinecap="round"
      />

      <g
        stroke="currentColor"
        strokeWidth="2.25"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {/* back page */}
        <rect
          x="120"
          y="44"
          width="92"
          height="120"
          rx="10"
          className="opacity-25"
        />
        {/* mid page */}
        <rect
          x="104"
          y="54"
          width="92"
          height="120"
          rx="10"
          fill="hsl(var(--muted))"
          className="opacity-70"
        />
        {/* front page with folded corner */}
        <path
          d="M88 70a10 10 0 0 1 10-10h62l24 24v90a10 10 0 0 1-10 10H98a10 10 0 0 1-10-10V70z"
          fill="hsl(var(--card))"
        />
        <path d="M160 60v14a10 10 0 0 0 10 10h14" />
        <line x1="104" y1="100" x2="168" y2="100" />
        <line x1="104" y1="118" x2="176" y2="118" className="opacity-60" />
        <line x1="104" y1="136" x2="148" y2="136" className="opacity-60" />

        {/* database cylinder */}
        <g className="text-primary" stroke="currentColor">
          <ellipse cx="58" cy="150" rx="30" ry="10" fill="hsl(var(--primary)/0.12)" />
          <path d="M28 150v26c0 5.5 13.4 10 30 10s30-4.5 30-10v-26" />
          <path d="M28 163c0 5.5 13.4 10 30 10s30-4.5 30-10" className="opacity-70" />
        </g>

        {/* check seal badge */}
        <g className="text-primary" stroke="currentColor">
          <path
            d="M214 36l7 5 8-3 3 8 8 4-3 8 3 8-8 4-3 8-8-3-7 5-7-5-8 3-3-8-8-4 3-8-3-8 8-4 3-8 8 3 7-5z"
            fill="hsl(var(--primary)/0.12)"
            strokeWidth="2"
          />
          <path d="M204 60l6 6 12-13" strokeWidth="2.5" />
        </g>

        {/* little plant */}
        <g className="text-primary" stroke="currentColor">
          <path d="M232 196v-26" />
          <path d="M232 178c-9 0-15-6-15-15 9 0 15 6 15 15z" fill="hsl(var(--primary)/0.12)" />
          <path d="M232 184c9 0 15-6 15-15-9 0-15 6-15 15z" fill="hsl(var(--primary)/0.12)" />
          <path d="M222 196h20" />
        </g>

        {/* sparkles */}
        <path d="M86 40l2.5 7 7 2.5-7 2.5-2.5 7-2.5-7-7-2.5 7-2.5 2.5-7z" className="text-primary" strokeWidth="1.75" />
        <path d="M150 200l2 5.5 5.5 2-5.5 2-2 5.5-2-5.5-5.5-2 5.5-2 2-5.5z" className="opacity-50" strokeWidth="1.5" />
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
      <h2 className="mb-4 flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-muted-foreground">
        {icon}
        {title}
        <ArrowRight className="h-3.5 w-3.5 opacity-0" />
      </h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{children}</div>
    </div>
  );
}
