"use client";

import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  TaskWithRelations,
  TaskStatus,
  TASK_STATUS_CONFIG,
  TASK_PRIORITY_CONFIG,
} from "@/lib/types/tasks";
import { cn } from "@/lib/utils";
import { Building2, Target, Users } from "lucide-react";

interface TaskListRowProps {
  task: TaskWithRelations;
  orgSlug: string;
  isSelected?: boolean;
  onSelect?: (taskId: string, selected: boolean) => void;
  onStatusChange?: (taskId: string, status: TaskStatus) => void;
}

export function TaskListRow({ task, orgSlug, isSelected, onSelect, onStatusChange }: TaskListRowProps) {
  const priorityConfig = TASK_PRIORITY_CONFIG[task.priority];

  // Get linked key result
  const linkedKR = task.team_kr || task.company_kr;
  const isTeamKR = !!task.team_kr;

  const getInitials = (name: string) => {
    return name
      .split(" ")
      .map((n) => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2);
  };

  return (
    <div className={cn(
      "flex items-center gap-3 px-4 py-3 hover:bg-muted/50 transition-colors group",
      isSelected && "bg-muted/70"
    )}>
      {/* Checkbox */}
      {onSelect && (
        <Checkbox
          checked={isSelected}
          onCheckedChange={(checked) => onSelect(task.id, checked as boolean)}
          className="shrink-0"
        />
      )}

      {/* Priority */}
      <Badge
        variant="outline"
        className={cn("text-xs font-medium shrink-0 w-10 justify-center", priorityConfig.color)}
      >
        {priorityConfig.label}
      </Badge>

      {/* Title */}
      <Link
        href={`/org/${orgSlug}/tasks/${task.id}`}
        className="flex-1 truncate hover:underline font-medium"
      >
        {task.title}
      </Link>

      {/* Key Result Tag */}
      {linkedKR && (
        <Badge
          variant="secondary"
          className="max-w-[150px] truncate shrink-0 flex items-center gap-1"
        >
          {isTeamKR ? (
            <Target className="h-3 w-3 text-blue-500" />
          ) : (
            <Building2 className="h-3 w-3 text-orange-500" />
          )}
          <span className="truncate">{linkedKR.title}</span>
        </Badge>
      )}

      {/* Team */}
      {task.team && (
        <Badge
          variant="outline"
          className="max-w-[120px] truncate shrink-0 flex items-center gap-1 text-xs"
        >
          <Users className="h-3 w-3" />
          <span className="truncate">{task.team.name}</span>
        </Badge>
      )}

      {/* Status */}
      <Select
        value={task.status}
        onValueChange={(value) => onStatusChange?.(task.id, value as TaskStatus)}
      >
        <SelectTrigger className={cn("w-[130px] h-8 text-xs", TASK_STATUS_CONFIG[task.status].borderColor)}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {Object.entries(TASK_STATUS_CONFIG).map(([status, config]) => (
            <SelectItem key={status} value={status} className="text-xs">
              {config.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {/* Assignee */}
      <div className="shrink-0 w-8">
        {task.assignee ? (
          <Avatar className="h-7 w-7">
            <AvatarImage src="" alt={task.assignee.name} />
            <AvatarFallback className="text-xs">
              {getInitials(task.assignee.name)}
            </AvatarFallback>
          </Avatar>
        ) : (
          <Avatar className="h-7 w-7">
            <AvatarFallback className="text-xs text-muted-foreground">-</AvatarFallback>
          </Avatar>
        )}
      </div>
    </div>
  );
}
