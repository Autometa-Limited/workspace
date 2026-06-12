"use client";

import { useState, useMemo } from "react";
import { TeamSelector } from "@/components/layout/team-selector";
import { AllTeamsDashboard } from "./all-teams-dashboard";
import { TeamDashboard } from "./team-dashboard";
import type {
  DashboardStats,
  DashboardOKR,
  DashboardBlocker,
  StandupStatus,
  TeamOverview,
} from "@/lib/actions/dashboard";

interface DashboardPageClientProps {
  orgSlug: string;
  stats: DashboardStats;
  teamsOverview: TeamOverview[];
  companyOKRs: DashboardOKR[];
  allOKRs: DashboardOKR[];
  blockers: DashboardBlocker[];
  standups: StandupStatus[];
  teamSprintData: Record<
    string,
    {
      id: string;
      name: string;
      start_date: string;
      end_date: string;
      progress: number;
      task_counts: {
        backlog: number;
        todo: number;
        in_progress: number;
        done: number;
      };
    } | null
  >;
}

export function DashboardPageClient({
  orgSlug,
  stats,
  teamsOverview,
  companyOKRs,
  allOKRs,
  blockers,
  standups,
  teamSprintData,
}: DashboardPageClientProps) {
  const [selectedTeam, setSelectedTeam] = useState<string | null>(null);

  // Convert teamsOverview to format expected by TeamSelector
  const teams = useMemo(() => {
    return teamsOverview.map((t) => ({
      id: t.id,
      name: t.name,
      slug: t.slug,
    }));
  }, [teamsOverview]);

  // Get the selected team's data
  const selectedTeamData = useMemo(() => {
    if (!selectedTeam) return null;
    return teamsOverview.find((t) => t.id === selectedTeam) || null;
  }, [selectedTeam, teamsOverview]);

  // Filter OKRs for the selected team
  const teamOKRs = useMemo(() => {
    if (!selectedTeam) return [];
    return allOKRs.filter((okr) => okr.team_id === selectedTeam);
  }, [selectedTeam, allOKRs]);

  // Filter blockers for the selected team (we don't have team_id on blockers, so show all for now)
  // In a real implementation, you'd filter by blocked_team_id or blocking_team_id
  const teamBlockers = useMemo(() => {
    // For now, return the same blockers (the server already filters by team if needed)
    return blockers;
  }, [blockers]);

  // Filter standups for the selected team
  const teamStandups = useMemo(() => {
    if (!selectedTeam) return standups;
    return standups.filter((s) => s.team_ids.includes(selectedTeam));
  }, [standups, selectedTeam]);

  // Get team-specific stats
  const teamStats = useMemo((): DashboardStats => {
    if (!selectedTeamData) return stats;
    return {
      okrProgress: selectedTeamData.okr_progress,
      openTasks: selectedTeamData.open_tasks,
      blockers: selectedTeamData.blocker_count,
      activeOKRs: selectedTeamData.okr_count,
    };
  }, [selectedTeamData, stats]);

  const handleSelectTeam = (teamId: string) => {
    setSelectedTeam(teamId);
  };

  return (
    <div className="space-y-6">
      {/* Team Selector */}
      <div className="flex items-center gap-4">
        <TeamSelector
          teams={teams}
          currentTeamId={selectedTeam}
          orgSlug={orgSlug}
          showAllOption={true}
          onTeamChange={setSelectedTeam}
          storageKey="dashboard_team_filter"
        />
        {selectedTeam && (
          <span className="text-sm text-muted-foreground">
            Viewing team-specific data
          </span>
        )}
      </div>

      {/* Content */}
      {selectedTeam === null ? (
        <AllTeamsDashboard
          orgSlug={orgSlug}
          stats={stats}
          teamsOverview={teamsOverview}
          companyOKRs={companyOKRs}
          blockers={blockers}
          standups={standups}
          onSelectTeam={handleSelectTeam}
        />
      ) : selectedTeamData ? (
        <TeamDashboard
          orgSlug={orgSlug}
          team={selectedTeamData}
          stats={teamStats}
          okrs={teamOKRs}
          blockers={teamBlockers}
          standups={teamStandups}
          activeSprint={teamSprintData[selectedTeam] || null}
        />
      ) : (
        <div className="text-center py-8 text-muted-foreground">
          Team not found
        </div>
      )}
    </div>
  );
}
