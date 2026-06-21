"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Plus, Database, FileText, FolderOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BusyInline } from "@/components/ui/spinner";
import { StitchedBorder } from "@/components/ui/stitched-border";
import { WorkspaceIllustration } from "./workspace-illustration";
import { RenderStoredIcon } from "./render-stored-icon";
import { workspacePageHref } from "@/lib/utils/page-slug";
import { createPage, createDatabase } from "@/lib/actions/workspace";
import { broadcastWorkspaceTreeChanged } from "@/lib/workspace/tree-broadcast";
import type { HomeIllustration } from "@/lib/workspace/home-illustration";

interface PageNode {
  id: string;
  title: string;
  icon: string | null;
  page_type: "page" | "database" | "database_row";
}

interface Teamspace {
  id: string;
  name: string;
  icon: string | null;
}

// Dashed "stitched" card — mirrors the workspace-home Card so a teamspace home
// reads with the same hand-drawn UI as the main workspace home.
function Card({ page }: { page: PageNode }) {
  const isUntitled = !page.title?.trim();
  return (
    <Link
      href={workspacePageHref("staging", page)}
      className="group relative flex items-center gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-foreground/30"
    >
      {isUntitled && <StitchedBorder className="text-foreground/35" />}
      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-muted text-muted-foreground">
        {page.icon ? (
          <RenderStoredIcon value={page.icon} size={18} />
        ) : page.page_type === "database" ? (
          <Database className="h-4 w-4" />
        ) : (
          <FileText className="h-4 w-4" />
        )}
      </div>
      <span className="min-w-0 flex-1 truncate font-medium">
        {page.title || "Untitled"}
      </span>
    </Link>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-xs font-bold uppercase tracking-[0.18em] text-muted-foreground">
      {children}
    </p>
  );
}

export function TeamspaceHome({
  teamspace,
  pages,
  initialHomeIllustration,
}: {
  teamspace: Teamspace;
  pages: PageNode[];
  initialHomeIllustration: HomeIllustration;
}) {
  const router = useRouter();
  const [creating, setCreating] = useState<null | "page" | "db">(null);
  const [pending, startTransition] = useTransition();

  const docs = pages.filter((p) => p.page_type !== "database");
  const databases = pages.filter((p) => p.page_type === "database");

  // Create scoped to THIS teamspace (pass teamspace.id so the new item lands here,
  // not in Private). Optimistic navigate mirrors workspace-home.
  const newPage = () => {
    setCreating("page");
    const id = crypto.randomUUID();
    router.push(workspacePageHref("staging", { id, title: "" }));
    void createPage(null, "", "page", teamspace.id, id).then(() =>
      broadcastWorkspaceTreeChanged(),
    );
    setCreating(null);
  };
  const newDatabase = () => {
    setCreating("db");
    startTransition(async () => {
      const d = await createDatabase(null, "Untitled", undefined, teamspace.id);
      if (d) router.push(workspacePageHref("staging", d));
      broadcastWorkspaceTreeChanged();
      setCreating(null);
    });
  };

  return (
    <div className="mx-auto max-w-5xl px-6 py-10 sm:px-10">
      {/* Hero — same shape as the workspace home, scoped to the teamspace */}
      <section className="flex flex-col items-start justify-between gap-8 md:flex-row md:items-center">
        <div className="max-w-xl">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-muted-foreground">
            Teamspace
          </p>
          <h1 className="mt-4 flex items-center gap-3 text-4xl font-bold tracking-tight sm:text-5xl">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-muted text-muted-foreground">
              {teamspace.icon ? (
                <RenderStoredIcon value={teamspace.icon} size={24} />
              ) : (
                <FolderOpen className="h-6 w-6" />
              )}
            </span>
            {teamspace.name}
          </h1>
          <p
            className="mt-4 text-lg text-muted-foreground"
            style={{ fontFamily: "var(--font-body)" }}
          >
            Knowledge &amp; data for {teamspace.name} — docs, databases and
            hand-offs, all in one place.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-2">
            <Button onClick={newPage} disabled={pending || creating !== null}>
              {creating === "page" ? (
                <BusyInline label="Creating" />
              ) : (
                <>
                  <Plus className="mr-1.5 h-4 w-4" />
                  New page
                </>
              )}
            </Button>
            <Button
              variant="outline"
              onClick={newDatabase}
              disabled={pending || creating !== null}
            >
              {creating === "db" ? (
                <BusyInline label="Creating" />
              ) : (
                <>
                  <Database className="mr-1.5 h-4 w-4" />
                  New database
                </>
              )}
            </Button>
          </div>
        </div>
        <WorkspaceIllustration hasTeam initial={initialHomeIllustration} />
      </section>

      <hr className="my-12 border-border" />

      {pages.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-border/70 p-10 text-center text-muted-foreground">
          <FolderOpen className="mx-auto mb-3 h-8 w-8 opacity-50" />
          <p className="font-medium">This teamspace is empty.</p>
          <p className="mt-1 text-sm">
            Create the first page or database to get started.
          </p>
        </div>
      ) : (
        <div className="space-y-12">
          {docs.length > 0 && (
            <section>
              <div className="mb-4">
                <SectionLabel>Pages</SectionLabel>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {docs.map((p) => (
                  <Card key={p.id} page={p} />
                ))}
              </div>
            </section>
          )}
          {databases.length > 0 && (
            <section>
              <div className="mb-4">
                <SectionLabel>Databases</SectionLabel>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {databases.map((p) => (
                  <Card key={p.id} page={p} />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
