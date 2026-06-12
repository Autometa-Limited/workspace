"use client";

import Link from "next/link";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { getTagColor } from "@/lib/tag-color";
import {
  TaskWithRelations,
  TASK_PRIORITY_CONFIG,
  TASK_STATUS_CONFIG,
} from "@/lib/types/tasks";
import {
  Calendar,
  Clock,
  Target,
  Building2,
  Users,
  MoreHorizontal,
  Trash2,
  Paperclip,
} from "lucide-react";

/** Initials from first + last word (e.g. "Muhammad Usman" → "MU"). */
function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  const first = parts[0][0] || "";
  const last = parts[parts.length - 1][0] || "";
  return (first + last).toUpperCase();
}

interface TaskCardProps {
  task: TaskWithRelations;
  variant?: "kanban" | "list";
  orgSlug: string;
  onStatusChange?: (taskId: string, status: string) => void;
  onDelete?: (taskId: string) => void;
  isSelected?: boolean;
  onToggleSelect?: (taskId: string) => void;
}

// Get the linked KR info (either team or company)
function getLinkedKR(task: TaskWithRelations) {
  if (task.team_kr) {
    return {
      type: "team" as const,
      title: task.team_kr.title,
      okr_objective: task.team_kr.okr?.objective,
      team_name: task.team?.name,
    };
  }
  if (task.company_kr) {
    return {
      type: "company" as const,
      title: task.company_kr.title,
      okr_objective: task.company_kr.okr?.objective,
    };
  }
  return null;
}

