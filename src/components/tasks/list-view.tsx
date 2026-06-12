"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { TaskWithRelations } from "@/lib/types/tasks";
import { TaskCard } from "./task-card";
import { CheckSquare } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { useOrgConfig } from "@/contexts/org-config-context";

interface ListViewProps {
  tasks: TaskWithRelations[];
  orgSlug: string;
  onStatusChange?: (taskId: string, status: string) => void;
  onDelete?: (taskId: string) => void;
  selectedTaskIds?: Set<string>;
  onToggleSelect?: (taskId: string) => void;
  onToggleSelectAll?: (taskIds: string[], selected: boolean) => void;
}

export function ListView({
  tasks,
  orgSlug,
  onStatusChange,
  onDelete,
  selectedTaskIds,
  onToggleSelect,
  onToggleSelectAll,
}: ListViewProps) {
  const { singular, plural } = useOrgConfig();
  const selectionEnabled = !!onToggleSelect;
  const allSelected =
    selectionEnabled &&
    tasks.length > 0 &&
    tasks.every((t) => selectedTaskIds?.has(t.id));
  if (tasks.length === 0) {
    return (
      <Card>
        <CardContent>
          <EmptyState
            icon={CheckSquare}
            title={`No ${plural("Tasks").toLowerCase()} found`}
            description={`Try adjusting your filters or create a new ${singular(
              "Tasks",
            ).toLowerCase()} to get started.`}
          />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="overflow-hidden">
      {/* Header - hidden on mobile */}
      <CardHeader className="py-3 px-4 border-b hidden md:block">
        <div className="flex items-center gap-4 text-xs font-medium text-muted-foreground uppercase tracking-wide">
          {selectionEnabled && (
            <div className="w-4 shrink-0">
              <input
                type="checkbox"
                checked={allSelected}
                onChange={(e) =>
                  onToggleSelectAll?.(
                    tasks.map((t) => t.id),
                    e.target.checked,
                  )
                }
                className="h-4 w-4 rounded border-input accent-primary cursor-pointer"
              />
            </div>
          )}
          <span className="w-12">Priority</span>
          <span className="flex-1">Task</span>
          <span className="w-24">Status</span>
          <span className="w-24">Team</span>
          <span className="w-32">Key Result</span>
          <span className="w-20">Due</span>
          <span className="w-16">Est.</span>
          <span className="w-16">Pts</span>
          <span className="w-8 text-center">Owner</span>
          {onDelete && <span className="w-8"></span>}
        </div>
      </CardHeader>
      <CardContent className="p-0">
        {tasks.map((task) => (
          <TaskCard
            key={task.id}
            task={task}
            variant="list"
            orgSlug={orgSlug}
            onStatusChange={onStatusChange}
            onDelete={onDelete}
            isSelected={selectedTaskIds?.has(task.id)}
            onToggleSelect={onToggleSelect}
          />
        ))}
      </CardContent>
    </Card>
  );
}
