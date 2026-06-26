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
  MoreHorizontal,
  Trash2,
  Lock,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { BusyInline } from "@/components/ui/spinner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  createPage,
  createDatabase,
  archivePage,
  deleteTeamspace,
} from "@/lib/actions/workspace";
import { broadcastWorkspaceTreeChanged } from "@/lib/workspace/tree-broadcast";
import { cn } from "@/lib/utils";
import { useUserSafe } from "@/contexts/user-context";
import { StitchedBorder } from "@/components/ui/stitched-border";
import { workspacePageHref } from "@/lib/utils/page-slug";
import { WorkspaceThemePicker } from "./workspace-theme-picker";
import { RenderStoredIcon } from "./render-stored-icon";
import { useRoomPrefetch } from "./use-room-prefetch";
import { toastDeleteDenied } from "./delete-denied-toast";
import { Display, SectionLabel } from "./typography";
import { WorkspaceIllustration } from "./workspace-illustration";
import { useConfirm } from "./confirm-dialog";
import type { HomeIllustration } from "@/lib/actions/workspace-preferences";

interface PageNode {
  id: string;
  title: string;
  icon: string | null;
  page_type: string;
  parent_id: string | null;
  teamspace_id: string | null;
  updated_at?: string | null;
}

// Most-recently-updated first, so a just-created or just-edited page surfaces
// at the top of the Home grid (and stays within the visible cap).
const byRecent = (a: PageNode, b: PageNode) =>
  (b.updated_at ?? "").localeCompare(a.updated_at ?? "");