export function TaskCard({
  task,
  variant = "kanban",
  orgSlug,
  onStatusChange,
  onDelete,
  isSelected,
  onToggleSelect,
}: TaskCardProps) {
  const taskDetailUrl = `/org/${orgSlug}/tasks/${task.id}`;
  const priorityConfig = TASK_PRIORITY_CONFIG[task.priority];
  const statusConfig = TASK_STATUS_CONFIG[task.status];
  // When the task sits on a custom pipeline stage, show the stage name
  // (e.g. "QA / Staging") instead of the raw status. Color stays from the
  // status config (the stage's maps_to_status drives task.status).
  const rawStage = Array.isArray(task.pipeline_stage)
    ? task.pipeline_stage[0]
    : task.pipeline_stage;
  const statusLabel = rawStage?.name ?? statusConfig.label;
  const linkedKR = getLinkedKR(task);
  const assigneeInitials = task.assignee ? getInitials(task.assignee.name) : "";

  const getDueDateDisplay = () => {
    if (!task.due_date) return null;
    const dueDate = new Date(task.due_date);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const diffDays = Math.ceil(
      (dueDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24),
    );

    // Completed/cancelled tasks: show "Completed Xd late" if done after due date
    if (
      diffDays < 0 &&
      (task.status === "done" || task.status === "cancelled")
    ) {
      const completedAt = new Date(task.updated_at);
      completedAt.setHours(0, 0, 0, 0);
      const lateDays = Math.ceil(
        (completedAt.getTime() - dueDate.getTime()) / (1000 * 60 * 60 * 24),
      );
      if (lateDays > 0) {
        return {
          text: `Done ${lateDays}d late`,
          color: "text-amber-500",
        };
      }
      return {
        text: dueDate.toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
        }),
        color: "text-muted-foreground",
      };
    }

    if (diffDays < 0) {
      return { text: `${Math.abs(diffDays)}d overdue`, color: "text-red-500" };
    } else if (diffDays === 0) {
      return { text: "Today", color: "text-amber-500" };
    } else if (diffDays === 1) {
      return { text: "Tomorrow", color: "text-amber-500" };
    } else if (diffDays <= 7) {
      return { text: `${diffDays}d`, color: "text-muted-foreground" };
    }
    return {
      text: dueDate.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
      }),
      color: "text-muted-foreground",
    };
  };

  const dueDateDisplay = getDueDateDisplay();

  if (variant === "list") {
    return (
      <>
        {/* Mobile: Card-like layout */}
        <div className="md:hidden p-3 border-b last:border-b-0 hover:bg-muted/50 transition-colors">
          <div className="flex items-start justify-between gap-2 mb-2">
            <Link
              href={taskDetailUrl}
              className="font-medium text-sm hover:text-primary hover:underline line-clamp-2"
            >
              {task.title}
            </Link>
            <div className="flex items-center gap-1 shrink-0">
              {task.assignee ? (
                <Avatar className="h-6 w-6">
                  <AvatarFallback className="text-[10px]">
                    {assigneeInitials}
                  </AvatarFallback>
                </Avatar>
              ) : (
                <div className="h-6 w-6 rounded-full border-2 border-dashed border-muted-foreground/30" />
              )}
              {onDelete && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button className="p-1 rounded hover:bg-muted">
                      <MoreHorizontal className="h-4 w-4 text-muted-foreground" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem
                      className="text-destructive focus:text-destructive"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDelete(task.id);
                      }}
                    >
                      <Trash2 className="h-4 w-4 mr-2" />
                      Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge
              variant="outline"
              className={cn("text-[10px] h-5", priorityConfig.color)}
            >
              {priorityConfig.label}
            </Badge>
            <Badge
              variant="outline"
              className={cn("text-[10px] h-5", statusConfig.color)}
            >
              {statusLabel}
            </Badge>
            {task.team && (
              <span className="text-[10px] text-muted-foreground">
                {task.team.name}
              </span>
            )}
            {dueDateDisplay && (
              <span className={cn("text-[10px]", dueDateDisplay.color)}>
                {dueDateDisplay.text}
              </span>
            )}
          </div>
        </div>

        {/* Desktop: Table row layout */}
        <div
          className={cn(
            "hidden md:flex items-center gap-4 px-4 py-3 border-b last:border-b-0 hover:bg-muted/50 transition-colors",
            isSelected && "bg-primary/5",
          )}
        >
          {onToggleSelect && (
            <div className="w-4 shrink-0">
              <input
                type="checkbox"
                checked={isSelected || false}
                onChange={() => onToggleSelect(task.id)}
                className="h-4 w-4 rounded border-input accent-primary cursor-pointer"
              />
            </div>
          )}
          {/* Priority - w-12 */}
          <div className="w-12">
            <Badge
              variant="outline"
              className={cn("text-xs", priorityConfig.color)}
            >
              {priorityConfig.label}
            </Badge>
          </div>

          {/* Task - flex-1 */}
          <div className="flex-1 min-w-0">
            <Link
              href={taskDetailUrl}
              className="font-medium truncate hover:text-primary hover:underline block"
            >
              {task.title}
            </Link>
            {task.tags && task.tags.length > 0 && (
              <div className="flex gap-1 mt-1 flex-wrap">
                {task.tags.slice(0, 3).map((tag) => {
                  const c = getTagColor(tag);
                  return (
                    <span
                      key={tag}
                      className="text-[10px] px-2 py-0.5 rounded-full border font-bold inline-flex items-center gap-1"
                      style={{
                        backgroundColor: c.bg,
                        borderColor: c.border,
                        color: c.fg,
                      }}
                    >
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ backgroundColor: c.fg }}
                      />
                      {tag}
                    </span>
                  );
                })}
              </div>
            )}
          </div>

          {/* Status - w-24 */}
          <div className="w-24">
            <Badge
              variant="outline"
              className={cn("text-xs", statusConfig.color)}
            >
              {statusLabel}
            </Badge>
          </div>

          {/* Team - w-24 */}
          <div className="w-24">
            {task.team ? (
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Users className="h-3 w-3 flex-shrink-0" />
                <span className="truncate">{task.team.name}</span>
              </div>
            ) : (
              <span className="text-xs text-muted-foreground">—</span>
            )}
          </div>

          {/* Linked KR - w-32 */}
          <div className="w-32">
            {linkedKR ? (
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-help">
                      {linkedKR.type === "company" ? (
                        <Building2 className="h-3 w-3 text-primary flex-shrink-0" />
                      ) : (
                        <Target className="h-3 w-3 text-blue-500 flex-shrink-0" />
                      )}
                      <span className="truncate">{linkedKR.title}</span>
                    </div>
                  </TooltipTrigger>
                  <TooltipContent side="top" className="max-w-xs">
                    <div className="space-y-1">
                      <p className="font-medium text-xs">
                        {linkedKR.type === "company"
                          ? "Company"
                          : linkedKR.team_name}{" "}
                        KR
                      </p>
                      <p className="text-xs">{linkedKR.title}</p>
                      {linkedKR.okr_objective && (
                        <p className="text-xs text-muted-foreground">
                          OKR: {linkedKR.okr_objective}
                        </p>
                      )}
                    </div>
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            ) : (
              <span className="text-xs text-muted-foreground">—</span>
            )}
          </div>

          {/* Due Date - w-20 */}
          <div className="w-20">
            {dueDateDisplay ? (
              <div
                className={cn(
                  "flex items-center gap-1 text-xs",
                  dueDateDisplay.color,
                )}
              >
                <Calendar className="h-3 w-3" />
                <span>{dueDateDisplay.text}</span>
              </div>
            ) : (
              <span className="text-xs text-muted-foreground">—</span>
            )}
          </div>

          {/* Estimated Hours - w-16 */}
          <div className="w-16">
            {task.estimated_hours ? (
              <div className="flex items-center gap-1 text-xs text-muted-foreground">
                <Clock className="h-3 w-3" />
                <span>{task.estimated_hours}h</span>
              </div>
            ) : (
              <span className="text-xs text-muted-foreground">—</span>
            )}
          </div>

          {/* Story Points - w-16 */}
          <div className="w-16">
            {task.story_points != null ? (
              <span className="text-xs font-medium text-muted-foreground">
                {task.story_points}
              </span>
            ) : (
              <span className="text-xs text-muted-foreground">—</span>
            )}
          </div>

          {/* Owner - w-8 */}
          <div className="w-8 flex justify-center">
            {task.assignee ? (
              <Avatar className="h-7 w-7">
                <AvatarFallback className="text-xs">
                  {assigneeInitials}
                </AvatarFallback>
              </Avatar>
            ) : (
              <div className="h-7 w-7 rounded-full border-2 border-dashed border-muted-foreground/30" />
            )}
          </div>

          {/* Actions - w-8 */}
          {onDelete && (
            <div className="w-8 flex justify-center">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button className="p-1 rounded hover:bg-muted">
                    <MoreHorizontal className="h-4 w-4 text-muted-foreground" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem
                    className="text-destructive focus:text-destructive"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDelete(task.id);
                    }}
                  >
                    <Trash2 className="h-4 w-4 mr-2" />
                    Delete
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          )}
        </div>
      </>
    );
  }

  // Kanban variant
  return (
    <div className="bg-card rounded-lg border p-3 shadow-sm hover:shadow-md transition-shadow overflow-hidden">
      <div className="flex items-center justify-between mb-2">
        <Badge
          variant="outline"
          className={cn("text-[10px]", priorityConfig.color)}
        >
          {priorityConfig.label}
        </Badge>
        {onDelete && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="p-1 rounded hover:bg-muted -mr-1 -mt-1">
                <MoreHorizontal className="h-4 w-4 text-muted-foreground" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                className="text-destructive focus:text-destructive"
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(task.id);
                }}
              >
                <Trash2 className="h-4 w-4 mr-2" />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      <Link
        href={taskDetailUrl}
        className="text-sm font-medium mb-2 line-clamp-2 hover:text-primary hover:underline block"
      >
        {task.title}
      </Link>

      {task.tags && task.tags.length > 0 && (
        <div className="flex flex-wrap gap-1 mb-2">
          {task.tags.slice(0, 2).map((tag) => {
            const c = getTagColor(tag);
            return (
              <span
                key={tag}
                className="text-[10px] px-2 py-0.5 rounded-full border font-bold inline-flex items-center gap-1"
                style={{
                  backgroundColor: c.bg,
                  borderColor: c.border,
                  color: c.fg,
                }}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: c.fg }}
                />
                {tag}
              </span>
            );
          })}
          {task.tags.length > 2 && (
            <span className="text-[10px] text-muted-foreground">
              +{task.tags.length - 2}
            </span>
          )}
        </div>
      )}

      {/* Linked KR indicator */}
      {linkedKR && (
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground mb-2 cursor-help">
                {linkedKR.type === "company" ? (
                  <Building2 className="h-3 w-3 text-primary flex-shrink-0" />
                ) : (
                  <Target className="h-3 w-3 text-blue-500 flex-shrink-0" />
                )}
                <span className="truncate">{linkedKR.title}</span>
              </div>
            </TooltipTrigger>
            <TooltipContent side="top" className="max-w-xs">
              <div className="space-y-1">
                <p className="font-medium text-xs">
                  {linkedKR.type === "company" ? "Company" : linkedKR.team_name}{" "}
                  KR
                </p>
                <p className="text-xs">{linkedKR.title}</p>
                {linkedKR.okr_objective && (
                  <p className="text-xs text-muted-foreground">
                    OKR: {linkedKR.okr_objective}
                  </p>
                )}
              </div>
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      )}

      <div className="flex items-center justify-between mt-auto pt-2 border-t">
        <div className="flex items-center gap-2">
          {dueDateDisplay && (
            <div
              className={cn(
                "flex items-center gap-1 text-xs",
                dueDateDisplay.color,
              )}
            >
              <Calendar className="h-3 w-3" />
              <span>{dueDateDisplay.text}</span>
            </div>
          )}
          {task.estimated_hours && (
            <div className="flex items-center gap-1 text-xs text-muted-foreground">
              <Clock className="h-3 w-3" />
              <span>{task.estimated_hours}h</span>
            </div>
          )}
          {(task.attachments?.length ?? 0) > 0 && (
            <div
              className="flex items-center gap-1 text-xs text-muted-foreground"
              title={`${task.attachments.length} attachment${task.attachments.length === 1 ? "" : "s"}`}
            >
              <Paperclip className="h-3 w-3" />
              <span>{task.attachments.length}</span>
            </div>
          )}
        </div>

        {task.assignee ? (
          <Avatar className="h-6 w-6">
            <AvatarFallback className="text-[10px]">
              {assigneeInitials}
            </AvatarFallback>
          </Avatar>
        ) : (
          <div className="h-6 w-6 rounded-full border-2 border-dashed border-muted-foreground/30" />
        )}
      </div>
    </div>
  );
}
