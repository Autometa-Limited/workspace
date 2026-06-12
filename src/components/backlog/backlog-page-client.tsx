"use client";

import { useState, useMemo, useTransition } from "react";
import {
  Search,
  Plus,
  ArrowRight,
  X,
  Check,
  ChevronsUpDown,
  Building2,
  Target,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SprintWithTasks } from "@/lib/types/sprints";
import {
  TaskWithRelations,
  TaskStatus,
  TaskPriority,
  TASK_STATUS_CONFIG,
  TASK_PRIORITY_CONFIG,
} from "@/lib/types/tasks";
import { SprintSection } from "./sprint-section";
import { BacklogSection } from "./backlog-section";
import { CreateSprintDialog } from "@/components/sprints/create-sprint-dialog";
import { CloseSprintDialog } from "@/components/sprints/close-sprint-dialog";
import { startSprint, moveTasksToSprint } from "@/lib/actions/sprints";
import { useOrgConfig } from "@/contexts/org-config-context";
import { updateTaskStatus } from "@/lib/actions/tasks";
import { toast } from "sonner";
import {
  PaginationBar,
  getPageSizeOptions,
} from "@/components/ui/pagination-bar";

interface KeyResult {
  id: string;
  title: string;
  type: "company" | "team";
  okr_objective: string;
  okr_id: string;
  team_id?: string;
  team_name?: string;
}

interface BacklogPageClientProps {
  activeSprint: SprintWithTasks | null;
  planningSprints: SprintWithTasks[];
  backlogTasks: TaskWithRelations[];
  teams: { id: string; name: string; slug?: string }[];
  keyResults: KeyResult[];
  nextSprintNumber: number;
  orgSlug: string;
  teamSlug?: string;
  teamId?: string;
}

