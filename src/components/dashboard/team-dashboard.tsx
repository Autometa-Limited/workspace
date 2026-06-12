"use client";

import { useMemo } from "react";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  ArrowRight,
  Target,
  Calendar,
  CheckCircle2,
  ListTodo,
  Loader2,
  AlertCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { DashboardStatsRow } from "./dashboard-stats";
import type {
  DashboardStats,
  DashboardOKR,
  DashboardBlocker,
  StandupStatus,
  TeamOverview,
} from "@/lib/actions/dashboard";
import { useOrgConfig } from "@/contexts/org-config-context";

interface TeamDashboardProps {
  orgSlug: string;
  team: TeamOverview;
  stats: DashboardStats;
  okrs: DashboardOKR[];
  blockers: DashboardBlocker[];
  standups: StandupStatus[];
  activeSprint?: {
    id: string;
    name: string;
    start_date: string;
    end_date: string;
    progress: number;
    task_counts: { backlog: number; todo: number; in_progress: number; done: number };
  } | null;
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

function formatDate(dateStr: string) {
  return new Date(dateStr).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

export function TeamDashboard({
  orgSlug,
  team,
  stats,
  okrs,
  blockers,
  standups,
  activeSprint,
}: TeamDashboardProps) {
  const { singular, plural } = useOrgConfig();
  const submittedCount = standups.filter((s) => s.submitted).length;
  const avgMood = standups.filter((s) => s.mood !== null).length > 0
    ? (standups.filter((s) => s.mood !== null).reduce((sum, s) => sum + (s.mood || 0), 0) / standups.filter((s) => s.mood !== null).length).toFixed(1)
    : "-";

  const standupInfo = {
    submitted: submittedCount,
    total: standups.length,
    avgMood,
  };

  // Calculate sprint time progress
  const sprintTimeProgress = useMemo(() => {
    if (!activeSprint) return 0;
    const start = new Date(activeSprint.start_date).getTime();
    const end = new Date(activeSprint.end_date).getTime();
    const now = Date.now();
    if (now <= start) return 0;
    if (now >= end) return 100;
    return Math.round(((now - start) / (end - start)) * 100);
  }, [activeSprint]);

  return (
    <div className="space-y-8">
      {/* Team Stats */}
      <DashboardStatsRow stats={stats} standupInfo={standupInfo} variant="team" />

      {/* Active Sprint Section */}
      {activeSprint && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div className="flex items-center gap-2">
              <Calendar className="h-5 w-5 text-muted-foreground" />
              <div>
                <CardTitle className="text-lg">{activeSprint.name}</CardTitle>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {formatDate(activeSprint.start_date)} - {formatDate(activeSprint.end_date)}
                </p>
              </div>
            </div>
            <Link href={`/org/${orgSlug}/team/${team.slug}/sprints`}>
              <Button variant="ghost" size="sm" className="gap-1">
                View Sprint <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Progress Bars */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Task Progress</span>
                  <span className="font-medium">{activeSprint.progress}%</span>
                </div>
                <Progress
                  value={activeSprint.progress}
                  className="h-2"
                  indicatorClassName={getProgressColor(activeSprint.progress)}
                />
              </div>
              <div className="space-y-1.5">
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Time Elapsed</span>
                  <span className="font-medium">{sprintTimeProgress}%</span>
                </div>
                <Progress
                  value={sprintTimeProgress}
                  className="h-2"
                  indicatorClassName="bg-info"
                />
              </div>
            </div>

            {/* Task Status Breakdown */}
            <div className="grid grid-cols-4 gap-3 pt-2">
              <div className="text-center p-3 rounded-lg bg-muted/50">
                <div className="flex items-center justify-center gap-1 text-xs text-muted-foreground mb-1">
                  <ListTodo className="h-3 w-3" />
                  Backlog
                </div>
                <div className="text-xl font-bold">{activeSprint.task_counts.backlog}</div>
              </div>
              <div className="text-center p-3 rounded-lg bg-info/10">
                <div className="flex items-center justify-center gap-1 text-xs text-info mb-1">
                  <AlertCircle className="h-3 w-3" />
                  To Do
                </div>
                <div className="text-xl font-bold text-info">{activeSprint.task_counts.todo}</div>
              </div>
              <div className="text-center p-3 rounded-lg bg-warning/10">
                <div className="flex items-center justify-center gap-1 text-xs text-warning mb-1">
                  <Loader2 className="h-3 w-3" />
                  In Progress
                </div>
                <div className="text-xl font-bold text-warning">{activeSprint.task_counts.in_progress}</div>
              </div>
              <div className="text-center p-3 rounded-lg bg-success/10">
                <div className="flex items-center justify-center gap-1 text-xs text-success mb-1">
                  <CheckCircle2 className="h-3 w-3" />
                  Done
                </div>
                <div className="text-xl font-bold text-success">{activeSprint.task_counts.done}</div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {!activeSprint && (
        <Card>
          <CardContent className="py-8 text-center">
            <Calendar className="h-8 w-8 mx-auto text-muted-foreground mb-2" />
            <p className="text-muted-foreground">No active sprint</p>
            <Link href={`/org/${orgSlug}/team/${team.slug}/sprints`}>
              <Button variant="link" size="sm" className="mt-2">
                View Sprints
              </Button>
            </Link>
          </CardContent>
        </Card>
      )}

      {/* Team OKRs Section */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div className="flex items-center gap-2">
            <Target className="h-5 w-5 text-info" />
            <CardTitle>Team {plural("OKRs")}</CardTitle>
          </div>
          <Link href={`/org/${orgSlug}/okrs`}>
            <Button variant="ghost" size="sm" className="gap-1">
              View All <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
        </CardHeader>
        <CardContent className="space-y-6">
          {okrs.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-4">
              No active OKRs for this team
            </p>
          ) : (
            okrs.map((okr) => (
              <div key={okr.id} className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-info">&#9678;</span>
                    <span className="font-medium">{okr.objective}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm text-muted-foreground">
                      {okr.progress_percent}%
                    </span>
                    <Progress
                      value={okr.progress_percent}
                      className="w-32"
                      indicatorClassName={getProgressColor(okr.progress_percent)}
                    />
                  </div>
                </div>
                <div className="ml-6 space-y-2">
                  {okr.key_results.map((kr) => (
                    <div
                      key={kr.id}
                      className="flex items-center justify-between text-sm text-muted-foreground"
                    >
                      <span>
                        &#9492;&#9472; {kr.title}
                        {kr.owner_name && (
                          <span className="text-foreground/60"> ({kr.owner_name})</span>
                        )}
                        {kr.task_count > 0 && (
                          <span className="text-xs ml-2">
                            [{kr.done_count}/{kr.task_count} tasks]
                          </span>
                        )}
                      </span>
                      <div className="flex items-center gap-3">
                        <span>{kr.progress}%</span>
                        <Progress
                          value={kr.progress}
                          className="w-24 h-1.5"
                          indicatorClassName={getProgressColor(kr.progress)}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Team Blockers Section */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Team Blockers</CardTitle>
            <Link href={`/org/${orgSlug}/blockers`}>
              <Button variant="ghost" size="sm" className="gap-1">
                View All <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </CardHeader>
          <CardContent className="space-y-3">
            {blockers.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-4">
                No open blockers for this team
              </p>
            ) : (
              blockers.map((blocker) => (
                <Link
                  key={blocker.id}
                  href={`/org/${orgSlug}/blockers/${blocker.id}`}
                  className="flex items-center justify-between rounded-lg border p-3 hover:bg-muted/50 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={cn(
                        "h-2 w-2 rounded-full",
                        getPriorityColor(blocker.priority)
                      )}
                    />
                    <div>
                      <p className="text-sm font-medium">{blocker.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {blocker.days_open}d &#8594; {blocker.owner_name || "Unassigned"}
                      </p>
                    </div>
                  </div>
                  <Badge
                    variant={blocker.priority === "critical" ? "danger" : "warning"}
                    className="uppercase text-[10px]"
                  >
                    {blocker.priority}
                  </Badge>
                </Link>
              ))
            )}
          </CardContent>
        </Card>

        {/* Team Standups */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Team Standups</CardTitle>
            <Link href={`/org/${orgSlug}/standups`}>
              <Button variant="ghost" size="sm" className="gap-1">
                View All <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </CardHeader>
          <CardContent>
            {standups.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-4">
                No team members
              </p>
            ) : (
              <div className="flex gap-4 overflow-x-auto pb-2">
                {standups.map((person) => (
                  <div
                    key={person.person_id}
                    className="flex flex-col items-center gap-2 min-w-[80px]"
                  >
                    <div className="relative">
                      <Avatar
                        className={cn(
                          "h-12 w-12 border-2",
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
                    <span className="text-xs font-medium truncate max-w-[80px]">{person.name}</span>
                    <span className="text-lg">
                      {person.mood === null ? "-" : ["", "😫", "😕", "😐", "🙂", "😊"][person.mood]}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
