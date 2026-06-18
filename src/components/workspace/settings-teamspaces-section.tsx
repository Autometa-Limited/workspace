"use client";

import { useState, useTransition } from "react";
import { ChevronRight, Hash, Globe, Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { updateTeamspace } from "@/lib/actions/workspace";
import { TeamspaceMembersPanel } from "./teamspace-members-panel";

interface TeamspaceLite {
  id: string;
  name: string;
  visibility: string;
}

// Settings → Teamspace members: one collapsible row per teamspace, each with a
// Public / Invite-only visibility toggle. Public = every workspace member sees
// it. Invite-only ("members") = only people explicitly added — expand the row
// to manage exactly who. Lets an owner show different teamspaces to different
// people. The member panel mounts (and loads) only when expanded.
export function SettingsTeamspacesSection({
  teamspaces,
}: {
  teamspaces: TeamspaceLite[];
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [vis, setVis] = useState<Record<string, string>>(() =>
    Object.fromEntries(teamspaces.map((t) => [t.id, t.visibility])),
  );
  const [pending, startTransition] = useTransition();

  const setVisibility = (id: string, next: "public" | "members") => {
    const prev = vis[id];
    if (prev === next) return;
    setVis((v) => ({ ...v, [id]: next })); // optimistic
    startTransition(async () => {
      const ok = await updateTeamspace(id, { visibility: next });
      if (ok) {
        // Auto-open the row when switching to invite-only so the owner can add
        // the people who should see it right away.
        if (next === "members") setOpenId(id);
        toast.success(
          next === "public" ? "Now visible to everyone" : "Now invite-only",
        );
      } else {
        setVis((v) => ({ ...v, [id]: prev }));
        toast.error("Couldn't change visibility.");
      }
    });
  };

  if (teamspaces.length === 0) {
    return (
      <div className="rounded-lg border p-4 text-sm text-muted-foreground">
        No teamspaces yet. Create one from the sidebar to manage who can see it
        here.
      </div>
    );
  }

  return (
    <div className="divide-y rounded-lg border">
      {teamspaces.map((ts) => {
        const expanded = openId === ts.id;
        const v = vis[ts.id] ?? "public";
        const isPublic = v === "public";
        return (
          <div key={ts.id}>
            <div className="flex items-center gap-2 px-3 py-2.5">
              <button
                type="button"
                onClick={() => setOpenId(expanded ? null : ts.id)}
                className="flex min-w-0 flex-1 items-center gap-2 text-left"
              >
                <ChevronRight
                  className={cn(
                    "h-4 w-4 shrink-0 text-muted-foreground transition-transform",
                    expanded && "rotate-90",
                  )}
                />
                <Hash className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate text-sm font-medium">
                  {ts.name}
                </span>
              </button>

              {/* Public / Invite-only segmented toggle */}
              <div className="flex shrink-0 items-center rounded-md border p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setVisibility(ts.id, "public")}
                  disabled={pending}
                  title="Anyone in the workspace can see this teamspace"
                  className={cn(
                    "inline-flex items-center gap-1 rounded px-2 py-1 transition-colors",
                    isPublic
                      ? "bg-muted font-medium text-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Globe className="h-3 w-3" /> Public
                </button>
                <button
                  type="button"
                  onClick={() => setVisibility(ts.id, "members")}
                  disabled={pending}
                  title="Only people you add can see this teamspace"
                  className={cn(
                    "inline-flex items-center gap-1 rounded px-2 py-1 transition-colors",
                    !isPublic
                      ? "bg-muted font-medium text-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Lock className="h-3 w-3" /> Invite-only
                </button>
              </div>
            </div>

            {expanded && (
              <div className="border-t bg-muted/20 px-4 py-3">
                {isPublic ? (
                  <div className="text-xs text-muted-foreground">
                    This teamspace is <strong>public</strong> — every workspace
                    member can see it. Switch to <strong>Invite-only</strong> to
                    choose exactly who sees it.
                  </div>
                ) : (
                  <TeamspaceMembersPanel teamspaceId={ts.id} />
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
