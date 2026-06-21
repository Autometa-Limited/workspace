import Link from "next/link";
import { FolderOpen } from "lucide-react";
import { getTeamspaces } from "@/lib/data/workspace";
import { resolveWorkspaceOrg } from "@/lib/workspace/active-org";
import { RenderStoredIcon } from "@/components/workspace/render-stored-icon";
import { cn } from "@/lib/utils";
import { Frame, BrushDefs, FIGURE_BOX } from "@/components/workspace/workspace-illustration";
import {
  HeroDoodle,
  NamePlane,
  HangingPicturesIllustration,
} from "@/components/workspace/teamspace-home";

// Index of every teamspace — reachable from the sidebar "Teamspaces" header.
// Decorated like the workspace/teamspace home (hero + framed illustration +
// paper-plane + "+" doodle); each card opens that teamspace's home.
export default async function TeamspacesIndexPage() {
  const { id: orgId } = await resolveWorkspaceOrg();
  const teamspaces = await getTeamspaces(orgId);

  return (
    <div className="mx-auto max-w-5xl px-6 py-10 sm:px-10">
      {/* Hero — same shape as the workspace/teamspace home */}
      <section className="relative flex flex-col items-start justify-between gap-8 overflow-hidden md:flex-row md:items-center">
        <HeroDoodle />
        <div className="relative z-10 max-w-xl">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-muted-foreground">
            Workspace
          </p>
          <h1 className="mt-4 flex items-center text-4xl font-bold tracking-tight sm:text-5xl">
            Teamspaces
            <NamePlane />
          </h1>
          <p
            className="mt-4 text-lg text-muted-foreground"
            style={{ fontFamily: "var(--font-body)" }}
          >
            Every teamspace in your workspace — open one to see its pages and
            databases.
          </p>
        </div>
        <div className={cn("relative z-10", FIGURE_BOX)}>
          <BrushDefs />
          <Frame>
            <HangingPicturesIllustration />
          </Frame>
        </div>
      </section>

      <hr className="my-12 border-border" />

      {teamspaces.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-border/70 p-10 text-center text-muted-foreground">
          <FolderOpen className="mx-auto mb-3 h-8 w-8 opacity-50" />
          <p className="font-medium">No teamspaces yet.</p>
          <p className="mt-1 text-sm">
            Create one from the sidebar to organise pages by team.
          </p>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {teamspaces.map((ts) => (
            <Link
              key={ts.id as string}
              href={`/workspace/teamspace/${ts.id}`}
              className="group flex items-center gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-foreground/30"
            >
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                {ts.icon ? (
                  <RenderStoredIcon value={ts.icon} size={18} />
                ) : (
                  <FolderOpen className="h-4 w-4" />
                )}
              </div>
              <span className="min-w-0 flex-1 truncate font-medium">
                {ts.name}
              </span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
