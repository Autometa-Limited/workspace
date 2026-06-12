"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { CloseSprintDialog } from "@/components/sprints/close-sprint-dialog";
import {
  SprintWithRelations,
  getSprintProgress,
  getSprintTimeProgress,
} from "@/lib/types/sprints";
import { Calendar, CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useOrgConfig } from "@/contexts/org-config-context";

interface SprintHeaderProps {
  sprint: SprintWithRelations;
}

export function SprintHeader({ sprint }: SprintHeaderProps) {
  const { singular, plural } = useOrgConfig();
  const S = singular("Sprints");
  const [showCompleteDialog, setShowCompleteDialog] = useState(false);

  const progress = getSprintProgress(sprint);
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
    <>
      <div className="flex items-center justify-between py-4 border-b mb-4">
        <div className="flex items-center gap-6">
          {/* Sprint Name & Info */}
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-semibold">
                {sprint.name || `${S} ${sprint.number}`}
              </h2>
              <Badge variant="default" className="bg-info">
                Active
              </Badge>
            </div>
            <div className="flex items-center gap-2 text-sm text-muted-foreground mt-1">
              <Calendar className="h-4 w-4" />
              <span>
                {formatDate(sprint.start_date)} - {formatDate(sprint.end_date)}
              </span>
              <span
                className={cn(
                  "ml-2 font-medium",
                  timeProgress.isOverdue ? "text-destructive" : "text-muted-foreground"
                )}
              >
                {timeProgress.isOverdue
                  ? `${Math.abs(timeProgress.daysRemaining)}d overdue`
                  : `${timeProgress.daysRemaining}d left`}
              </span>
            </div>
          </div>

          {/* Progress */}
          <div className="flex items-center gap-3 pl-6 border-l">
            <div className="w-32">
              <Progress
                value={progress}
                className="h-2"
                indicatorClassName={getProgressColor(progress)}
              />
            </div>
            <div className="flex items-center gap-1.5 text-sm">
              <CheckCircle2 className="h-4 w-4 text-success" />
              <span className="font-medium">
                {sprint.completed_task_count || 0}/{sprint.task_count || 0}
              </span>
              <span className="text-muted-foreground">
                {plural("Tasks").toLowerCase()}
              </span>
            </div>
          </div>
        </div>

        {/* Complete Sprint Button */}
        <Button onClick={() => setShowCompleteDialog(true)}>
          Complete {S}
        </Button>
      </div>

      {/* Close Sprint Dialog */}
      {showCompleteDialog && (
        <CloseSprintDialog
          sprint={sprint}
          open={showCompleteDialog}
          onOpenChange={setShowCompleteDialog}
        />
      )}
    </>
  );
}
