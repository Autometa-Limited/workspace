"use client";

import { useTransition } from "react";
import Link from "next/link";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  TaskWithRelations,
  TaskStatus,
  KANBAN_COLUMNS,
  TASK_STATUS_CONFIG,
  TASK_PRIORITY_CONFIG,
} from "@/lib/types/tasks";
import { cn } from "@/lib/utils";
import { updateTaskStatus } from "@/lib/actions/tasks";
import { toast } from "sonner";

interface SprintKanbanProps {
  tasks: TaskWithRelations[];
  people: { id: string; name: string }[];
  orgSlug: string;
  readOnly?: boolean;
}

export function SprintKanban({
  tasks,
  people,
  orgSlug,
  readOnly = false,
}: SprintKanbanProps) {
  const [isPending, startTransition] = useTransition();

  const getTasksByStatus = (status: TaskStatus) => {
    return tasks.filter((task) => task.status === status);
  };

  const handleStatusChange = (taskId: string, newStatus: string) => {
    if (readOnly) return;
    startTransition(async () => {
      const result = await updateTaskStatus(taskId, { status: newStatus });
      if (!result.success) {
        toast.error(result.error || "Failed to update task status");
      }
    });
  };

  const getInitials = (name: string) => {
    return name
      .split(" ")
      .map((n) => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2);
  };

  return (
    <ScrollArea className="w-full">
      <div className="flex gap-3 pb-4 min-w-max">
        {KANBAN_COLUMNS.map((status) => {
          const columnTasks = getTasksByStatus(status);
          const config = TASK_STATUS_CONFIG[status];

          return (
            <div
              key={status}
              className="flex-shrink-0 w-[260px] bg-muted/30 rounded-lg"
            >
              {/* Column Header */}
              <div className="flex items-center justify-between p-2 border-b">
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
                  <span className="font-medium text-xs">{config.label}</span>
                </div>
                <span className="text-xs text-muted-foreground bg-muted px-1.5 py-0.5 rounded-full">
                  {columnTasks.length}
                </span>
              </div>

              {/* Column Content */}
              <div className="p-2 space-y-2 min-h-[150px] max-h-[400px] overflow-y-auto">
                {columnTasks.length === 0 ? (
                  <div className="flex items-center justify-center h-20 text-xs text-muted-foreground">
                    No tasks
                  </div>
                ) : (
                  columnTasks.map((task) => {
                    const priorityConfig = TASK_PRIORITY_CONFIG[task.priority];
                    const assignee = task.assignee as {
                      id: string;
                      name: string;
                    } | null;

                    return (
                      <Link
                        key={task.id}
                        href={`/org/${orgSlug}/tasks/${task.id}`}
                        className="block"
                      >
                        <div className="bg-background rounded-md p-2 border shadow-sm hover:shadow-md transition-shadow cursor-pointer">
                          <p className="text-xs font-medium line-clamp-2 mb-2">
                            {task.title}
                          </p>
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-1">
                              {task.priority !== "p2" && (
                                <Badge
                                  variant="outline"
                                  className={cn(
                                    "text-[10px] px-1 py-0",
                                    priorityConfig.color,
                                  )}
                                >
                                  {priorityConfig.label}
                                </Badge>
                              )}
                            </div>
                            {assignee && (
                              <Avatar className="h-5 w-5">
                                <AvatarFallback className="text-[10px]">
                                  {getInitials(assignee.name)}
                                </AvatarFallback>
                              </Avatar>
                            )}
                          </div>
                        </div>
                      </Link>
                    );
                  })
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
