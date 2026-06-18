"use client";

import { useState } from "react";
import { ChevronRight, Hash } from "lucide-react";
import { cn } from "@/lib/utils";
import { TeamspaceSettingsPanel } from "./teamspace-settings-panel";

interface TeamspaceLite {
  id: string;
  name: string;
}

// Settings → Teamspace members: one collapsible row per teamspace. Expanding a
// row reveals the full Notion-style teamspace settings (General / Members /
// Security). The panel mounts (and loads) only when expanded, so opening
// settings doesn't fan out a query per teamspace.
export function SettingsTeamspacesSection({
  teamspaces,
}: {
  teamspaces: TeamspaceLite[];
}) {
  const [openId, setOpenId] = useState<string | null>(null);

  if (teamspaces.length === 0) {
    return (
      <div className="rounded-lg border p-4 text-sm text-muted-foreground">
        No teamspaces yet. Create one from the sidebar to manage it here.
      </div>
    );
  }

  return (
    <div className="divide-y rounded-lg border">
      {teamspaces.map((ts) => {
        const expanded = openId === ts.id;
        return (
          <div key={ts.id}>
            <button
              type="button"
              onClick={() => setOpenId(expanded ? null : ts.id)}
              className="flex w-full items-center gap-2 px-4 py-3 text-left hover:bg-muted/50"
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
            {expanded && (
              <div className="border-t bg-muted/20 px-4 py-3">
                <TeamspaceSettingsPanel
                  teamspaceId={ts.id}
                  teamspaceName={ts.name}
                />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
