"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import type { AnalyticsData } from "@/lib/actions/analytics";
import {
  CheckCircle2,
  AlertTriangle,
  Users,
  Target,
  TrendingUp,
  Calendar,
  BarChart3,
  Activity,
} from "lucide-react";

interface Props {
  data: AnalyticsData;
  embedded?: boolean;
}

const STATUS_COLORS: Record<string, string> = {
  backlog: "bg-slate-400",
  todo: "bg-blue-400",
  in_progress: "bg-yellow-400",
  in_review: "bg-purple-400",
  blocked: "bg-red-400",
  done: "bg-green-400",
  cancelled: "bg-gray-400",
};

const PRIORITY_COLORS: Record<string, string> = {
  critical: "bg-red-500",
  high: "bg-orange-500",
  medium: "bg-yellow-500",
  low: "bg-blue-500",
};

export function AnalyticsPageClient({ data, embedded }: Props) {
  const pathname = usePathname();
  // Extract /org/[orgSlug] prefix from current path
  const orgBase = pathname.replace(/\/(analytics|insights)$/, "");
  const completionRate =
    data.overview.total_tasks > 0
      ? Math.round(
          (data.overview.completed_tasks / data.overview.total_tasks) * 100,
        )
      : 0;

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Analytics</h1>
          <p className="text-muted-foreground">
            Organization performance overview
          </p>
        </div>
      </div>

      {/* Overview Cards */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Tasks</CardTitle>
            <BarChart3 className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {data.overview.total_tasks}
            </div>
            <p className="text-xs text-muted-foreground">
              {data.overview.completed_tasks} completed ({completionRate}%)
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Open Blockers</CardTitle>
            <AlertTriangle className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {data.overview.open_blockers}
            </div>
            <p className="text-xs text-muted-foreground">Requiring attention</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Active Sprints
            </CardTitle>
            <Activity className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {data.overview.active_sprints}
            </div>
            <p className="text-xs text-muted-foreground">Currently running</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Team Members</CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {data.overview.people_count}
            </div>
            <p className="text-xs text-muted-foreground">
              Across {data.overview.team_count} teams
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {/* Task Status Breakdown */}
        <Card>
          <CardHeader>
            <CardTitle>Task Status Distribution</CardTitle>
            <CardDescription>Current status of all tasks</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {data.task_status_breakdown.map((item) => (
              <div key={item.status} className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="capitalize">
                    {item.status.replace("_", " ")}
                  </span>
                  <span className="text-muted-foreground">{item.count}</span>
                </div>
                <div className="h-2 rounded-full bg-muted overflow-hidden">
                  <div
                    className={`h-full ${STATUS_COLORS[item.status] || "bg-gray-400"}`}
                    style={{
                      width: `${data.overview.total_tasks > 0 ? (item.count / data.overview.total_tasks) * 100 : 0}%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Tasks by Priority */}
        <Card>
          <CardHeader>
            <CardTitle>Tasks by Priority</CardTitle>
            <CardDescription>
              Distribution across priority levels
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {data.tasks_by_priority.map((item) => (
              <div key={item.priority} className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="capitalize">{item.priority}</span>
                  <span className="text-muted-foreground">{item.count}</span>
                </div>
                <div className="h-2 rounded-full bg-muted overflow-hidden">
                  <div
                    className={`h-full ${PRIORITY_COLORS[item.priority] || "bg-gray-400"}`}
                    style={{
                      width: `${data.overview.total_tasks > 0 ? (item.count / data.overview.total_tasks) * 100 : 0}%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {/* OKR Progress */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Target className="h-5 w-5" />
              OKR Progress
            </CardTitle>
            <CardDescription>Objectives and key results</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {data.okr_progress.length === 0 ? (
              <p className="text-sm text-muted-foreground">No OKRs defined</p>
            ) : (
              data.okr_progress.slice(0, 6).map((okr, i) => (
                <div key={i} className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Badge
                        variant={
                          okr.type === "company" ? "default" : "secondary"
                        }
                      >
                        {okr.type}
                      </Badge>
                      <span className="text-sm font-medium truncate max-w-[200px]">
                        {okr.objective}
                      </span>
                    </div>
                    <span className="text-sm font-medium">{okr.progress}%</span>
                  </div>
                  <Progress value={okr.progress} className="h-2" />
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* Tasks by Team */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users className="h-5 w-5" />
              Tasks by Team
            </CardTitle>
            <CardDescription>Task distribution across teams</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {data.tasks_by_team.length === 0 ? (
              <p className="text-sm text-muted-foreground">No tasks assigned</p>
            ) : (
              data.tasks_by_team.slice(0, 6).map((team) => (
                <div
                  key={team.team_name}
                  className="flex items-center justify-between"
                >
                  <span className="text-sm">{team.team_name}</span>
                  <div className="flex items-center gap-2">
                    <div className="w-24 h-2 rounded-full bg-muted overflow-hidden">
                      <div
                        className="h-full bg-blue-500"
                        style={{
                          width: `${data.overview.total_tasks > 0 ? (team.count / data.overview.total_tasks) * 100 : 0}%`,
                        }}
                      />
                    </div>
                    <span className="text-sm text-muted-foreground w-8 text-right">
                      {team.count}
                    </span>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {/* Sprint Velocity */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <TrendingUp className="h-5 w-5" />
              Sprint Velocity
            </CardTitle>
            <CardDescription>Completed sprints performance</CardDescription>
          </CardHeader>
          <CardContent>
            {data.sprint_velocity.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No completed sprints
              </p>
            ) : (
              <div className="space-y-4">
                {data.sprint_velocity.map((sprint) => (
                  <div key={sprint.sprint_name} className="space-y-2">
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium">{sprint.sprint_name}</span>
                      <span className="text-muted-foreground">
                        {sprint.completed}/{sprint.planned} (
                        {sprint.completion_rate}%)
                      </span>
                    </div>
                    <Progress value={sprint.completion_rate} className="h-2" />
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Standup Participation */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Calendar className="h-5 w-5" />
              Standup Participation
            </CardTitle>
            <CardDescription>Last 7 days</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex items-end justify-between h-32 gap-1">
              {data.standup_participation.map((day) => {
                const height =
                  day.total_people > 0
                    ? (day.count / day.total_people) * 100
                    : 0;
                const date = new Date(day.date);
                const dayName = date.toLocaleDateString("en-US", {
                  weekday: "short",
                });

                return (
                  <div
                    key={day.date}
                    className="flex-1 flex flex-col items-center gap-1"
                  >
                    <div
                      className="w-full bg-muted rounded-t relative"
                      style={{ height: "100px" }}
                    >
                      <div
                        className="absolute bottom-0 w-full bg-green-500 rounded-t transition-all"
                        style={{ height: `${height}%` }}
                      />
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {dayName}
                    </span>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* KPI Summary */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5" />
            KPI Summary
          </CardTitle>
          <CardDescription>Key performance indicators</CardDescription>
        </CardHeader>
        <CardContent>
          {data.kpi_summary.length === 0 ? (
            <p className="text-sm text-muted-foreground">No KPIs defined</p>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {data.kpi_summary.map((kpi) => (
                <Link
                  key={kpi.name}
                  href={`${orgBase}/kpis`}
                  className="p-4 border rounded-lg space-y-2 hover:bg-muted/50 transition-colors"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-medium">{kpi.name}</span>
                    <Badge
                      variant={
                        kpi.status === "on_track"
                          ? "default"
                          : kpi.status === "at_risk"
                            ? "secondary"
                            : "destructive"
                      }
                    >
                      {kpi.status.replace("_", " ")}
                    </Badge>
                  </div>
                  <div className="text-2xl font-bold">
                    {kpi.current_value.toLocaleString()} /{" "}
                    {kpi.target_value.toLocaleString()}
                  </div>
                  <Progress value={kpi.progress} className="h-2" />
                </Link>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Blocker Trends */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5" />
            Blocker Trends
          </CardTitle>
          <CardDescription>Last 14 days</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-end justify-between h-32 gap-1">
            {data.blocker_trends.map((day) => {
              const maxValue = Math.max(
                ...data.blocker_trends.map((d) =>
                  Math.max(d.opened, d.resolved),
                ),
                1,
              );
              const openedHeight = (day.opened / maxValue) * 100;
              const resolvedHeight = (day.resolved / maxValue) * 100;
              const date = new Date(day.date);
              const dayNum = date.getDate();

              return (
                <div
                  key={day.date}
                  className="flex-1 flex flex-col items-center gap-1"
                >
                  <div
                    className="w-full flex gap-0.5 items-end"
                    style={{ height: "100px" }}
                  >
                    <div
                      className="flex-1 bg-red-400 rounded-t transition-all"
                      style={{ height: `${openedHeight}%` }}
                      title={`Opened: ${day.opened}`}
                    />
                    <div
                      className="flex-1 bg-green-400 rounded-t transition-all"
                      style={{ height: `${resolvedHeight}%` }}
                      title={`Resolved: ${day.resolved}`}
                    />
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {dayNum}
                  </span>
                </div>
              );
            })}
          </div>
          <div className="flex items-center justify-center gap-6 mt-4 text-sm">
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 rounded bg-red-400" />
              <span className="text-muted-foreground">Opened</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 rounded bg-green-400" />
              <span className="text-muted-foreground">Resolved</span>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
