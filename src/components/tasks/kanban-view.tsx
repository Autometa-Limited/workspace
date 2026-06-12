"use client";

import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import {
  TaskWithRelations,
  TaskStatus,
  KANBAN_COLUMNS,
  TASK_STATUS_CONFIG,
} from "@/lib/types/tasks";
import { TaskCard } from "./task-card";
import { cn } from "@/lib/utils";
import { useOrgConfig } from "@/contexts/org-config-context";

interface KanbanViewProps {
  tasks: TaskWithRelations[];
  orgSlug: string;
  onStatusChange?: (taskId: string, status: string) => void;
  onDelete?: (taskId: string) => void;
}

export function KanbanView({
  tasks,
  orgSlug,
  onStatusChange,
  onDelete,
}: KanbanViewProps) {
  const { plural } = useOrgConfig();
  const getTasksByStatus = (status: TaskStatus) => {
    return tasks.filter((task) => task.status === status);
  };

  return (
    <ScrollArea className="w-full">
      <div className="flex gap-3 sm:gap-4 pb-4 min-w-max px-1">
        {KANBAN_COLUMNS.map((status) => {
          const columnTasks = getTasksByStatus(status);
          const config = TASK_STATUS_CONFIG[status];

          return (
            <div
              key={status}
              className="flex-shrink-0 w-[260px] sm:w-[280px] md:w-[300px] bg-muted/30 rounded-lg"
            >
              {/* Column Header */}
              <div className="flex items-center justify-between p-2.5 sm:p-3 border-b">
                <div className="flex items-center gap-2">
                  <div
                    className={cn(
                      "h-2 w-2 rounded-full",
                      status === "done"
                        ? "bg-success"
                        : status === "blocked"
                          ? "bg-destructive"
                          : status === "in_progress"
                            ? "bg-info"
                            : status === "in_review"
                              ? "bg-purple-500"
                              : "bg-gray-400",
                    )}
                  />
                  <span className="font-medium text-xs sm:text-sm">
                    {config.label}
                  </span>
                </div>
                <span className="text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded-full">
                  {columnTasks.length}
                </span>
              </div>

              {/* Column Content */}
              <div className="p-1.5 sm:p-2 space-y-2 min-h-[150px] sm:min-h-[200px] max-h-[calc(100vh-240px)] sm:max-h-[calc(100vh-280px)] overflow-y-auto">
                {columnTasks.length === 0 ? (
                  <div className="flex items-center justify-center h-20 sm:h-24 text-xs text-muted-foreground">
                    No {plural("Tasks").toLowerCase()}
                  </div>
                ) : (
                  columnTasks.map((task) => (
                    <TaskCard
                      key={task.id}
                      task={task}
                      variant="kanban"
                      orgSlug={orgSlug}
                      onStatusChange={onStatusChange}
                      onDelete={onDelete}
                    />
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>
      <ScrollBar orientation="horizontal" />
    </ScrollArea>
  );
}
