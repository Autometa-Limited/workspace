import Link from "next/link";
import { FolderOpen } from "lucide-react";
import { getTeamspaces } from "@/lib/data/workspace";
import { resolveWorkspaceOrg } from "@/lib/workspace/active-org";
import { RenderStoredIcon } from "@/components/workspace/render-stored-icon";

// Index of every teamspace in the workspace — reachable from the sidebar
// "Teamspaces" header. Each card opens that teamspace's home.
export default async function TeamspacesIndexPage() {
  const { id: orgId } = await resolveWorkspaceOrg();
  const teamspaces = await getTeamspaces(orgId);

  return (
    <div className="mx-auto max-w-5xl px-6 py-10 sm:px-10">
      <p className="text-xs font-bold uppercase tracking-[0.2em] text-muted-foreground">
        Workspace
      </p>
      <h1 className="mt-3 text-4xl font-bold tracking-tight sm:text-5xl">
        Teamspaces
      </h1>
      <p
        className="mt-3 text-lg text-muted-foreground"
        style={{ fontFamily: "var(--font-body)" }}
      >
        Every teamspace in your workspace — open one to see its pages and
        databases.
      </p>

      <hr className="my-10 border-border" />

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
