"use client";

import { ListTodo } from "lucide-react";
import { TaskPicker } from "./task-picker";
import { LinkedTaskItem } from "./linked-task-item";
import type { AssignedTaskOption } from "@/lib/types/standup-tasks";
import type { StandupTaskInputType } from "@/lib/validations/standup-tasks";
import { useOrgConfig } from "@/contexts/org-config-context";

interface LinkedTask {
  task: AssignedTaskOption;
  input: StandupTaskInputType;
}

interface LinkedTasksSectionProps {
  availableTasks: AssignedTaskOption[];
  linkedTasks: LinkedTask[];
  onAddTask: (task: AssignedTaskOption) => void;
  onUpdateTask: (taskId: string, updates: Partial<StandupTaskInputType>) => void;
  onRemoveTask: (taskId: string) => void;
}

export function LinkedTasksSection({
  availableTasks,
  linkedTasks,
  onAddTask,
  onUpdateTask,
  onRemoveTask,
}: LinkedTasksSectionProps) {
  const selectedTaskIds = linkedTasks.map((lt) => lt.task.id);
  const { singular, plural } = useOrgConfig();
  const tP = plural("Tasks");
  const tS = singular("Tasks");

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-medium">
          <ListTodo className="h-4 w-4" />
          Linked {tP}
          {linkedTasks.length > 0 && (
            <span className="text-muted-foreground">({linkedTasks.length})</span>
          )}
        </div>
        <TaskPicker
          tasks={availableTasks}
          selectedTaskIds={selectedTaskIds}
          onSelect={onAddTask}
        />
      </div>

      {linkedTasks.length === 0 ? (
        <p className="text-sm text-muted-foreground text-center py-4 border border-dashed rounded-lg">
          No {tP.toLowerCase()} linked. Click &quot;Add {tS}&quot; to link{" "}
          {tP.toLowerCase()} from your {singular("Sprints").toLowerCase()}.
        </p>
      ) : (
        <div className="space-y-2">
          {linkedTasks.map((linkedTask) => (
            <LinkedTaskItem
              key={linkedTask.task.id}
              task={linkedTask.task}
              taskInput={linkedTask.input}
              onChange={(updates) => onUpdateTask(linkedTask.task.id, updates)}
              onRemove={() => onRemoveTask(linkedTask.task.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
