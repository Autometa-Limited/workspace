"use client";

import Link from "next/link";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import {
  SprintWithRelations,
  SPRINT_STATUS_CONFIG,
  getSprintProgress,
  getSprintTimeProgress,
} from "@/lib/types/sprints";
import {
  Calendar,
  CheckCircle2,
  Play,
  XCircle,
  Pencil,
  Trash2,
} from "lucide-react";

interface SprintListViewProps {
  sprints: SprintWithRelations[];
  orgSlug: string;
  teamsWithActiveSprints?: Set<string>;
  onEdit?: (sprint: SprintWithRelations) => void;
  onStart?: (sprint: SprintWithRelations) => void;
  onComplete?: (sprint: SprintWithRelations) => void;
  onCancel?: (sprint: SprintWithRelations) => void;
  onDelete?: (sprint: SprintWithRelations) => void;
}

export function SprintListView({
  sprints,
  orgSlug,
  teamsWithActiveSprints = new Set(),
  onEdit,
  onStart,
  onComplete,
  onCancel,
  onDelete,
}: SprintListViewProps) {
  const formatDate = (date: string) => {
    return new Date(date).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });
  };

  const getProgressColor = (percent: number) => {
    if (percent >= 75) return "bg-success";
    if (percent >= 50) return "bg-info";
    if (percent >= 25) return "bg-warning";
    return "bg-destructive";
  };

  if (sprints.length === 0) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center h-48">
          <p className="text-muted-foreground">No sprints found</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      {/* Mobile: stacked cards */}
      <div className="space-y-2 md:hidden">
        {sprints.map((sprint) => {
          const statusConfig = SPRINT_STATUS_CONFIG[sprint.status];
          const taskProgress = getSprintProgress(sprint);
          const timeProgress = getSprintTimeProgress(sprint);
          const hasActiveSprintForTeam = teamsWithActiveSprints.has(
            sprint.team_id,
          );

          return (
            <Card key={sprint.id} className="p-3">
              <div className="flex items-start justify-between gap-2 mb-2">
                <Link
                  href={`/org/${orgSlug}/sprints/${sprint.id}`}
                  className="flex-1 min-w-0 hover:underline"
                >
                  <div className="font-medium break-words">
                    {sprint.name || `Sprint ${sprint.number || ""}`}
                  </div>
                  {sprint.goals && (
                    <p className="text-xs text-muted-foreground line-clamp-2 mt-0.5">
                      {sprint.goals}
                    </p>
                  )}
                </Link>
                <Badge
                  variant="secondary"
                  className={cn("text-xs flex-shrink-0", statusConfig.color)}
                >
                  {statusConfig.label}
                </Badge>
              </div>

              <div className="flex items-center gap-3 text-xs text-muted-foreground mb-2">
                <div className="flex items-center gap-1">
                  <Calendar className="h-3.5 w-3.5" />
                  {formatDate(sprint.start_date)} —{" "}
                  {formatDate(sprint.end_date)}
                </div>
                <div className="flex items-center gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                  {sprint.completed_task_count || 0}/
                  {sprint.task_count || 0}
                </div>
              </div>

              <div className="flex items-center gap-2 mb-2">
                <Progress
                  value={taskProgress}
                  className="h-2 flex-1"
                  indicatorClassName={getProgressColor(taskProgress)}
                />
                <span className="text-xs text-muted-foreground w-9 text-right">
                  {taskProgress}%
                </span>
              </div>

              {sprint.status === "active" && (
                <p
                  className={cn(
                    "text-xs mb-2",
                    timeProgress.isOverdue
                      ? "text-destructive"
                      : "text-muted-foreground",
                  )}
                >
                  {timeProgress.isOverdue
                    ? `${Math.abs(timeProgress.daysRemaining)}d overdue`
                    : `${timeProgress.daysRemaining}d left`}
                </p>
              )}

              <div className="flex items-center justify-end gap-1 -mr-1.5 -mb-1">
                {(sprint.status === "planning" ||
                  sprint.status === "active") && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => onEdit?.(sprint)}
                  >
                    <Pencil className="h-3.5 w-3.5 text-muted-foreground" />
                  </Button>
                )}
                {sprint.status === "planning" && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => onStart?.(sprint)}
                    disabled={hasActiveSprintForTeam}
                  >
                    <Play
                      className={cn(
                        "h-3.5 w-3.5",
                        hasActiveSprintForTeam
                          ? "text-muted-foreground"
                          : "text-success",
                      )}
                    />
                  </Button>
                )}
                {sprint.status === "planning" && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => onDelete?.(sprint)}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-destructive" />
                  </Button>
                )}
                {sprint.status === "active" && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => onComplete?.(sprint)}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                  </Button>
                )}
                {sprint.status === "active" && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => onCancel?.(sprint)}
                  >
                    <XCircle className="h-3.5 w-3.5 text-destructive" />
                  </Button>
                )}
              </div>
            </Card>
          );
        })}
      </div>

      {/* Desktop: table */}
      <Card className="hidden md:block">
        <CardHeader className="py-3 px-4 border-b">
          <div className="flex items-center gap-4 text-xs font-medium text-muted-foreground uppercase tracking-wide">
            <span className="w-20">Status</span>
            <span className="flex-1 min-w-0">Sprint</span>
            <span className="w-32">Dates</span>
            <span className="w-32">Progress</span>
            <span className="w-20 text-center">Tasks</span>
            <span className="w-24 text-center">Actions</span>
          </div>
        </CardHeader>
        <CardContent className="p-0 divide-y">
          {sprints.map((sprint) => {
            const statusConfig = SPRINT_STATUS_CONFIG[sprint.status];
            const taskProgress = getSprintProgress(sprint);
            const timeProgress = getSprintTimeProgress(sprint);

            return (
              <div
                key={sprint.id}
                className="flex items-center gap-4 px-4 py-3 hover:bg-muted/50 transition-colors"
              >
              {/* Status Badge */}
              <div className="w-20">
                <Badge
                  variant="secondary"
                  className={cn("text-xs", statusConfig.color)}
                >
                  {statusConfig.label}
                </Badge>
              </div>

              {/* Sprint Name */}
              <Link
                href={`/org/${orgSlug}/sprints/${sprint.id}`}
                className="flex-1 min-w-0 hover:underline"
              >
                <div className="font-medium truncate">
                  {sprint.name || `Sprint ${sprint.number || ""}`}
                </div>
                {sprint.goals && (
                  <p className="text-xs text-muted-foreground truncate mt-0.5">
                    {sprint.goals}
                  </p>
                )}
              </Link>

              {/* Date Range */}
              <div className="w-32 flex items-center gap-1.5 text-sm text-muted-foreground">
                <Calendar className="h-3.5 w-3.5 flex-shrink-0" />
                <span className="truncate">
                  {formatDate(sprint.start_date)} -{" "}
                  {formatDate(sprint.end_date)}
                </span>
              </div>

              {/* Progress Bar */}
              <div className="w-32">
                <div className="flex items-center gap-2">
                  <Progress
                    value={taskProgress}
                    className="h-2 flex-1"
                    indicatorClassName={getProgressColor(taskProgress)}
                  />
                  <span className="text-xs text-muted-foreground w-8 text-right">
                    {taskProgress}%
                  </span>
                </div>
                {sprint.status === "active" && (
                  <div className="flex items-center gap-1 mt-1">
                    <span
                      className={cn(
                        "text-xs",
                        timeProgress.isOverdue
                          ? "text-destructive"
                          : "text-muted-foreground",
                      )}
                    >
                      {timeProgress.isOverdue
                        ? `${Math.abs(timeProgress.daysRemaining)}d overdue`
                        : `${timeProgress.daysRemaining}d left`}
                    </span>
                  </div>
                )}
              </div>

              {/* Task Count */}
              <div className="w-20 flex items-center justify-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                <span className="text-sm font-medium">
                  {sprint.completed_task_count || 0}/{sprint.task_count || 0}
                </span>
              </div>

              {/* Actions */}
              <div className="w-24 flex items-center justify-center gap-1">
                {/* Edit - only for planning and active sprints */}
                {(sprint.status === "planning" ||
                  sprint.status === "active") && (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        onClick={() => onEdit?.(sprint)}
                      >
                        <Pencil className="h-3.5 w-3.5 text-muted-foreground" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>
                      {sprint.status === "active"
                        ? "Edit Name & Goals"
                        : "Edit Sprint"}
                    </TooltipContent>
                  </Tooltip>
                )}
                {/* Start - only for planning sprints */}
                {sprint.status === "planning" &&
                  (() => {
                    const hasActiveSprint = teamsWithActiveSprints.has(
                      sprint.team_id,
                    );
                    return (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            onClick={() => onStart?.(sprint)}
                            disabled={hasActiveSprint}
                          >
                            <Play
                              className={cn(
                                "h-3.5 w-3.5",
                                hasActiveSprint
                                  ? "text-muted-foreground"
                                  : "text-success",
                              )}
                            />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>
                          {hasActiveSprint
                            ? "Complete active sprint first"
                            : "Start Sprint"}
                        </TooltipContent>
                      </Tooltip>
                    );
                  })()}
                {/* Delete - only for planning sprints */}
                {sprint.status === "planning" && (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        onClick={() => onDelete?.(sprint)}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-destructive" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>Delete Sprint</TooltipContent>
                  </Tooltip>
                )}
                {/* Complete - only for active sprints */}
                {sprint.status === "active" && (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        onClick={() => onComplete?.(sprint)}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>Complete Sprint</TooltipContent>
                  </Tooltip>
                )}
                {/* Cancel - only for active sprints */}
                {sprint.status === "active" && (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        onClick={() => onCancel?.(sprint)}
                      >
                        <XCircle className="h-3.5 w-3.5 text-destructive" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>Cancel Sprint</TooltipContent>
                  </Tooltip>
                )}
              </div>
            </div>
            );
          })}
        </CardContent>
      </Card>
    </>
  );
}
