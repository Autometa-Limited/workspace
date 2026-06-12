"use client";

import { useState } from "react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { SprintWithTasks } from "@/lib/types/sprints";
import { TaskWithRelations, TaskStatus } from "@/lib/types/tasks";
import { SprintSectionHeader } from "./sprint-section-header";
import { TaskListRow } from "./task-list-row";
import { useOrgConfig } from "@/contexts/org-config-context";

interface SprintSectionProps {
  sprint: SprintWithTasks;
  isActive: boolean;
  orgSlug: string;
  selectedTasks?: Set<string>;
  onSelectTask?: (taskId: string, selected: boolean) => void;
  onSelectAllTasks?: (taskIds: string[], selected: boolean) => void;
  onStartSprint?: () => void;
  onCompleteSprint?: () => void;
  onTaskStatusChange?: (taskId: string, status: TaskStatus) => void;
}

export function SprintSection({
  sprint,
  isActive,
  orgSlug,
  selectedTasks,
  onSelectTask,
  onSelectAllTasks,
  onStartSprint,
  onCompleteSprint,
  onTaskStatusChange,
}: SprintSectionProps) {
  const { singular, plural } = useOrgConfig();
  const [isOpen, setIsOpen] = useState(isActive);

  const tasks = sprint.tasks as TaskWithRelations[];
  const taskIds = tasks.map((t) => t.id);
  const selectedCount = taskIds.filter((id) => selectedTasks?.has(id)).length;
  const allSelected = tasks.length > 0 && selectedCount === tasks.length;
  const someSelected = selectedCount > 0 && selectedCount < tasks.length;

  const handleSelectAll = (checked: boolean) => {
    onSelectAllTasks?.(taskIds, checked);
  };

  return (
    <Card className="overflow-hidden">
      <Collapsible open={isOpen} onOpenChange={setIsOpen}>
        <CollapsibleTrigger asChild>
          <div>
            <SprintSectionHeader
              sprint={sprint}
              isActive={isActive}
              isOpen={isOpen}
              onStart={onStartSprint}
              onComplete={onCompleteSprint}
            />
          </div>
        </CollapsibleTrigger>

        <CollapsibleContent>
          <CardContent className="p-0 border-t">
            {tasks.length === 0 ? (
              <div className="py-8 text-center text-muted-foreground text-sm">
                No {plural("Tasks").toLowerCase()} in this{" "}
                {singular("Sprints").toLowerCase()}
              </div>
            ) : (
              <>
                {/* Select All Header */}
                {onSelectTask && (
                  <div className="flex items-center gap-3 px-4 py-2 bg-muted/30 border-b text-sm">
                    <Checkbox
                      checked={allSelected}
                      ref={(el) => {
                        if (el) {
                          (el as HTMLButtonElement & { indeterminate: boolean }).indeterminate = someSelected;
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
            )}
          </CardContent>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}
