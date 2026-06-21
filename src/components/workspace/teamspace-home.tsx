"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Plus, Database, FileText, FolderOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BusyInline } from "@/components/ui/spinner";
import { StitchedBorder } from "@/components/ui/stitched-border";
import { cn } from "@/lib/utils";
import {
  Frame,
  BrushDefs,
  FIGURE_BOX,
  BRUSH_FILTER,
} from "./workspace-illustration";
import { RenderStoredIcon } from "./render-stored-icon";
import { workspacePageHref } from "@/lib/utils/page-slug";
import { createPage, createDatabase } from "@/lib/actions/workspace";
import { broadcastWorkspaceTreeChanged } from "@/lib/workspace/tree-broadcast";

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

// Hand-drawn hero accent (the "paper-plane + dashed trail" look): a faint
// scatter of "+" marks plus an origami plane flying along a dashed loop. Pure
// decoration — sits behind the hero text, never intercepts clicks.
export function HeroDoodle() {
  // Deterministic + scatter (no Math.random so SSR/client match).
  const plus = Array.from({ length: 36 }, (_, i) => ({
    left: ((i * 37) % 100),
    top: ((i * 53) % 100),
    s: 7 + ((i * 13) % 6),
  }));
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 overflow-hidden text-foreground/25"
    >
      {plus.map((p, i) => (
        <span
          key={i}
          className="absolute select-none leading-none"
          style={{ left: `${p.left}%`, top: `${p.top}%`, fontSize: p.s }}
        >
          +
        </span>
      ))}
    </div>
  );
}

// Small origami plane + tiny dashed trail, shown inline beside the teamspace
// name (the "jahaz with the name" look).
export function NamePlane() {
  return (
    <svg
      aria-hidden
      className="ml-1.5 inline-block h-7 w-20 shrink-0 text-foreground/45"
      viewBox="0 0 84 28"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path
        d="M2 22 C 12 26, 14 6, 26 14 S 44 24, 54 12"
        strokeDasharray="4 4"
      />
      {/* origami plane (lucide-send shape: the M22 2 L11 13 crease is centered) */}
      <g transform="translate(50 -2) scale(0.7)">
        <path d="M22 2 L15 22 L11 13 L2 9 Z" />
        <path d="M22 2 L11 13" />
      </g>
    </svg>
  );
}

// Original line-art illustration (our own design — not traced from any stock
// art): three Polaroid photos pegged to a string, in the common "hanging
// pictures" motif. currentColor so it tints to the theme; brush filter to match
// the workspace illustration's hand-drawn frame.
export function HangingPicturesIllustration() {
  const cards: { x: number; y: number; rot: number; icon: "scene" | "flower" | "leaf" }[] = [
    { x: 16, y: 44, rot: -8, icon: "scene" },
    { x: 78, y: 56, rot: 5, icon: "flower" },
    { x: 138, y: 46, rot: 10, icon: "leaf" },
  ];
  const petals = [0, 1, 2, 3, 4];
  return (
    <svg
      aria-hidden
      viewBox="0 0 200 150"
      className="h-full w-full"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.4}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={BRUSH_FILTER}
    >
      {/* the string the photos hang from */}
      <path d="M6 30 Q 100 12 194 34" className="text-foreground/50" />
      {cards.map((c, i) => (
        <g key={i} transform={`translate(${c.x} ${c.y}) rotate(${c.rot})`}>
          {/* peg/clip up to the string */}
          <line x1="22" y1="-13" x2="22" y2="-2" className="text-foreground/40" />
          <rect className="fill-foreground/15" x="18" y="-7" width="8" height="7" rx="1.5" />
          {/* polaroid card */}
          <rect className="fill-card" x="0" y="0" width="44" height="52" rx="2.5" />
          <rect className="fill-foreground/5" x="5" y="5" width="34" height="29" />
          {c.icon === "scene" && (
            <g>
              <circle cx="32" cy="12" r="3" />
              <path className="fill-foreground/12" d="M6 34 L15 21 L21 29 L26 23 L38 34 Z" />
            </g>
          )}
          {c.icon === "flower" && (
            <g>
              {petals.map((k) => {
                const a = (k / 5) * Math.PI * 2 - Math.PI / 2;
                return (
                  <circle
                    key={k}
                    className="fill-foreground/12"
                    cx={22 + Math.cos(a) * 7}
                    cy={20 + Math.sin(a) * 7}
                    r="3.6"
                  />
                );
              })}
              <circle cx="22" cy="20" r="3" />
            </g>
          )}
          {c.icon === "leaf" && (
            <g>
              <path className="fill-foreground/10" d="M22 6 C12 13 12 27 22 33 C32 27 32 13 22 6 Z" />
              <path d="M22 6 L22 33" />
            </g>
          )}
        </g>
      ))}
    </svg>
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
}: {
  teamspace: Teamspace;
  pages: PageNode[];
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
      {/* Hero — same shape as the workspace home, scoped to the teamspace,
          with the hand-drawn paper-plane doodle behind it. */}
      <section className="relative flex flex-col items-start justify-between gap-8 overflow-hidden md:flex-row md:items-center">
        <HeroDoodle />
        <div className="relative z-10 max-w-xl">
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
            <NamePlane />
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
        {/* Same FIGURE_BOX size + Frame + brush as the workspace illustration,
            with our own line-art team illustration inside. */}
        <div className={cn("relative z-10", FIGURE_BOX)}>
          <BrushDefs />
          <Frame>
            <HangingPicturesIllustration />
          </Frame>
        </div>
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
