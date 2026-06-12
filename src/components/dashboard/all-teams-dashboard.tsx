"use client";

import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { ArrowRight, Target, Building2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { DashboardStatsRow } from "./dashboard-stats";
import { TeamOverviewCard } from "./team-overview-card";
import type {
  DashboardStats,
  DashboardOKR,
  DashboardBlocker,
  StandupStatus,
  TeamOverview,
} from "@/lib/actions/dashboard";
import { useOrgConfig } from "@/contexts/org-config-context";

interface AllTeamsDashboardProps {
  orgSlug: string;
  stats: DashboardStats;
  teamsOverview: TeamOverview[];
  companyOKRs: DashboardOKR[];
  blockers: DashboardBlocker[];
  standups: StandupStatus[];
  onSelectTeam: (teamId: string) => void;
}

function getProgressColor(progress: number) {
  if (progress >= 70) return "bg-success";
  if (progress >= 40) return "bg-warning";
  return "bg-destructive";
}

function getPriorityColor(priority: string) {
  switch (priority) {
    case "critical":
      return "bg-destructive";
    case "high":
      return "bg-brand";
    case "medium":
      return "bg-warning";
    default:
      return "bg-gray-500";
  }
}

function getMoodEmoji(mood: number | null) {
  if (mood === null) return "-";
  const emojis = ["", "&#128555;", "&#128533;", "&#128528;", "&#128578;", "&#128522;"];
  return emojis[mood] || "-";
}

export function AllTeamsDashboard({
  orgSlug,
  stats,
  teamsOverview,
  companyOKRs,
  blockers,
  standups,
  onSelectTeam,
}: AllTeamsDashboardProps) {
  const { plural } = useOrgConfig();
  const submittedCount = standups.filter((s) => s.submitted).length;
  const avgMood = standups.filter((s) => s.mood !== null).length > 0
    ? (standups.filter((s) => s.mood !== null).reduce((sum, s) => sum + (s.mood || 0), 0) / standups.filter((s) => s.mood !== null).length).toFixed(1)
    : "-";

  const standupInfo = {
    submitted: submittedCount,
    total: standups.length,
    avgMood,
  };

  // Filter for critical/high priority blockers
  const criticalBlockers = blockers.filter(
    (b) => b.priority === "critical" || b.priority === "high"
  );

  return (
    <div className="space-y-8">
      {/* Org Stats */}
      <DashboardStatsRow stats={stats} standupInfo={standupInfo} variant="org" />

      {/* Teams Overview Grid */}
      <Card className="overflow-hidden">
        <CardHeader className="flex flex-row items-center justify-between">
          <div className="flex items-center gap-2 min-w-0">
            <Building2 className="h-5 w-5 text-muted-foreground shrink-0" />
            <CardTitle className="truncate">Teams Overview</CardTitle>
          </div>
          <Link href={`/org/${orgSlug}/settings/teams`}>
            <Button variant="ghost" size="sm" className="gap-1 shrink-0">
              <span className="hidden sm:inline">Manage Teams</span>
              <span className="sm:hidden">Manage</span>
              <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
        </CardHeader>
        <CardContent>
          {teamsOverview.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8">
              No teams configured yet
            </p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {teamsOverview.map((team) => (
                <TeamOverviewCard
                  key={team.id}
                  team={team}
                  onClick={() => onSelectTeam(team.id)}
                />
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Company OKRs Section */}
      {companyOKRs.length > 0 && (
        <Card className="overflow-hidden">
          <CardHeader className="flex flex-row items-center justify-between">
            <div className="flex items-center gap-2">
              <Target className="h-5 w-5 text-primary shrink-0" />
              <CardTitle>Company {plural("OKRs")}</CardTitle>
            </div>
            <Link href={`/org/${orgSlug}/okrs`}>
              <Button variant="ghost" size="sm" className="gap-1 shrink-0">
                View All <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </CardHeader>
          <CardContent className="space-y-6">
            {companyOKRs.map((okr) => (
              <div key={okr.id} className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-primary shrink-0">&#9678;</span>
                    <span className="font-medium truncate">{okr.objective}</span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 ml-5 sm:ml-0">
                    <span className="text-sm text-muted-foreground">
                      {okr.progress_percent}%
                    </span>
                    <Progress
                      value={okr.progress_percent}
                      className="w-24 sm:w-32"
                      indicatorClassName={getProgressColor(okr.progress_percent)}
                    />
                  </div>
                </div>
                <div className="ml-5 sm:ml-6 space-y-2">
                  {okr.key_results.slice(0, 3).map((kr) => (
                    <div
                      key={kr.id}
                      className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-2 text-sm text-muted-foreground"
                    >
                      <span className="truncate">
                        &#9492;&#9472; {kr.title}{" "}
                        {kr.owner_name && (
                          <span className="text-foreground/60">({kr.owner_name})</span>
                        )}
                      </span>
                      <div className="flex items-center gap-3 shrink-0 ml-4 sm:ml-0">
                        <span>{kr.progress}%</span>
                        <Progress
                          value={kr.progress}
                          className="w-20 sm:w-24 h-1.5"
                          indicatorClassName={getProgressColor(kr.progress)}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Critical Blockers Section */}
        <Card className="overflow-hidden">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Critical Blockers</CardTitle>
            <Link href={`/org/${orgSlug}/blockers`}>
              <Button variant="ghost" size="sm" className="gap-1">
                View All <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </CardHeader>
          <CardContent className="space-y-3">
            {criticalBlockers.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-4">
                No critical blockers
              </p>
            ) : (
              criticalBlockers.slice(0, 5).map((blocker) => (
                <Link
                  key={blocker.id}
                  href={`/org/${orgSlug}/blockers/${blocker.id}`}
                  className="flex items-center justify-between gap-2 rounded-lg border p-3 hover:bg-muted/50 transition-colors"
                >
                  <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
                    <span
                      className={cn(
                        "h-2 w-2 rounded-full shrink-0",
                        getPriorityColor(blocker.priority)
                      )}
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{blocker.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {blocker.days_open}d &#8594; {blocker.owner_name || "Unassigned"}
                      </p>
                    </div>
                  </div>
                  <Badge
                    variant={blocker.priority === "critical" ? "danger" : "warning"}
                    className="uppercase text-[10px] shrink-0"
                  >
                    {blocker.priority}
                  </Badge>
                </Link>
              ))
            )}
          </CardContent>
        </Card>

        {/* Today's Standups */}
        <Card className="overflow-hidden">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Today&apos;s Standups</CardTitle>
            <Link href={`/org/${orgSlug}/standups`}>
              <Button variant="ghost" size="sm" className="gap-1">
                View All <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </CardHeader>
          <CardContent className="px-0">
            {standups.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-4 px-6">
                No team members yet
              </p>
            ) : (
              <div className="flex gap-3 sm:gap-4 overflow-x-auto pb-2 px-6 scrollbar-thin">
                {standups.slice(0, 10).map((person) => (
                  <div
                    key={person.person_id}
                    className="flex flex-col items-center gap-1.5 sm:gap-2 min-w-[70px] sm:min-w-[80px] shrink-0"
                  >
                    <div className="relative">
                      <Avatar
                        className={cn(
                          "h-10 w-10 sm:h-12 sm:w-12 border-2",
                          person.submitted
                            ? "border-success"
                            : "border-muted"
                        )}
                      >
                        <AvatarFallback
                          className={cn(
                            "text-sm",
                            person.submitted
                              ? "bg-success/10"
                              : "bg-muted"
                          )}
                        >
                          {person.name.slice(0, 2).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      {person.submitted && (
                        <span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-background text-xs">
                          &#10003;
                        </span>
                      )}
                    </div>
                    <span className="text-xs font-medium truncate max-w-[70px] sm:max-w-[80px]">{person.name}</span>
                    <span className="text-lg">
                      {person.mood === null ? "-" : ["", "😫", "😕", "😐", "🙂", "😊"][person.mood]}
                    </span>
                  </div>
                ))}
                {standups.length > 10 && (
                  <div className="flex items-center justify-center min-w-[60px] text-sm text-muted-foreground pr-6">
                    +{standups.length - 10} more
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
