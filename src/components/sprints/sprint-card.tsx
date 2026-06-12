"use client";

import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
  ListTodo,
  Target,
  Play,
  XCircle,
  Pencil,
  Eye,
  Trash2,
} from "lucide-react";

interface SprintCardProps {
  sprint: SprintWithRelations;
  orgSlug: string;
  hasActiveSprintForTeam?: boolean;
  onEdit?: (sprint: SprintWithRelations) => void;
  onStart?: (sprint: SprintWithRelations) => void;
  onComplete?: (sprint: SprintWithRelations) => void;
  onCancel?: (sprint: SprintWithRelations) => void;
  onDelete?: (sprint: SprintWithRelations) => void;
}

export function SprintCard({
  sprint,
  orgSlug,
  hasActiveSprintForTeam = false,
  onEdit,
  onStart,
  onComplete,
  onCancel,
  onDelete,
}: SprintCardProps) {
  const statusConfig = SPRINT_STATUS_CONFIG[sprint.status];
  const taskProgress = getSprintProgress(sprint);
  const timeProgress = getSprintTimeProgress(sprint);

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

  return (
    <Card className="hover:shadow-md transition-shadow">
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              {sprint.number && (
                <span className="text-xs font-medium text-muted-foreground">
                  Sprint {sprint.number}
                </span>
              )}
              <Badge
                variant="secondary"
                className={cn("text-xs", statusConfig.color)}
              >
                {statusConfig.label}
              </Badge>
            </div>
            <CardTitle className="text-lg">
              <Link
                href={`/org/${orgSlug}/sprints/${sprint.id}`}
                className="hover:underline"
              >
                {sprint.name || `Sprint ${sprint.number || ""}`}
              </Link>
            </CardTitle>
          </div>
          <div className="flex items-center gap-1">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon" className="h-7 w-7" asChild>
                  <Link href={`/org/${orgSlug}/sprints/${sprint.id}`}>
                    <Eye className="h-4 w-4 text-muted-foreground" />
                  </Link>
                </Button>
              </TooltipTrigger>
              <TooltipContent>View Details</TooltipContent>
            </Tooltip>
            {/* Edit - only for planning and active sprints */}
            {(sprint.status === "planning" || sprint.status === "active") && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    onClick={() => onEdit?.(sprint)}
                  >
                    <Pencil className="h-4 w-4 text-muted-foreground" />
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
            {sprint.status === "planning" && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    onClick={() => onStart?.(sprint)}
                    disabled={hasActiveSprintForTeam}
                  >
                    <Play
                      className={cn(
                        "h-4 w-4",
                        hasActiveSprintForTeam
                          ? "text-muted-foreground"
                          : "text-success",
                      )}
                    />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>
                  {hasActiveSprintForTeam
                    ? "Complete active sprint first"
                    : "Start Sprint"}
                </TooltipContent>
              </Tooltip>
            )}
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
                    <Trash2 className="h-4 w-4 text-destructive" />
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
                    <CheckCircle2 className="h-4 w-4 text-success" />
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
                    <XCircle className="h-4 w-4 text-destructive" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Cancel Sprint</TooltipContent>
              </Tooltip>
            )}
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Date Range */}
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Calendar className="h-4 w-4" />
          <span>
            {formatDate(sprint.start_date)} - {formatDate(sprint.end_date)}
          </span>
          {sprint.status === "active" && (
            <span
              className={cn(
                "ml-auto text-xs font-medium",
                timeProgress.isOverdue
                  ? "text-destructive"
                  : "text-muted-foreground",
              )}
            >
              {timeProgress.isOverdue
                ? `${Math.abs(timeProgress.daysRemaining)}d overdue`
                : `${timeProgress.daysRemaining}d left`}
            </span>
          )}
        </div>

        {/* Goals */}
        {sprint.goals && (
          <div className="flex items-start gap-2 text-sm">
            <Target className="h-4 w-4 text-muted-foreground mt-0.5" />
            <p className="text-muted-foreground line-clamp-2">{sprint.goals}</p>
          </div>
        )}

        {/* Task Progress */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-sm">
            <div className="flex items-center gap-2 text-muted-foreground">
              <ListTodo className="h-4 w-4" />
              <span>Tasks</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-success" />
              <span className="font-medium">
                {sprint.completed_task_count || 0}/{sprint.task_count || 0}
              </span>
            </div>
          </div>
          <Progress
            value={taskProgress}
            className="h-2"
            indicatorClassName={getProgressColor(taskProgress)}
          />
        </div>

        {/* Time Progress (for active sprints) */}
        {sprint.status === "active" && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Time elapsed</span>
              <span>{timeProgress.percent}%</span>
            </div>
            <Progress
              value={timeProgress.percent}
              className="h-1.5"
              indicatorClassName={
                timeProgress.isOverdue
                  ? "bg-destructive"
                  : timeProgress.percent > taskProgress
                    ? "bg-warning"
                    : "bg-info"
              }
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