// How many cards each Home section shows before "N of M" kicks in.
const HOME_SECTION_CAP = 12;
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
  onDelete,
}: {
  page: { id: string; title: string; icon: string | null; page_type: string };
  onDelete?: () => void;
}) {
  const isDb = page.page_type === "database";
  // An untitled / never-named card reads as a placeholder waiting for a title.
  // Instead of CSS `border-dashed` (renders as tiny dots), we draw the same
  // spaced "stitched" dashes as the home illustration frame — an SVG rect with
  // strokeDasharray 5/9 + round caps — so the look matches across the page.
  const isUntitled =
    !page.title?.trim() || page.title.trim().toLowerCase() === "untitled";
  // Pre-connect this page's Liveblocks room on hover so its editor reveals
  // instantly on click.
  const roomPrefetch = useRoomPrefetch(page.id);
  return (
    <div className="group relative">
      <Link
        href={workspacePageHref("staging", page)}
        onMouseEnter={roomPrefetch.onMouseEnter}
        onMouseLeave={roomPrefetch.onMouseLeave}
        className={cn(
          "flex flex-col gap-3 rounded-xl border bg-card p-4 transition-colors hover:bg-muted",
          isUntitled
            ? "border-transparent"
            : "border-border hover:border-foreground/30",
        )}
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
        <div className="min-w-0 pr-6">
          <div className="truncate font-medium">{page.title || "Untitled"}</div>
          <div className="text-xs text-muted-foreground">
            {isDb ? "Database" : "Page"}
          </div>
        </div>
      </Link>
      {/* Untitled cards get the shared stitched boundary (same as the
          illustration frame). */}
      {isUntitled && <StitchedBorder className="text-foreground/35" />}
      {/* Three-dots menu lives OUTSIDE the Link so clicking it never navigates.
          Hover-revealed (always reachable via keyboard focus). */}
      {onDelete && (
        <div className="absolute right-2 top-2 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
          <DropdownMenu>
            <DropdownMenuTrigger
              className="rounded-md border border-border bg-background/80 p-1 text-muted-foreground backdrop-blur hover:bg-muted hover:text-foreground"
              title="Options"
            >
              <MoreHorizontal className="h-4 w-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-40">
              <DropdownMenuItem
                onClick={onDelete}
                className="text-destructive focus:text-destructive"
              >
                <Trash2 className="mr-2 h-4 w-4" /> Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}
    </div>
  );
}

/**
 * Create-page / create-database button with a destination chooser. With no
 * teamspaces it's a plain button that creates in Private; once teamspaces exist
 * it opens a menu so the user can pick Private or a specific teamspace, instead
 * of every new item silently landing in Private.
 */
function CreateButton({
  label,
  icon,
  busy,
  disabled,
  variant = "default",
  teamspaces,
  onCreate,
}: {
  label: string;
  icon: React.ReactNode;
  busy: boolean;
  disabled: boolean;
  variant?: "default" | "outline";
  teamspaces: TeamspaceNode[];
  onCreate: (teamspaceId: string | null) => void;
}) {
  const inner = busy ? (
    <BusyInline label="Creating" />
  ) : (
    <>
      {icon}
      {label}
    </>
  );

  if (teamspaces.length === 0) {
    return (
      <Button
        variant={variant}
        onClick={() => onCreate(null)}
        disabled={disabled || busy}
      >
        {inner}
      </Button>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant={variant} disabled={disabled || busy}>
          {inner}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        <DropdownMenuLabel>Create in</DropdownMenuLabel>
        <DropdownMenuItem onClick={() => onCreate(null)}>
          <Lock className="mr-2 h-4 w-4" /> Private
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {teamspaces.map((ts) => (
          <DropdownMenuItem key={ts.id} onClick={() => onCreate(ts.id)}>
            {ts.icon ? (
              <span className="mr-2">
                <RenderStoredIcon value={ts.icon} size={16} />
              </span>
            ) : (
              <FolderOpen className="mr-2 h-4 w-4" />
            )}
            <span className="truncate">{ts.name}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Small "Delete all" affordance for a section header. */
function DeleteAllButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-1 rounded px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-destructive"
    >
      <Trash2 className="h-3.5 w-3.5" /> Delete all
    </button>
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
  const confirm = useConfirm();
  const [pending, startTransition] = useTransition();
  const [, startDelete] = useTransition();
  const [creating, setCreating] = useState<null | "page" | "db">(null);
  // Optimistically hide deleted items so the grid updates the instant the user
  // confirms, before the server round trip + router.refresh lands.
  const [removed, setRemoved] = useState<Set<string>>(new Set());
  const hasTeam = teamspaces.length > 0;
  // Only the workspace owner gets the owner-level bulk-delete affordances
  // ("Delete all", teamspace delete). Members keep individual delete, but the
  // server rejects deleting anything they didn't create — surfaced as a
  // friendly toast below.
  const userCtx = useUserSafe();
  const isOwner = userCtx?.user?.role === "org_owner";

  const isGone = (id: string) => removed.has(id);
  const hide = (ids: string[]) =>
    setRemoved((s) => new Set([...s, ...ids]));
  const unhide = (ids: string[]) =>
    setRemoved((s) => {
      const n = new Set(s);
      ids.forEach((id) => n.delete(id));
      return n;
    });

  const top = pages.filter(
    (p) => !p.parent_id && p.page_type !== "database_row",
  );
  const databases = top
    .filter((p) => p.page_type === "database" && !isGone(p.id))
    .sort(byRecent);
  const docs = top
    .filter((p) => p.page_type === "page" && !isGone(p.id))
    .sort(byRecent);
  const favs = favorites.filter((f) => !isGone(f.id));
  const teams = teamspaces.filter((t) => !isGone(t.id));

  // Delete a single page/database — archive to Trash (recoverable). Optimistic
  // hide, restore on failure.
  const deletePageCard = (id: string, kind: string) => {
    hide([id]);
    startDelete(async () => {
      const ok = await archivePage(id);
      if (ok) {
        toast.success(`${kind} moved to Trash`);
        broadcastWorkspaceTreeChanged();
        router.refresh();
      } else {
        unhide([id]);
        toastDeleteDenied();
      }
    });
  };

  // Delete all pages/databases in a section — archive each to Trash. Confirmed
  // because it touches many items at once (still recoverable from Trash).
  const deleteAll = async (items: { id: string }[], kind: string) => {
    if (!items.length) return;
    if (
      !(await confirm({
        title: `Move all ${items.length} ${kind} to Trash?`,
        description: "You can restore them from Trash.",
        destructive: true,
        confirmLabel: "Move to Trash",
      }))
    )
      return;
    const ids = items.map((i) => i.id);
    hide(ids);
    startDelete(async () => {
      const results = await Promise.all(ids.map((id) => archivePage(id)));
      const okCount = results.filter(Boolean).length;
      const failed = ids.filter((_, i) => !results[i]);
      if (failed.length) unhide(failed);
      toast.success(`Moved ${okCount} ${kind} to Trash`);
      broadcastWorkspaceTreeChanged();
      router.refresh();
    });
  };

  // Teamspaces delete permanently (deleteTeamspace), so always confirm. Their
  // pages are unlinked to "Private", not destroyed.
  const deleteTeamspaceCard = async (id: string) => {
    if (
      !(await confirm({
        title: "Delete this teamspace?",
        description:
          "Its pages move to Private (they are not deleted).",
        destructive: true,
        confirmLabel: "Delete",
      }))
    )
      return;
    hide([id]);
    startDelete(async () => {
      const ok = await deleteTeamspace(id);
      if (ok) {
        toast.success("Teamspace deleted");
        broadcastWorkspaceTreeChanged();
        router.refresh();
      } else {
        unhide([id]);
        toast.error("Couldn't delete teamspace");
      }
    });
  };

  const deleteAllTeamspaces = async () => {
    if (!teams.length) return;
    if (
      !(await confirm({
        title: `Delete all ${teams.length} teamspaces?`,
        description: "Their pages move to Private (not deleted).",
        destructive: true,
        confirmLabel: "Delete all",
      }))
    )
      return;
    const ids = teams.map((t) => t.id);
    hide(ids);
    startDelete(async () => {
      const results = await Promise.all(ids.map((id) => deleteTeamspace(id)));
      const failed = ids.filter((_, i) => !results[i]);
      if (failed.length) unhide(failed);
      toast.success("Teamspaces deleted");
      broadcastWorkspaceTreeChanged();
      router.refresh();
    });
  };

  // Page/db creation hits the DB then navigates — a ~2s round trip. Flag which
  // action is in flight so its button shows a spinner + "Creating…" during the
  // create, instead of sitting dead (reads as frozen). Always clear `creating`
  // once the work + navigation kick off: this home view usually unmounts on
  // navigation, but clearing unconditionally also covers the case where it
  // doesn't (e.g. create failed, or the route resolves to the same view) so the
  // label can never stay stuck on "Creating…".
  // teamspaceId picks the destination: null = Private, otherwise the chosen
  // teamspace. createPage/createDatabase persist teamspace_id so the new item
  // lands where the user asked instead of always defaulting to Private.
  const newPage = async (teamspaceId: string | null = null) => {
    setCreating("page");
    // Create FIRST, then navigate. The button shows BusyInline ("Creating… NN%")
    // during the await, then we push to the page that now EXISTS — so its load
    // path resolves on the first try. The old optimistic flow navigated before
    // the row landed, forcing getWorkspacePage's retry loop (up to ~3s of
    // backoff round-trips) to spin while it raced the background insert — the
    // bulk of the "12.5s, too many calls" on a fresh page. Plain async (no
    // startTransition) so the router.push reliably fires after the await.
    const newId = crypto.randomUUID();
    const p = await createPage(null, "", "page", teamspaceId, newId);
    if (p) {
      broadcastWorkspaceTreeChanged();
      router.push(workspacePageHref("staging", p));
    } else {
      setCreating(null);
      toast.error("Couldn't create the page", {
        id: "page-create-failed",
        description: "It didn't save. Please try again.",
      });
    }
  };
  const newDatabase = (teamspaceId: string | null = null) => {
    setCreating("db");
    // A database create does extra setup (default view + properties), so
    // optimistic navigation could abort it mid-insert — await first, then
    // navigate (same split as createDatabaseRowFromTemplate). The redundant
    // router.refresh() is dropped: we're leaving the home, and the sidebar
    // updates via the broadcast below without another server round-trip.
    startTransition(async () => {
      const d = await createDatabase(null, "Untitled", undefined, teamspaceId);
      if (d) router.push(workspacePageHref("staging", d));
      broadcastWorkspaceTreeChanged();
      setCreating(null);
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
            <CreateButton
              label="New page"
              icon={<Plus className="mr-1.5 h-4 w-4" />}
              busy={creating === "page"}
              disabled={pending}
              teamspaces={teams}
              onCreate={newPage}
            />
            <CreateButton
              label="New database"
              icon={<Database className="mr-1.5 h-4 w-4" />}
              variant="outline"
              busy={creating === "db"}
              disabled={pending}
              teamspaces={teams}
              onCreate={newDatabase}
            />
            <WorkspaceThemePicker initialThemeId={initialThemeId} />
          </div>
        </div>
        <WorkspaceIllustration hasTeam={hasTeam} initial={initialHomeIllustration} />
      </section>

      <hr className="my-12 border-border" />

      {/* Favorites */}
      {favs.length > 0 && (
        <Section title="Favorites" icon={<Star className="h-4 w-4 text-primary" />}>
          {favs.map((f) => (
            <Card
              key={f.id}
              page={f}
              onDelete={() =>
                deletePageCard(f.id, f.page_type === "database" ? "Database" : "Page")
              }
            />
          ))}
        </Section>
      )}

      {/* Recent docs */}
      {docs.length > 0 && (
        <Section
          title="Pages"
          count={{ shown: Math.min(HOME_SECTION_CAP, docs.length), total: docs.length }}
          action={
            isOwner ? (
              <DeleteAllButton onClick={() => deleteAll(docs, "pages")} />
            ) : undefined
          }
        >
          {docs.slice(0, HOME_SECTION_CAP).map((p) => (
            <Card key={p.id} page={p} onDelete={() => deletePageCard(p.id, "Page")} />
          ))}
        </Section>
      )}

      {/* Databases */}
      {databases.length > 0 && (
        <Section
          title="Databases"
          count={{
            shown: Math.min(HOME_SECTION_CAP, databases.length),
            total: databases.length,
          }}
          action={
            isOwner ? (
              <DeleteAllButton onClick={() => deleteAll(databases, "databases")} />
            ) : undefined
          }
        >
          {databases.slice(0, HOME_SECTION_CAP).map((p) => (
            <Card
              key={p.id}
              page={p}
              onDelete={() => deletePageCard(p.id, "Database")}
            />
          ))}
        </Section>
      )}

      {/* Teamspaces */}
      {teams.length > 0 && (
        <div className="mt-12">
          <div className="mb-4 flex items-center justify-between gap-2">
            <SectionLabel>Teamspaces</SectionLabel>
            {isOwner && <DeleteAllButton onClick={deleteAllTeamspaces} />}
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {teams.map((ts) => (
              <Link
                key={ts.id}
                href={`/workspace/teamspace/${ts.id}`}
                className="group relative flex items-center gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-foreground/30"
              >
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                  {ts.icon ? (
                    <RenderStoredIcon value={ts.icon} size={18} />
                  ) : (
                    <FolderOpen className="h-4 w-4" />
                  )}
                </div>
                <span className="min-w-0 flex-1 truncate pr-6 font-medium">
                  {ts.name}
                </span>
                {isOwner && (
                  <div
                    className="absolute right-2 top-1/2 -translate-y-1/2 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100"
                    onClick={(e) => {
                      // The ⋯ menu lives inside the card Link — don't let a click
                      // on it navigate to the teamspace home.
                      e.preventDefault();
                      e.stopPropagation();
                    }}
                  >
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        className="rounded-md border border-border bg-background/80 p-1 text-muted-foreground backdrop-blur hover:bg-muted hover:text-foreground"
                        title="Options"
                      >
                        <MoreHorizontal className="h-4 w-4" />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-40">
                        <DropdownMenuItem
                          onClick={() => deleteTeamspaceCard(ts.id)}
                          className="text-destructive focus:text-destructive"
                        >
                          <Trash2 className="mr-2 h-4 w-4" /> Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                )}
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Empty state */}
      {docs.length === 0 &&
        databases.length === 0 &&
        favs.length === 0 &&
        teams.length === 0 && (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border py-16 text-center">
          <p className="text-muted-foreground">Nothing here yet.</p>
          <Button onClick={() => newPage(null)} disabled={pending}>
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
  action,
  count,
  children,
}: {
  title: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  count?: { shown: number; total: number };
  children: React.ReactNode;
}) {
  return (
    <div className="mb-10">
      <div className="mb-4 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {icon}
          <SectionLabel>{title}</SectionLabel>
          {count && count.total > count.shown && (
            <span className="text-xs font-normal tabular-nums text-muted-foreground">
              {count.shown} of {count.total}
            </span>
          )}
        </div>
        {action}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{children}</div>
    </div>
  );
}
