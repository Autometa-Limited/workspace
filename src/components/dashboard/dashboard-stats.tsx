"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Target, CheckSquare, AlertTriangle, Activity, Users } from "lucide-react";
import type { DashboardStats } from "@/lib/actions/dashboard";
import { useOrgConfig } from "@/contexts/org-config-context";

interface DashboardStatsProps {
  stats: DashboardStats;
  standupInfo?: {
    submitted: number;
    total: number;
    avgMood: string;
  };
  variant?: "org" | "team";
}

export function DashboardStatsRow({ stats, standupInfo, variant = "org" }: DashboardStatsProps) {
  const { singular, plural } = useOrgConfig();
  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground">
            {singular("OKRs")} Progress
          </CardTitle>
          <Target className="h-4 w-4 text-muted-foreground" />
        </CardHeader>
        <CardContent>
          <div className="text-3xl font-bold">{stats.okrProgress}%</div>
          <p className="text-xs text-muted-foreground mt-1">
            across {stats.activeOKRs} active{" "}
            {variant === "team" ? "team " : ""}
            {plural("OKRs")}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground">
            Open {plural("Tasks")}
          </CardTitle>
          <CheckSquare className="h-4 w-4 text-muted-foreground" />
        </CardHeader>
        <CardContent>
          <div className="text-3xl font-bold">{stats.openTasks}</div>
          <p className="text-xs text-muted-foreground mt-1">
            todo or in progress
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground">
            Blockers
          </CardTitle>
          <AlertTriangle className="h-4 w-4 text-muted-foreground" />
        </CardHeader>
        <CardContent>
          <div className="text-3xl font-bold">{stats.blockers}</div>
          <p className="text-xs text-muted-foreground mt-1">
            unresolved issues
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground">
            {variant === "team" ? "Team Mood" : "Avg Team Mood"}
          </CardTitle>
          <Activity className="h-4 w-4 text-muted-foreground" />
        </CardHeader>
        <CardContent>
          <div className="text-3xl font-bold">{standupInfo?.avgMood || "-"}</div>
          <p className="text-xs text-muted-foreground mt-1">
            {standupInfo ? `${standupInfo.submitted}/${standupInfo.total} standups today` : "No standup data"}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
