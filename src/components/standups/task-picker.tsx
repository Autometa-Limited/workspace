"use client";

import { useState } from "react";
import { Check, ChevronsUpDown, ListTodo } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Badge } from "@/components/ui/badge";
import { TASK_STATUS_CONFIG, TASK_PRIORITY_CONFIG } from "@/lib/types/tasks";
import type { AssignedTaskOption } from "@/lib/types/standup-tasks";
import { useOrgConfig } from "@/contexts/org-config-context";

interface TaskPickerProps {
  tasks: AssignedTaskOption[];
  selectedTaskIds: string[];
  onSelect: (task: AssignedTaskOption) => void;
  disabled?: boolean;
}

export function TaskPicker({
  tasks,
  selectedTaskIds,
  onSelect,
  disabled = false,
}: TaskPickerProps) {
  const [open, setOpen] = useState(false);
  const { singular, plural } = useOrgConfig();
  const tP = plural("Tasks");
  const tS = singular("Tasks");

  // Filter out already selected tasks
  const availableTasks = tasks.filter(
    (task) => !selectedTaskIds.includes(task.id),
  );

  // Group by sprint
  const tasksBySprint: Record<string, AssignedTaskOption[]> = {};
  const noSprintTasks: AssignedTaskOption[] = [];

  availableTasks.forEach((task) => {
    if (task.sprint_name) {
      if (!tasksBySprint[task.sprint_name]) {
        tasksBySprint[task.sprint_name] = [];
      }
      tasksBySprint[task.sprint_name].push(task);
    } else {
      noSprintTasks.push(task);
    }
  });

  const handleSelect = (task: AssignedTaskOption) => {
    onSelect(task);
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          role="combobox"
          aria-expanded={open}
          disabled={disabled || availableTasks.length === 0}
          className="gap-2"
        >
          <ListTodo className="h-4 w-4" />
          Add {tS}
          <ChevronsUpDown className="h-3 w-3 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[400px] p-0" align="start">
        <Command>
          <CommandInput placeholder={`Search ${tP.toLowerCase()}...`} />
          <CommandList className="max-h-[300px] overflow-y-auto">
            <CommandEmpty>No {tP.toLowerCase()} found.</CommandEmpty>

            {/* Tasks grouped by sprint */}
            {Object.entries(tasksBySprint).map(([sprintName, sprintTasks]) => (
              <CommandGroup key={sprintName} heading={sprintName}>
                {sprintTasks.map((task) => (
                  <CommandItem
                    key={task.id}
                    value={`${task.id}-${task.title}`}
                    onSelect={() => handleSelect(task)}
                    className="flex items-center gap-2"
                  >
                    <div className="flex flex-col flex-1 overflow-hidden">
                      <span className="truncate font-medium">{task.title}</span>
                      <div className="flex items-center gap-2 mt-1">
                        <Badge
                          variant="outline"
                          className={cn(
                            "text-xs px-1.5 py-0",
                            TASK_STATUS_CONFIG[task.status]?.color,
                          )}
                        >
                          {(TASK_STATUS_CONFIG[(task.status) as keyof typeof TASK_STATUS_CONFIG]?.label ?? task.status)}
                        </Badge>
                        <Badge
                          variant="outline"
                          className={cn(
                            "text-xs px-1.5 py-0",
                            TASK_PRIORITY_CONFIG[task.priority]?.color,
                          )}
                        >
                          {task.priority.toUpperCase()}
                        </Badge>
                      </div>
                    </div>
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}

            {/* Tasks without sprint */}
            {noSprintTasks.length > 0 && (
              <CommandGroup heading={`No ${singular("Sprints")}`}>
                {noSprintTasks.map((task) => (
                  <CommandItem
                    key={task.id}
                    value={`${task.id}-${task.title}`}
                    onSelect={() => handleSelect(task)}
                    className="flex items-center gap-2"
                  >
                    <div className="flex flex-col flex-1 overflow-hidden">
                      <span className="truncate font-medium">{task.title}</span>
                      <div className="flex items-center gap-2 mt-1">
                        <Badge
                          variant="outline"
                          className={cn(
                            "text-xs px-1.5 py-0",
                            TASK_STATUS_CONFIG[task.status]?.color,
                          )}
                        >
                          {(TASK_STATUS_CONFIG[(task.status) as keyof typeof TASK_STATUS_CONFIG]?.label ?? task.status)}
                        </Badge>
                        <Badge
                          variant="outline"
                          className={cn(
                            "text-xs px-1.5 py-0",
                            TASK_PRIORITY_CONFIG[task.priority]?.color,
                          )}
                        >
                          {task.priority.toUpperCase()}
                        </Badge>
                      </div>
                    </div>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
