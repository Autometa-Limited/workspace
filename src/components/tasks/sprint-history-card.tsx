"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { History, ArrowRight, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  TaskSprintHistoryEntry,
  BOUNCING_TASK_THRESHOLD,
  formatLeaveReason,
} from "@/lib/types/sprint-history";
import { TASK_STATUS_CONFIG } from "@/lib/types/tasks";
import { useOrgConfig } from "@/contexts/org-config-context";

interface SprintHistoryCardProps {
  history: TaskSprintHistoryEntry[];
}

export function SprintHistoryCard({ history }: SprintHistoryCardProps) {
  const { singular, plural } = useOrgConfig();
  const S = singular("Sprints");
  const Sp = plural("Sprints");
  const T = singular("Tasks");
  const Tp = plural("Tasks");
  const sprintCount = history.length;
  const isBouncing = sprintCount >= BOUNCING_TASK_THRESHOLD;

  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });
  };

  if (history.length === 0) {
    return (
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
            <History className="h-4 w-4" />
            {S} History
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground italic">
            No {S.toLowerCase()} history yet
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
            <History className="h-4 w-4" />
            {S} History ({sprintCount})
          </CardTitle>
          {isBouncing && (
            <Badge variant="destructive" className="text-xs flex items-center gap-1">
              <RefreshCw className="h-3 w-3" />
              Bouncing
            </Badge>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-2">
        {history.map((entry, idx) => {
          const isCurrent = !entry.left_at;
          const sprintName = entry.sprint?.name || `Unknown ${S}`;

          return (
            <div
              key={entry.id}
              className={cn(
                "flex items-start gap-3 p-2 rounded-md text-sm",
                isCurrent && "bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800"
              )}
            >
              {/* Sprint number indicator */}
              <div className="flex-shrink-0 w-6 h-6 rounded-full bg-muted flex items-center justify-center text-xs font-medium text-muted-foreground">
                {idx + 1}
              </div>

              {/* Sprint details */}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-medium truncate">{sprintName}</span>
                  {isCurrent && (
                    <Badge variant="secondary" className="text-xs">
                      Current
                    </Badge>
                  )}
                </div>

                {/* Dates */}
                <div className="text-xs text-muted-foreground mt-1">
                  {formatDate(entry.entered_at)}
                  {entry.left_at && ` - ${formatDate(entry.left_at)}`}
                  {!entry.left_at && " - Present"}
                  {entry.leave_reason && (
                    <span className="ml-2 text-muted-foreground/70">
                      ({formatLeaveReason(entry.leave_reason)})
                    </span>
                  )}
                </div>

                {/* Status transition */}
                <div className="flex items-center gap-1 mt-1">
                  <Badge variant="outline" className="text-xs py-0">
                    {TASK_STATUS_CONFIG[entry.status_on_enter]?.label || entry.status_on_enter}
                  </Badge>
                  {entry.status_on_leave && entry.status_on_leave !== entry.status_on_enter && (
                    <>
                      <ArrowRight className="h-3 w-3 text-muted-foreground" />
                      <Badge variant="outline" className="text-xs py-0">
                        {TASK_STATUS_CONFIG[entry.status_on_leave]?.label || entry.status_on_leave}
                      </Badge>
                    </>
                  )}
                </div>
              </div>
            </div>
          );
        })}

        {isBouncing && (
          <p className="text-xs text-warning dark:text-warning mt-2 p-2 bg-amber-50 dark:bg-amber-900/20 rounded">
            This {T.toLowerCase()} has been in {sprintCount}{" "}
            {Sp.toLowerCase()}. Consider breaking it down into smaller{" "}
            {Tp.toLowerCase()}.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
