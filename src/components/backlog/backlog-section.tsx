"use client";

import { useState } from "react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { TaskWithRelations, TaskStatus } from "@/lib/types/tasks";
import { TaskListRow } from "./task-list-row";
import { CreateSprintDialog } from "@/components/sprints/create-sprint-dialog";
import { ChevronRight, Plus, Inbox } from "lucide-react";
import { cn } from "@/lib/utils";
import { useOrgConfig } from "@/contexts/org-config-context";

interface BacklogSectionProps {
  tasks: TaskWithRelations[];
  orgSlug: string;
  nextSprintNumber: number;
  teamId?: string;
  selectedTasks?: Set<string>;
  onSelectTask?: (taskId: string, selected: boolean) => void;
  onSelectAllTasks?: (taskIds: string[], selected: boolean) => void;
  onTaskStatusChange?: (taskId: string, status: TaskStatus) => void;
}

export function BacklogSection({
  tasks,
  orgSlug,
  nextSprintNumber,
  teamId,
  selectedTasks,
  onSelectTask,
  onSelectAllTasks,
  onTaskStatusChange,
}: BacklogSectionProps) {
  const { plural } = useOrgConfig();
  const B = plural("Backlog");
  const [isOpen, setIsOpen] = useState(true);

  const taskIds = tasks.map((t) => t.id);
  const selectedCount = taskIds.filter((id) => selectedTasks?.has(id)).length;
  const allSelected = tasks.length > 0 && selectedCount === tasks.length;
  const someSelected = selectedCount > 0 && selectedCount < tasks.length;

  const handleSelectAll = (checked: boolean) => {
    onSelectAllTasks?.(taskIds, checked);
  };

  if (tasks.length === 0) {
    return (
      <Card className="overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3">
          <div className="flex items-center gap-3">
            <Inbox className="h-4 w-4 text-muted-foreground" />
            <h3 className="font-semibold">{B}</h3>
            <span className="text-sm text-muted-foreground">(0 tasks)</span>
          </div>
        </div>
        <CardContent className="p-0 border-t">
          <div className="py-8 text-center text-muted-foreground text-sm">
            <Inbox className="h-8 w-8 mx-auto mb-2 opacity-50" />
            <p>No {plural("Tasks").toLowerCase()} in {B.toLowerCase()}</p>
            <p className="text-xs mt-1">
              Tasks without a sprint assignment appear here
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="overflow-hidden">
      <Collapsible open={isOpen} onOpenChange={setIsOpen}>
        <CollapsibleTrigger asChild>
          <div className="flex items-center justify-between px-4 py-3 cursor-pointer hover:bg-muted/50 transition-colors">
            <div className="flex items-center gap-3">
              {/* Collapse Icon */}
              <ChevronRight
                className={cn(
                  "h-4 w-4 text-muted-foreground transition-transform",
                  isOpen && "rotate-90",
                )}
              />

              {/* Backlog Info */}
              <div className="flex items-center gap-3">
                <Inbox className="h-4 w-4 text-muted-foreground" />
                <h3 className="font-semibold">{B}</h3>
                <span className="text-sm text-muted-foreground">
                  ({tasks.length} task{tasks.length !== 1 ? "s" : ""})
                </span>
              </div>
            </div>

            {/* Create Sprint Button */}
            <CreateSprintDialog
              suggestedNumber={nextSprintNumber}
              teamId={teamId}
              trigger={
                <Button
                  size="sm"
                  variant="outline"
                  onClick={(e) => e.stopPropagation()}
                >
                  <Plus className="h-4 w-4 mr-1" />
                  Create Sprint
                </Button>
              }
            />
          </div>
        </CollapsibleTrigger>

        <CollapsibleContent>
          <CardContent className="p-0 border-t">
            <>
              {/* Select All Header */}
              {onSelectTask && (
                <div className="flex items-center gap-3 px-4 py-2 bg-muted/30 border-b text-sm">
                  <Checkbox
                    checked={allSelected}
                    ref={(el) => {
                      if (el) {
                        (
                          el as HTMLButtonElement & { indeterminate: boolean }
                        ).indeterminate = someSelected;
                      }
                    }}
                    onCheckedChange={handleSelectAll}
                  />
                  <span className="text-muted-foreground">
                    {selectedCount > 0
                      ? `${selectedCount} selected`
                      : "Select all"}
                  </span>
                </div>
              )}
              <div className="divide-y">
                {tasks.map((task) => (
                  <TaskListRow
                    key={task.id}
                    task={task}
                    orgSlug={orgSlug}
                    isSelected={selectedTasks?.has(task.id)}
                    onSelect={onSelectTask}
                    onStatusChange={onTaskStatusChange}
                  />
                ))}
              </div>
            </>
          </CardContent>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}
