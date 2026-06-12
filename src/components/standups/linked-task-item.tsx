"use client";

import { useState } from "react";
import { X, AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TASK_STATUS_CONFIG, TASK_PRIORITY_CONFIG, type TaskStatus } from "@/lib/types/tasks";
import type { StandupTaskInputType } from "@/lib/validations/standup-tasks";
import type { AssignedTaskOption } from "@/lib/types/standup-tasks";

interface LinkedTaskItemProps {
  task: AssignedTaskOption;
  taskInput: StandupTaskInputType;
  onChange: (updates: Partial<StandupTaskInputType>) => void;
  onRemove: () => void;
}

export function LinkedTaskItem({
  task,
  taskInput,
  onChange,
  onRemove,
}: LinkedTaskItemProps) {
  const showBlockerForm = taskInput.new_status === "blocked";
  const hasStatusChange = taskInput.new_status && taskInput.new_status !== task.status;

  return (
    <div className="border rounded-lg p-3 space-y-3 bg-muted/30">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          <div className="font-medium truncate">{task.title}</div>
          <div className="flex items-center gap-2 mt-1">
            <Badge
              variant="outline"
              className={cn(
                "text-xs px-1.5 py-0",
                TASK_PRIORITY_CONFIG[task.priority]?.color
              )}
            >
              {task.priority.toUpperCase()}
            </Badge>
            {task.sprint_name && (
              <span className="text-xs text-muted-foreground">
                {task.sprint_name}
              </span>
            )}
          </div>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-6 w-6 shrink-0"
          onClick={onRemove}
        >
          <X className="h-4 w-4" />
        </Button>
      </div>

      {/* Yesterday/Today Checkboxes */}
      <div className="flex items-center gap-6">
        <div className="flex items-center gap-2">
          <Checkbox
            id={`yesterday-${task.id}`}
            checked={taskInput.worked_yesterday}
            onCheckedChange={(checked) =>
              onChange({ worked_yesterday: checked === true })
            }
          />
          <Label
            htmlFor={`yesterday-${task.id}`}
            className="text-sm cursor-pointer"
          >
            Yesterday
          </Label>
        </div>
        <div className="flex items-center gap-2">
          <Checkbox
            id={`today-${task.id}`}
            checked={taskInput.working_today}
            onCheckedChange={(checked) =>
              onChange({ working_today: checked === true })
            }
          />
          <Label
            htmlFor={`today-${task.id}`}
            className="text-sm cursor-pointer"
          >
            Today
          </Label>
        </div>
      </div>

      {/* Status Change */}
      <div className="flex items-center gap-2">
        <Badge
          variant="outline"
          className={cn(
            "text-xs px-1.5 py-0.5",
            TASK_STATUS_CONFIG[task.status]?.color
          )}
        >
          {TASK_STATUS_CONFIG[task.status]?.label}
        </Badge>
        <span className="text-muted-foreground">→</span>
        <Select
          value={taskInput.new_status || task.status}
          onValueChange={(value) =>
            onChange({ new_status: value as TaskStatus })
          }
        >
          <SelectTrigger className={cn(
            "w-[140px] h-7 text-xs",
            TASK_STATUS_CONFIG[taskInput.new_status || task.status]?.borderColor
          )}>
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
        {hasStatusChange && (
          <span className="text-xs text-muted-foreground">(changed)</span>
        )}
      </div>

      {/* Comment */}
      <div>
        <Input
          placeholder="Add a comment..."
          value={taskInput.comment || ""}
          onChange={(e) => onChange({ comment: e.target.value })}
          className="text-sm h-8"
        />
      </div>

      {/* Blocker Form (shown when status is blocked) */}
      {showBlockerForm && (
        <div className="border-t pt-3 space-y-2">
          <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400">
            <AlertTriangle className="h-4 w-4" />
            <span className="text-sm font-medium">Create Blocker</span>
          </div>
          <Input
            placeholder="What's blocking this task? *"
            value={taskInput.blocker_title || ""}
            onChange={(e) => onChange({ blocker_title: e.target.value })}
            className="text-sm"
            required
          />
          <div className="flex items-center gap-2">
            <Label className="text-xs text-muted-foreground">Priority:</Label>
            <Select
              value={taskInput.blocker_priority || "medium"}
              onValueChange={(value) =>
                onChange({
                  blocker_priority: value as "critical" | "high" | "medium" | "low",
                })
              }
            >
              <SelectTrigger className="w-[100px] h-7 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="critical" className="text-xs">
                  Critical
                </SelectItem>
                <SelectItem value="high" className="text-xs">
                  High
                </SelectItem>
                <SelectItem value="medium" className="text-xs">
                  Medium
                </SelectItem>
                <SelectItem value="low" className="text-xs">
                  Low
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      )}
    </div>
  );
}
