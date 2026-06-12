"use client";

import { useTransition } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  TaskWithRelations,
  TaskStatus,
  TASK_STATUS_CONFIG,
  TASK_PRIORITY_CONFIG,
} from "@/lib/types/tasks";
import { cn } from "@/lib/utils";
import { updateTaskStatus } from "@/lib/actions/tasks";
import { toast } from "sonner";

interface SprintTaskListProps {
  tasks: TaskWithRelations[];
  people: { id: string; name: string }[];
  orgSlug: string;
  readOnly?: boolean;
}

export function SprintTaskList({
  tasks,
  people,
  orgSlug,
  readOnly = false,
}: SprintTaskListProps) {
  const [isPending, startTransition] = useTransition();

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

  const formatDate = (dateStr: string | null) => {
    if (!dateStr) return "-";
    return new Date(dateStr).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });
  };

  const statusOptions = Object.entries(TASK_STATUS_CONFIG).map(
    ([value, config]) => ({
      value,
      label: config.label,
    }),
  );

  return (
    <div className="rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-[40%]">Task</TableHead>
            <TableHead className="w-[15%]">Status</TableHead>
            <TableHead className="w-[15%]">Priority</TableHead>
            <TableHead className="w-[15%]">Assignee</TableHead>
            <TableHead className="w-[15%]">Due Date</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {tasks.length === 0 ? (
            <TableRow>
              <TableCell
                colSpan={5}
                className="text-center text-muted-foreground py-8"
              >
                No tasks in this sprint
              </TableCell>
            </TableRow>
          ) : (
            tasks.map((task) => {
              const priorityConfig = TASK_PRIORITY_CONFIG[task.priority];
              const statusConfig = TASK_STATUS_CONFIG[task.status];
              const assignee = task.assignee as {
                id: string;
                name: string;
              } | null;

              return (
                <TableRow key={task.id}>
                  <TableCell>
                    <Link
                      href={`/org/${orgSlug}/tasks/${task.id}`}
                      className="font-medium hover:underline text-sm"
                    >
                      {task.title}
                    </Link>
                  </TableCell>
                  <TableCell>
                    {readOnly ? (
                      <Badge
                        variant="outline"
                        className={cn("text-xs", statusConfig.color)}
                      >
                        {statusConfig.label}
                      </Badge>
                    ) : (
                      <Select
                        value={task.status}
                        onValueChange={(value) =>
                          handleStatusChange(task.id, value)
                        }
                        disabled={isPending}
                      >
                        <SelectTrigger
                          className={cn(
                            "h-7 w-[110px] text-xs",
                            statusConfig.borderColor,
                          )}
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {statusOptions.map((option) => (
                            <SelectItem
                              key={option.value}
                              value={option.value}
                              className="text-xs"
                            >
                              {option.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant="outline"
                      className={cn("text-xs", priorityConfig.color)}
                    >
                      {priorityConfig.label}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {assignee ? (
                      <div className="flex items-center gap-2">
                        <Avatar className="h-6 w-6">
                          <AvatarFallback className="text-xs">
                            {getInitials(assignee.name)}
                          </AvatarFallback>
                        </Avatar>
                        <span className="text-xs truncate max-w-[80px]">
                          {assignee.name}
                        </span>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">-</span>
                    )}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {formatDate(task.due_date)}
                  </TableCell>
                </TableRow>
              );
            })
          )}
        </TableBody>
      </Table>
    </div>
  );
}
