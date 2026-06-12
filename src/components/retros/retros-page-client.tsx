"use client";

import { useState } from "react";
import { RetroCard } from "./retro-card";
import { CreateRetroDialog } from "./create-retro-dialog";
import { Header } from "@/components/layout/header";
import { TeamSelector } from "@/components/layout/team-selector";
import { ClipboardList } from "lucide-react";
import type { Retro } from "@/lib/types/retros";
import { useOrgConfig } from "@/contexts/org-config-context";

interface Team {
  id: string;
  name: string;
  slug: string;
}

interface Sprint {
  id: string;
  name: string;
  number: number;
}

interface RetrosPageClientProps {
  retros: Retro[];
  teams: Team[];
  sprints: Sprint[];
  orgSlug: string;
}

export function RetrosPageClient({ retros, teams, sprints, orgSlug }: RetrosPageClientProps) {
  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(null);

  const filteredRetros = selectedTeamId
    ? retros.filter((retro) => retro.team_id === selectedTeamId)
    : retros;

  return (
    <>
      <Header
        title="Retros"
        actions={
          <div className="flex items-center gap-2">
            {/* Team filter - desktop only */}
            {teams.length > 1 && (
              <div className="hidden sm:block">
                <TeamSelector
                  teams={teams}
                  currentTeamId={selectedTeamId}
                  orgSlug={orgSlug}
                  showAllOption={true}
                  onTeamChange={setSelectedTeamId}
                  storageKey="retros_team_filter"
                />
              </div>
            )}
            <CreateRetroDialog sprints={sprints} teams={teams} orgSlug={orgSlug} />
          </div>
        }
      />

      {/* Content */}
      <div className="p-4 md:p-8 space-y-4">
        {/* Team filter - mobile only */}
        {teams.length > 1 && (
          <div className="sm:hidden">
            <TeamSelector
              teams={teams}
              currentTeamId={selectedTeamId}
              orgSlug={orgSlug}
              showAllOption={true}
              onTeamChange={setSelectedTeamId}
              storageKey="retros_team_filter"
            />
          </div>
        )}
        {filteredRetros.length === 0 ? (
          <EmptyState hasFilter={selectedTeamId !== null} />
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filteredRetros.map((retro) => (
              <RetroCard key={retro.id} retro={retro} orgSlug={orgSlug} />
            ))}
          </div>
        )}
      </div>
    </>
  );
}

function EmptyState({ hasFilter }: { hasFilter: boolean }) {
  const { singular } = useOrgConfig();
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed p-12 text-center">
      <div className="rounded-full bg-muted p-4 mb-4">
        <ClipboardList className="h-8 w-8 text-muted-foreground" />
      </div>
      <h3 className="text-lg font-semibold mb-1">
        {hasFilter ? "No retrospectives for this team" : "No retrospectives yet"}
      </h3>
      <p className="text-sm text-muted-foreground mb-4">
        {hasFilter
          ? "Try selecting a different team or create a new retrospective."
          : `Start a retrospective to reflect on what went well, what didn't, and what actions to take for the next ${singular("Sprints").toLowerCase()}.`}
      </p>
    </div>
  );
}
