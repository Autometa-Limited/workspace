"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Users, CheckSquare, AlertTriangle, Target } from "lucide-react";
import { cn } from "@/lib/utils";
import type { TeamOverview } from "@/lib/actions/dashboard";
import { useOrgConfig } from "@/contexts/org-config-context";

interface TeamOverviewCardProps {
  team: TeamOverview;
  onClick?: () => void;
}

function getProgressColor(progress: number) {
  if (progress >= 70) return "bg-success";
  if (progress >= 40) return "bg-warning";
  return "bg-destructive";
}

function getTeamTypeLabel(type: string) {
  switch (type) {
    case "revenue_center":
      return "Revenue";
    case "shared_service":
      return "Shared";
    case "experiment":
      return "Experiment";
    default:
      return type;
  }
}

export function TeamOverviewCard({ team, onClick }: TeamOverviewCardProps) {
  const { singular, plural } = useOrgConfig();
  return (
    <Card
      className={cn(
        "transition-all duration-200",
        onClick && "cursor-pointer hover:border-primary hover:shadow-md"
      )}
      onClick={onClick}
    >
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base font-semibold">{team.name}</CardTitle>
          <Badge variant="outline" className="text-xs">
            {getTeamTypeLabel(team.type)}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* OKR Progress */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-sm">
            <div className="flex items-center gap-1.5 text-muted-foreground">
              <Target className="h-3.5 w-3.5" />
              <span>{singular("OKRs")} Progress</span>
            </div>
            <span className="font-medium">{team.okr_progress}%</span>
          </div>
          <Progress
            value={team.okr_progress}
            className="h-1.5"
            indicatorClassName={getProgressColor(team.okr_progress)}
          />
        </div>

        {/* Stats Row */}
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="space-y-0.5">
            <div className="flex items-center justify-center gap-1 text-xs text-muted-foreground">
              <CheckSquare className="h-3 w-3" />
              {plural("Tasks")}
            </div>
            <div className="text-sm font-medium">{team.open_tasks}</div>
          </div>
          <div className="space-y-0.5">
            <div className="flex items-center justify-center gap-1 text-xs text-muted-foreground">
              <AlertTriangle className="h-3 w-3" />
              {plural("Blockers")}
            </div>
            <div className={cn(
              "text-sm font-medium",
              team.blocker_count > 0 && "text-warning"
            )}>
              {team.blocker_count}
            </div>
          </div>
          <div className="space-y-0.5">
            <div className="flex items-center justify-center gap-1 text-xs text-muted-foreground">
              <Users className="h-3 w-3" />
              Members
            </div>
            <div className="text-sm font-medium">{team.member_count}</div>
          </div>
        </div>

        {/* Sprint Info */}
        {team.active_sprint ? (
          <div className="pt-2 border-t">
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">{singular("Sprints")}: {team.active_sprint.name}</span>
              <span className="font-medium">{team.active_sprint.progress}%</span>
            </div>
          </div>
        ) : (
          <div className="pt-2 border-t">
            <span className="text-xs text-muted-foreground">No active {singular("Sprints").toLowerCase()}</span>
          </div>
        )}

        {/* Standup Status */}
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>{plural("Standups")} today</span>
          <span>{team.standups_today}/{team.member_count}</span>
        </div>
      </CardContent>
    </Card>
  );
}
