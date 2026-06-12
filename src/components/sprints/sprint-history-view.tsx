"use client";

import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  CheckCircle2,
  ArrowRight,
  XCircle,
  MinusCircle,
  Clock,
} from "lucide-react";
import {
  HistoricalSprintTask,
  formatLeaveReason,
} from "@/lib/types/sprint-history";
import { TASK_STATUS_CONFIG, TASK_PRIORITY_CONFIG } from "@/lib/types/tasks";
import { cn } from "@/lib/utils";

interface SprintHistoryViewProps {
  historicalTasks: HistoricalSprintTask[];
  orgSlug: string;
}

export function SprintHistoryView({
  historicalTasks,
  orgSlug,
}: SprintHistoryViewProps) {
  const getInitials = (name: string) => {
    return name
      .split(" ")
      .map((n) => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2);
  };

  // Helper to check if task was completed in this sprint
  const wasCompletedInSprint = (task: HistoricalSprintTask) => {
    return (
      task.leave_reason === "completed" ||
      task.status_on_leave === "done" ||
      (task.current_status === "done" && !task.leave_reason)
    );
  };

  const getOutcomeIcon = (task: HistoricalSprintTask) => {
    if (wasCompletedInSprint(task)) {
      return <CheckCircle2 className="h-4 w-4 text-green-500" />;
    }
    if (task.leave_reason === "moved") {
      return <ArrowRight className="h-4 w-4 text-blue-500" />;
    }
    if (task.leave_reason === "removed") {
      return <XCircle className="h-4 w-4 text-red-500" />;
    }
    if (task.leave_reason === "sprint_closed") {
      return <MinusCircle className="h-4 w-4 text-orange-500" />;
    }
    // Still in sprint (no left_at)
    return <Clock className="h-4 w-4 text-muted-foreground" />;
  };

  const getOutcomeBadge = (task: HistoricalSprintTask) => {
    if (wasCompletedInSprint(task)) {
      return (
        <Badge variant="outline" className="border-green-600 text-foreground">
          Completed
        </Badge>
      );
    }
    if (task.leave_reason === "moved" && task.moved_to_sprint) {
      return (
        <Badge variant="outline" className="border-blue-600 text-foreground">
          Moved to {task.moved_to_sprint.name || `Sprint ${task.moved_to_sprint.number}`}
        </Badge>
      );
    }
    if (task.leave_reason === "removed") {
      return (
        <Badge variant="outline" className="border-red-600 text-foreground">
          Removed
        </Badge>
      );
    }
    if (task.leave_reason === "sprint_closed") {
      return (
        <Badge variant="outline" className="border-orange-600 text-foreground">
          Sprint Closed
        </Badge>
      );
    }
    return (
      <Badge variant="outline" className="text-muted-foreground">
        Current: {TASK_STATUS_CONFIG[task.current_status]?.label || task.current_status}
      </Badge>
    );
  };

  // Group tasks by outcome
  const completedTasks = historicalTasks.filter((t) => wasCompletedInSprint(t));
  const movedTasks = historicalTasks.filter((t) => t.leave_reason === "moved" && !wasCompletedInSprint(t));
  const otherTasks = historicalTasks.filter(
    (t) => !wasCompletedInSprint(t) && t.leave_reason !== "moved"
  );

  const renderTaskRow = (task: HistoricalSprintTask) => {
    const priorityConfig = TASK_PRIORITY_CONFIG[task.priority as keyof typeof TASK_PRIORITY_CONFIG];

    return (
      <Link
        key={task.id}
        href={`/org/${orgSlug}/tasks/${task.id}`}
        className="flex items-center gap-3 p-3 rounded-lg hover:bg-muted/50 transition-colors border"
      >
        {/* Outcome Icon */}
        <div className="flex-shrink-0">
          {getOutcomeIcon(task)}
        </div>

        {/* Task Info */}
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium truncate">{task.title}</p>
          <div className="flex items-center gap-2 mt-1">
            {task.priority !== "p2" && priorityConfig && (
              <Badge
                variant="outline"
                className={cn("text-[10px] px-1 py-0", priorityConfig.color)}
              >
                {priorityConfig.label}
              </Badge>
            )}
            <span className="text-xs text-muted-foreground">
              Entered: {new Date(task.entered_at).toLocaleDateString()}
            </span>
            {task.left_at && (
              <span className="text-xs text-muted-foreground">
                Left: {new Date(task.left_at).toLocaleDateString()}
              </span>
            )}
          </div>
        </div>

        {/* Outcome Badge */}
        <div className="flex-shrink-0">
          {getOutcomeBadge(task)}
        </div>

        {/* Assignee */}
        {task.assignee && (
          <Avatar className="h-6 w-6 flex-shrink-0">
            <AvatarFallback className="text-[10px]">
              {getInitials(task.assignee.name)}
            </AvatarFallback>
          </Avatar>
        )}
      </Link>
    );
  };

  if (historicalTasks.length === 0) {
    return (
      <p className="text-sm text-muted-foreground text-center py-8">
        No historical tasks found
      </p>
    );
  }

  return (
    <div className="space-y-6">
      {/* Summary Stats */}
      <div className="flex gap-4 text-sm">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-green-500" />
          <span>{completedTasks.length} completed</span>
        </div>
        <div className="flex items-center gap-2">
          <ArrowRight className="h-4 w-4 text-blue-500" />
          <span>{movedTasks.length} moved</span>
        </div>
        {otherTasks.length > 0 && (
          <div className="flex items-center gap-2">
            <MinusCircle className="h-4 w-4 text-muted-foreground" />
            <span>{otherTasks.length} other</span>
          </div>
        )}
      </div>

      {/* Completed Tasks */}
      {completedTasks.length > 0 && (
        <div>
          <h4 className="text-sm font-medium text-green-600 dark:text-green-400 mb-2 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4" />
            Completed in this Sprint
          </h4>
          <div className="space-y-2">
            {completedTasks.map(renderTaskRow)}
          </div>
        </div>
      )}

      {/* Moved Tasks */}
      {movedTasks.length > 0 && (
        <div>
          <h4 className="text-sm font-medium text-blue-600 dark:text-blue-400 mb-2 flex items-center gap-2">
            <ArrowRight className="h-4 w-4" />
            Moved to Next Sprint
          </h4>
          <div className="space-y-2">
            {movedTasks.map(renderTaskRow)}
          </div>
        </div>
      )}

      {/* Other Tasks */}
      {otherTasks.length > 0 && (
        <div>
          <h4 className="text-sm font-medium text-muted-foreground mb-2 flex items-center gap-2">
            <MinusCircle className="h-4 w-4" />
            Other
          </h4>
          <div className="space-y-2">
            {otherTasks.map(renderTaskRow)}
          </div>
        </div>
      )}
    </div>
  );
}
