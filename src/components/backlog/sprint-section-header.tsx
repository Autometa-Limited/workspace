"use client";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { SprintWithTasks } from "@/lib/types/sprints";
import { ChevronRight, Calendar } from "lucide-react";
import { cn } from "@/lib/utils";
import { useOrgConfig } from "@/contexts/org-config-context";

interface SprintSectionHeaderProps {
  sprint: SprintWithTasks;
  isActive: boolean;
  isOpen: boolean;
  onStart?: () => void;
  onComplete?: () => void;
}

export function SprintSectionHeader({
  sprint,
  isActive,
  isOpen,
  onStart,
  onComplete,
}: SprintSectionHeaderProps) {
  const { singular, plural } = useOrgConfig();
  const S = singular("Sprints");
  const formatDate = (date: string) => {
    return new Date(date).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });
  };

  return (
    <div className="flex items-center justify-between px-4 py-3 cursor-pointer hover:bg-muted/50 transition-colors">
      <div className="flex items-center gap-3">
        {/* Collapse Icon */}
        <ChevronRight
          className={cn(
            "h-4 w-4 text-muted-foreground transition-transform",
            isOpen && "rotate-90"
          )}
        />

        {/* Sprint Info */}
        <div className="flex items-center gap-3">
          <h3 className="font-semibold">
            {sprint.name || `${S} ${sprint.number}`}
          </h3>
          <Badge
            variant={isActive ? "default" : "secondary"}
            className={isActive ? "bg-info" : ""}
          >
            {isActive ? "Active" : "Planning"}
          </Badge>
          <div className="flex items-center gap-1 text-sm text-muted-foreground">
            <Calendar className="h-3.5 w-3.5" />
            <span>
              {formatDate(sprint.start_date)} - {formatDate(sprint.end_date)}
            </span>
          </div>
          <span className="text-sm text-muted-foreground">
            ({sprint.task_count || 0} {plural("Tasks").toLowerCase()})
          </span>
        </div>
      </div>

      <div className="flex items-center gap-3">
        {/* Status Badges */}
        <div className="flex items-center gap-2 text-xs">
          {sprint.status_counts.todo > 0 && (
            <Badge variant="outline" className="bg-slate-100 dark:bg-slate-800">
              {sprint.status_counts.todo} to do
            </Badge>
          )}
          {(sprint.status_counts.in_progress > 0 || sprint.status_counts.in_review > 0) && (
            <Badge variant="outline" className="bg-blue-100 dark:bg-blue-900">
              {sprint.status_counts.in_progress + sprint.status_counts.in_review} in progress
            </Badge>
          )}
          {sprint.status_counts.done > 0 && (
            <Badge variant="outline" className="bg-green-100 dark:bg-green-900">
              {sprint.status_counts.done} done
            </Badge>
          )}
        </div>

        {/* Action Button */}
        {isActive ? (
          <Button
            size="sm"
            onClick={(e) => {
              e.stopPropagation();
              onComplete?.();
            }}
          >
            Complete Sprint
          </Button>
        ) : (
          <Button
            size="sm"
            variant="outline"
            onClick={(e) => {
              e.stopPropagation();
              onStart?.();
            }}
          >
            Start {S}
          </Button>
        )}
      </div>
    </div>
  );
}