export function BacklogPageClient({
  activeSprint,
  planningSprints,
  backlogTasks,
  teams,
  keyResults,
  nextSprintNumber,
  orgSlug,
  teamSlug,
  teamId,
}: BacklogPageClientProps) {
  const { singular, plural } = useOrgConfig();
  const taskWord = plural("Tasks").toLowerCase();
  // Filter state
  const [searchQuery, setSearchQuery] = useState("");
  const [backlogPageSize, setBacklogPageSize] = useState(10);
  const [statusFilter, setStatusFilter] = useState<TaskStatus | "all">("all");
  const [priorityFilter, setPriorityFilter] = useState<TaskPriority | "all">(
    "all",
  );
  const [assigneeFilter, setAssigneeFilter] = useState<string | "all">("all");
  const [keyResultFilter, setKeyResultFilter] = useState<string | "all">("all");
  const [keyResultFilterOpen, setKeyResultFilterOpen] = useState(false);
  const [teamFilter, setTeamFilter] = useState<string | "all">("all");

  // Selection state
  const [selectedTasks, setSelectedTasks] = useState<Set<string>>(new Set());

  // Other state
  const [isPending, startTransition] = useTransition();
  const [sprintToComplete, setSprintToComplete] =
    useState<SprintWithTasks | null>(null);

  // Get all unique assignees from all tasks
  const allAssignees = useMemo(() => {
    const allTasks = [
      ...((activeSprint?.tasks as TaskWithRelations[]) || []),
      ...planningSprints.flatMap((s) => s.tasks as TaskWithRelations[]),
      ...backlogTasks,
    ];
    const assigneeMap = new Map<string, { id: string; name: string }>();
    allTasks.forEach((task) => {
      if (task.assignee && !assigneeMap.has(task.assignee.id)) {
        assigneeMap.set(task.assignee.id, task.assignee);
      }
    });
    return Array.from(assigneeMap.values()).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
  }, [activeSprint, planningSprints, backlogTasks]);

  // Group key results by type
  const companyKRs = useMemo(
    () => keyResults.filter((kr) => kr.type === "company"),
    [keyResults],
  );
  const teamKRs = useMemo(
    () =>
      keyResults.filter(
        (kr) => kr.type === "team" && (!teamId || kr.team_id === teamId),
      ),
    [keyResults, teamId],
  );
  const selectedKR = useMemo(
    () => keyResults.find((kr) => kr.id === keyResultFilter),
    [keyResults, keyResultFilter],
  );

  // Filter tasks based on all filters
  const filterTasks = (tasks: TaskWithRelations[]): TaskWithRelations[] => {
    return tasks.filter((task) => {
      // Search filter
      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        const matchesTitle = task.title.toLowerCase().includes(query);
        const matchesTags = task.tags?.some((tag) =>
          tag.toLowerCase().includes(query),
        );
        if (!matchesTitle && !matchesTags) {
          return false;
        }
      }

      // Status filter
      if (statusFilter !== "all" && task.status !== statusFilter) {
        return false;
      }

      // Priority filter
      if (priorityFilter !== "all" && task.priority !== priorityFilter) {
        return false;
      }

      // Assignee filter
      if (assigneeFilter !== "all") {
        if (assigneeFilter === "unassigned" && task.assignee_id !== null) {
          return false;
        }
        if (
          assigneeFilter !== "unassigned" &&
          task.assignee_id !== assigneeFilter
        ) {
          return false;
        }
      }

      // Key Result filter
      if (keyResultFilter !== "all") {
        if (keyResultFilter === "unlinked") {
          if (task.company_kr_id !== null || task.team_kr_id !== null) {
            return false;
          }
        } else {
          if (
            task.company_kr_id !== keyResultFilter &&
            task.team_kr_id !== keyResultFilter
          ) {
            return false;
          }
        }
      }

      // Team filter (via task.team_id)
      if (teamFilter !== "all") {
        if (teamFilter === "no_team") {
          if (task.team_id) {
            return false;
          }
        } else {
          if (task.team_id !== teamFilter) {
            return false;
          }
        }
      }

      return true;
    });
  };

  // Filtered sprints with filtered tasks
  const filteredActiveSprint = activeSprint
    ? {
        ...activeSprint,
        tasks: filterTasks(activeSprint.tasks as TaskWithRelations[]),
      }
    : null;

  const filteredPlanningSprints = planningSprints.map((sprint) => ({
    ...sprint,
    tasks: filterTasks(sprint.tasks as TaskWithRelations[]),
  }));

  const filteredBacklogTasks = filterTasks(backlogTasks);

  // Total task count
  const totalTasks =
    (activeSprint?.tasks?.length || 0) +
    planningSprints.reduce((sum, s) => sum + (s.tasks?.length || 0), 0) +
    backlogTasks.length;

  const filteredTotalTasks =
    (filteredActiveSprint?.tasks?.length || 0) +
    filteredPlanningSprints.reduce(
      (sum, s) => sum + (s.tasks?.length || 0),
      0,
    ) +
    filteredBacklogTasks.length;

  const hasFilters =
    searchQuery ||
    statusFilter !== "all" ||
    priorityFilter !== "all" ||
    assigneeFilter !== "all" ||
    keyResultFilter !== "all" ||
    teamFilter !== "all";

  // All available sprints for moving tasks
  const availableSprints = [
    ...(activeSprint ? [activeSprint] : []),
    ...planningSprints,
  ];

  // Selection handlers
  const handleSelectTask = (taskId: string, selected: boolean) => {
    setSelectedTasks((prev) => {
      const next = new Set(prev);
      if (selected) {
        next.add(taskId);
      } else {
        next.delete(taskId);
      }
      return next;
    });
  };

  const handleSelectAllTasks = (taskIds: string[], selected: boolean) => {
    setSelectedTasks((prev) => {
      const next = new Set(prev);
      taskIds.forEach((id) => {
        if (selected) {
          next.add(id);
        } else {
          next.delete(id);
        }
      });
      return next;
    });
  };

  const clearSelection = () => {
    setSelectedTasks(new Set());
  };

  // Move tasks to sprint
  const handleMoveToSprint = async (
    sprintId: string | null,
    sprintName: string,
  ) => {
    const taskIds = Array.from(selectedTasks);
    if (taskIds.length === 0) return;

    startTransition(async () => {
      const result = await moveTasksToSprint(taskIds, sprintId);
      if (!result.success) {
        toast.error(`Failed to move ${taskWord}`, {
          description: result.error,
        });
      } else {
        toast.success(
          `Moved ${result.data.count} ${result.data.count !== 1 ? plural("Tasks").toLowerCase() : singular("Tasks").toLowerCase()} to ${sprintName}`,
        );
        clearSelection();
      }
    });
  };

  // Other handlers
  const handleStartSprint = async (sprintId: string, sprintName: string) => {
    startTransition(async () => {
      const result = await startSprint(sprintId);
      if (!result.success) {
        toast.error(`Failed to start ${singular("Sprints").toLowerCase()}`, {
          description: result.error,
        });
      } else {
        toast.success(`"${sprintName}" is now active`);
      }
    });
  };

  const handleTaskStatusChange = async (taskId: string, status: TaskStatus) => {
    startTransition(async () => {
      const result = await updateTaskStatus(taskId, { status });
      if (!result.success) {
        toast.error("Failed to update task status", {
          description: result.error,
        });
      }
    });
  };

  const clearFilters = () => {
    setSearchQuery("");
    setStatusFilter("all");
    setPriorityFilter("all");
    setAssigneeFilter("all");
    setKeyResultFilter("all");
    setTeamFilter("all");
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-col gap-4">
        {/* Top row: Search and Create Sprint */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          {/* Search */}
          <div className="relative flex-1 sm:flex-none">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search tasks..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 w-full sm:w-64 md:w-80"
            />
          </div>

          {/* Create Sprint */}
          <CreateSprintDialog
            suggestedNumber={nextSprintNumber}
            teamId={teamId}
            trigger={
              <Button className="shrink-0">
                <Plus className="h-4 w-4 mr-2" />
                <span className="hidden sm:inline">New Sprint</span>
                <span className="sm:hidden">Sprint</span>
              </Button>
            }
          />
        </div>

        {/* Filter row - horizontally scrollable on mobile */}
        <div className="flex items-center gap-2 sm:gap-3 overflow-x-auto pb-2 -mx-4 px-4 md:mx-0 md:px-0 md:overflow-visible scrollbar-thin">
          {/* Status Filter */}
          <Select
            value={statusFilter}
            onValueChange={(v) => setStatusFilter(v as TaskStatus | "all")}
          >
            <SelectTrigger
              className={cn(
                "w-[120px] sm:w-[140px] shrink-0",
                statusFilter !== "all" &&
                  TASK_STATUS_CONFIG[statusFilter]?.borderColor,
              )}
            >
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Status</SelectItem>
              {Object.entries(TASK_STATUS_CONFIG).map(([status, config]) => (
                <SelectItem key={status} value={status}>
                  {config.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Priority Filter */}
          <Select
            value={priorityFilter}
            onValueChange={(v) => setPriorityFilter(v as TaskPriority | "all")}
          >
            <SelectTrigger className="w-[120px] sm:w-[140px] shrink-0">
              <SelectValue placeholder="Priority" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Priority</SelectItem>
              {Object.entries(TASK_PRIORITY_CONFIG).map(
                ([priority, config]) => (
                  <SelectItem key={priority} value={priority}>
                    {config.label}
                  </SelectItem>
                ),
              )}
            </SelectContent>
          </Select>

          {/* Assignee Filter */}
          <Select value={assigneeFilter} onValueChange={setAssigneeFilter}>
            <SelectTrigger className="w-[130px] sm:w-[160px] shrink-0">
              <SelectValue placeholder="Assignee" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Assignees</SelectItem>
              <SelectItem value="unassigned">Unassigned</SelectItem>
              {allAssignees.map((person) => (
                <SelectItem key={person.id} value={person.id}>
                  {person.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Team Filter - only show when not scoped to a specific team */}
          {!teamId && (
            <Select value={teamFilter} onValueChange={setTeamFilter}>
              <SelectTrigger className="w-[130px] sm:w-[160px] shrink-0">
                <SelectValue placeholder="Team" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Teams</SelectItem>
                <SelectItem value="no_team">No Team</SelectItem>
                {teams.map((team) => (
                  <SelectItem key={team.id} value={team.id}>
                    {team.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          {/* Key Result Filter (Searchable) */}
          <Popover
            open={keyResultFilterOpen}
            onOpenChange={setKeyResultFilterOpen}
          >
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                role="combobox"
                aria-expanded={keyResultFilterOpen}
                className="w-[140px] sm:w-[200px] shrink-0 justify-between font-normal"
              >
                <span className="truncate">
                  {keyResultFilter === "all"
                    ? "All Key Results"
                    : keyResultFilter === "unlinked"
                      ? "Unlinked"
                      : selectedKR?.title || "Key Result"}
                </span>
                <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[350px] p-0" align="start">
              <Command>
                <CommandInput placeholder="Search key results..." />
                <CommandList>
                  <CommandEmpty>No key result found.</CommandEmpty>
                  <CommandItem
                    value="__all__"
                    onSelect={() => {
                      setKeyResultFilter("all");
                      setKeyResultFilterOpen(false);
                    }}
                  >
                    <Check
                      className={cn(
                        "mr-2 h-4 w-4",
                        keyResultFilter === "all" ? "opacity-100" : "opacity-0",
                      )}
                    />
                    All Key Results
                  </CommandItem>
                  <CommandItem
                    value="__unlinked__"
                    onSelect={() => {
                      setKeyResultFilter("unlinked");
                      setKeyResultFilterOpen(false);
                    }}
                  >
                    <Check
                      className={cn(
                        "mr-2 h-4 w-4",
                        keyResultFilter === "unlinked"
                          ? "opacity-100"
                          : "opacity-0",
                      )}
                    />
                    Unlinked
                  </CommandItem>
                  {companyKRs.length > 0 && (
                    <CommandGroup heading="Company KRs">
                      {companyKRs.map((kr) => (
                        <CommandItem
                          key={kr.id}
                          value={`company-${kr.id}-${kr.title}`}
                          onSelect={() => {
                            setKeyResultFilter(kr.id);
                            setKeyResultFilterOpen(false);
                          }}
                        >
                          <Check
                            className={cn(
                              "mr-2 h-4 w-4 shrink-0",
                              keyResultFilter === kr.id
                                ? "opacity-100"
                                : "opacity-0",
                            )}
                          />
                          <Building2 className="mr-2 h-3 w-3 shrink-0 text-muted-foreground" />
                          <span className="truncate">{kr.title}</span>
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  )}
                  {teamKRs.length > 0 && (
                    <CommandGroup heading="Team KRs">
                      {teamKRs.map((kr) => (
                        <CommandItem
                          key={kr.id}
                          value={`team-${kr.id}-${kr.title}-${kr.team_name || ""}`}
                          onSelect={() => {
                            setKeyResultFilter(kr.id);
                            setKeyResultFilterOpen(false);
                          }}
                        >
                          <Check
                            className={cn(
                              "mr-2 h-4 w-4 shrink-0",
                              keyResultFilter === kr.id
                                ? "opacity-100"
                                : "opacity-0",
                            )}
                          />
                          <Target className="mr-2 h-3 w-3 shrink-0 text-muted-foreground" />
                          <div className="flex flex-col overflow-hidden">
                            <span className="truncate">{kr.title}</span>
                            <span className="text-xs text-muted-foreground truncate">
                              {kr.team_name}
                            </span>
                          </div>
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  )}
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>

          {/* Clear Filters */}
          {hasFilters && (
            <Button
              variant="ghost"
              size="sm"
              onClick={clearFilters}
              className="h-9 px-2 text-muted-foreground shrink-0"
            >
              <X className="h-4 w-4 mr-1" />
              Clear
            </Button>
          )}

          {/* Task Count */}
          <span className="text-sm text-muted-foreground ml-auto shrink-0 whitespace-nowrap">
            {filteredTotalTasks} task{filteredTotalTasks !== 1 ? "s" : ""}
            {hasFilters && filteredTotalTasks !== totalTasks && (
              <span> (filtered from {totalTasks})</span>
            )}
          </span>
        </div>

        {/* Selection Actions Bar */}
        {selectedTasks.size > 0 && (
          <div className="flex flex-wrap items-center gap-2 sm:gap-3 p-2 sm:p-3 bg-muted/50 rounded-lg border">
            <span className="text-sm font-medium">
              {selectedTasks.size} task{selectedTasks.size !== 1 ? "s" : ""}{" "}
              selected
            </span>

            {/* Move to Sprint Dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" disabled={isPending}>
                  <ArrowRight className="h-4 w-4 sm:mr-2" />
                  <span className="hidden sm:inline">Move to Sprint</span>
                  <span className="sm:hidden">Move</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                {availableSprints.length === 0 ? (
                  <DropdownMenuItem disabled>
                    No sprints available
                  </DropdownMenuItem>
                ) : (
                  availableSprints.map((sprint) => (
                    <DropdownMenuItem
                      key={sprint.id}
                      onClick={() =>
                        handleMoveToSprint(
                          sprint.id,
                          sprint.name || `Sprint ${sprint.number}`,
                        )
                      }
                    >
                      {sprint.name || `Sprint ${sprint.number}`}
                      {sprint.status === "active" && (
                        <span className="ml-2 text-xs text-blue-500">
                          (Active)
                        </span>
                      )}
                    </DropdownMenuItem>
                  ))
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => handleMoveToSprint(null, "Backlog")}
                  className="text-muted-foreground"
                >
                  Remove from Sprint
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Clear Selection */}
            <Button
              variant="ghost"
              size="sm"
              onClick={clearSelection}
              className="text-muted-foreground"
            >
              Clear selection
            </Button>
          </div>
        )}
      </div>

      {/* Sprint Sections */}
      <div className="space-y-4">
        {/* Active Sprint */}
        {filteredActiveSprint && (
          <SprintSection
            sprint={filteredActiveSprint}
            isActive={true}
            orgSlug={orgSlug}
            selectedTasks={selectedTasks}
            onSelectTask={handleSelectTask}
            onSelectAllTasks={handleSelectAllTasks}
            onCompleteSprint={() => setSprintToComplete(activeSprint)}
            onTaskStatusChange={handleTaskStatusChange}
          />
        )}

        {/* Planning Sprints */}
        {filteredPlanningSprints.map((sprint) => (
          <SprintSection
            key={sprint.id}
            sprint={sprint}
            isActive={false}
            orgSlug={orgSlug}
            selectedTasks={selectedTasks}
            onSelectTask={handleSelectTask}
            onSelectAllTasks={handleSelectAllTasks}
            onStartSprint={() =>
              handleStartSprint(
                sprint.id,
                sprint.name || `Sprint ${sprint.number}`,
              )
            }
            onTaskStatusChange={handleTaskStatusChange}
          />
        ))}

        {/* Backlog (tasks without sprint) */}
        {(() => {
          const opts = getPageSizeOptions(filteredBacklogTasks.length);
          const effective = opts.includes(backlogPageSize)
            ? backlogPageSize
            : opts[0] || backlogPageSize;
          return (
            <>
              <BacklogSection
                tasks={filteredBacklogTasks.slice(0, effective)}
                orgSlug={orgSlug}
                nextSprintNumber={nextSprintNumber}
                teamId={teamId}
                selectedTasks={selectedTasks}
                onSelectTask={handleSelectTask}
                onSelectAllTasks={handleSelectAllTasks}
                onTaskStatusChange={handleTaskStatusChange}
              />
              <PaginationBar
                total={filteredBacklogTasks.length}
                pageSize={effective}
                onChange={setBacklogPageSize}
                label="tasks"
              />
            </>
          );
        })()}
      </div>

      {/* Close Sprint Dialog */}
      {sprintToComplete && (
        <CloseSprintDialog
          sprint={sprintToComplete}
          open={!!sprintToComplete}
          onOpenChange={(open) => !open && setSprintToComplete(null)}
        />
      )}
    </div>
  );
}
