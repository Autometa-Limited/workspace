"use client";

import { useState } from "react";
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
import { Button } from "@/components/ui/button";
import {
  Person,
  Sprint,
  Team,
  TaskStatus,
  TASK_STATUS_CONFIG,
} from "@/lib/types/tasks";
import {
  X,
  Building2,
  Target,
  Check,
  ChevronsUpDown,
  CalendarDays,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { format } from "date-fns";
import { Calendar } from "@/components/ui/calendar";
import { useOrgConfig } from "@/contexts/org-config-context";

export interface KeyResultOption {
  id: string;
  title: string;
  type: "company" | "team";
  okr_objective: string;
  team_name?: string;
  team_id?: string;
}

export type DateFilter =
  | "all"
  | "overdue"
  | "today"
  | "this-week"
  | "this-month"
  | "no-date";

interface TaskFiltersProps {
  people: Person[];
  sprints: Sprint[];
  teams: Team[];
  keyResults: KeyResultOption[];
  selectedAssignee: string | null;
  selectedStatus: TaskStatus | null;
  selectedSprint: string | null;
  selectedTeam: string | null;
  selectedKeyResult: string | null;
  selectedDate: DateFilter;
  selectedExactDate: string | null;
  // Pipeline stages for the selected team (empty when not team-scoped). When
  // present, the Status filter offers stages instead of raw statuses.
  pipelineStages?: { id: string; name: string }[];
  selectedStage?: string | null;
  onStageChange?: (value: string | null) => void;
  onAssigneeChange: (value: string | null) => void;
  onStatusChange: (value: TaskStatus | null) => void;
  onSprintChange: (value: string | null) => void;
  onTeamChange: (value: string | null) => void;
  onKeyResultChange: (value: string | null) => void;
  onDateChange: (value: DateFilter) => void;
  onExactDateChange: (value: string | null) => void;
  onClearFilters: () => void;
}

export function TaskFilters({
  people,
  sprints,
  teams,
  keyResults,
  selectedAssignee,
  selectedStatus,
  selectedSprint,
  selectedTeam,
  selectedKeyResult,
  selectedDate,
  selectedExactDate,
  pipelineStages = [],
  selectedStage = null,
  onStageChange,
  onAssigneeChange,
  onStatusChange,
  onSprintChange,
  onTeamChange,
  onKeyResultChange,
  onDateChange,
  onExactDateChange,
  onClearFilters,
}: TaskFiltersProps) {
  const { plural, singular, enabled, field } = useOrgConfig();
  const sprintS = singular("Sprints");
  const sprintP = plural("Sprints");
  const tasksP = plural("Tasks");

  const [krFilterOpen, setKrFilterOpen] = useState(false);
  const [sprintFilterOpen, setSprintFilterOpen] = useState(false);
  const hasFilters =
    selectedAssignee ||
    selectedStatus ||
    selectedSprint ||
    selectedTeam ||
    selectedKeyResult ||
    selectedDate !== "all" ||
    selectedExactDate;

  const selectedKR = keyResults.find((kr) => kr.id === selectedKeyResult);

  // If a team is selected, only show that team's KRs — massively reduces scroll
  const visibleKRs = selectedTeam
    ? keyResults.filter((kr) => kr.team_id === selectedTeam || kr.type === "company")
    : keyResults;

  const companyKRs = visibleKRs.filter((kr) => kr.type === "company");
  const teamKRs = visibleKRs.filter((kr) => kr.type === "team");

  // Group team KRs by team name, sorted alphabetically
  const teamKRsByTeam = Object.entries(
    teamKRs.reduce(
      (acc, kr) => {
        const teamName = kr.team_name || "No Team";
        if (!acc[teamName]) acc[teamName] = [];
        acc[teamName].push(kr);
        return acc;
      },
      {} as Record<string, KeyResultOption[]>,
    ),
  ).sort(([a], [b]) => a.localeCompare(b));

  // Group sprints by team
  const sprintsByTeam = sprints.reduce(
    (acc, sprint) => {
      const teamName = sprint.team_name || "No Team";
      if (!acc[teamName]) acc[teamName] = [];
      acc[teamName].push(sprint);
      return acc;
    },
    {} as Record<string, Sprint[]>,
  );
  const selectedSprintObj = sprints.find((s) => s.id === selectedSprint);

  return (
    <div className="flex flex-col gap-2">
    <div className="flex flex-wrap items-center gap-2 sm:gap-3">
      {/* Assignee Filter */}
      <Select
        value={selectedAssignee || "all"}
        onValueChange={(v) => onAssigneeChange(v === "all" ? null : v)}
      >
        <SelectTrigger className="w-[130px] sm:w-[150px] shrink-0">
          <SelectValue placeholder="Assignee" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">
            All {field("Tasks", "Assignee", selectedTeam)}s
          </SelectItem>
          <SelectItem value="unassigned">Unassigned</SelectItem>
          {people.map((person) => (
            <SelectItem key={person.id} value={person.id}>
              {person.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {/* Status Filter — pipeline stages when a team with a pipeline is
          selected, otherwise the universal task statuses. */}
      {pipelineStages.length > 0 && onStageChange ? (
        <Select
          value={selectedStage || "all"}
          onValueChange={(v) => onStageChange(v === "all" ? null : v)}
        >
          <SelectTrigger className="w-[130px] sm:w-[160px] shrink-0">
            <SelectValue placeholder="Stage" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Stages</SelectItem>
            {pipelineStages.map((s) => (
              <SelectItem key={s.id} value={s.id}>
                {s.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : (
        <Select
          value={selectedStatus || "all"}
          onValueChange={(v) =>
            onStatusChange(v === "all" ? null : (v as TaskStatus))
          }
        >
          <SelectTrigger
            className={cn(
              "w-[110px] sm:w-[130px] shrink-0",
              selectedStatus && TASK_STATUS_CONFIG[selectedStatus]?.borderColor,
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
      )}

      {/* Team Filter */}
      <Select
        value={selectedTeam || "all"}
        onValueChange={(v) => onTeamChange(v === "all" ? null : v)}
      >
        <SelectTrigger className="w-[120px] sm:w-[140px] shrink-0">
          <SelectValue placeholder="Team" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All Teams</SelectItem>
          <SelectItem value="no-team">No Team</SelectItem>
          {teams.map((team) => (
            <SelectItem key={team.id} value={team.id}>
              {team.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {/* Sprint Filter (Searchable) — hidden when the Sprints module is off */}
      {enabled("Sprints") && (
      <Popover open={sprintFilterOpen} onOpenChange={setSprintFilterOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            role="combobox"
            aria-expanded={sprintFilterOpen}
            className="w-[130px] sm:w-[160px] shrink-0 justify-between font-normal"
          >
            <span className="truncate">
              {selectedSprint === null
                ? `All ${sprintP}`
                : selectedSprint === "no-sprint"
                  ? `No ${sprintS}`
                  : selectedSprintObj?.name || sprintS}
            </span>
            <ChevronsUpDown className="ml-1 sm:ml-2 h-4 w-4 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          className="w-[calc(100vw-1rem)] max-w-[300px] p-0"
          align="start"
        >
          <Command>
            <CommandInput
              placeholder={`Search ${sprintP.toLowerCase()}...`}
            />
            <CommandList>
              <CommandEmpty>No {sprintS.toLowerCase()} found.</CommandEmpty>
              <CommandItem
                value="__all__"
                onSelect={() => {
                  onSprintChange(null);
                  setSprintFilterOpen(false);
                }}
              >
                <Check
                  className={cn(
                    "mr-2 h-4 w-4",
                    selectedSprint === null ? "opacity-100" : "opacity-0",
                  )}
                />
                All {sprintP}
              </CommandItem>
              <CommandItem
                value="__no_sprint__"
                onSelect={() => {
                  onSprintChange("no-sprint");
                  setSprintFilterOpen(false);
                }}
              >
                <Check
                  className={cn(
                    "mr-2 h-4 w-4",
                    selectedSprint === "no-sprint"
                      ? "opacity-100"
                      : "opacity-0",
                  )}
                />
                No {sprintS}
              </CommandItem>
              {Object.entries(sprintsByTeam).map(([teamName, teamSprints]) => (
                <CommandGroup key={teamName} heading={teamName}>
                  {teamSprints.map((sprint) => (
                    <CommandItem
                      key={sprint.id}
                      value={`${sprint.id}-${sprint.name}-${teamName}`}
                      onSelect={() => {
                        onSprintChange(sprint.id);
                        setSprintFilterOpen(false);
                      }}
                    >
                      <Check
                        className={cn(
                          "mr-2 h-4 w-4 shrink-0",
                          selectedSprint === sprint.id
                            ? "opacity-100"
                            : "opacity-0",
                        )}
                      />
                      <CalendarDays className="mr-2 h-3 w-3 shrink-0 text-muted-foreground" />
                      <span className="truncate">{sprint.name}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              ))}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      )}

      {/* Key Result Filter — tied to the OKRs module (hidden when OKRs off) */}
      {enabled("OKRs") && (
      <Popover open={krFilterOpen} onOpenChange={setKrFilterOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            role="combobox"
            aria-expanded={krFilterOpen}
            className="w-[130px] sm:w-[180px] shrink-0 justify-between font-normal"
          >
            <span className="truncate">
              {selectedKeyResult === null
                ? "All Key Results"
                : selectedKeyResult === "no-kr"
                  ? "No Key Result"
                  : selectedKR?.title || "Key Result"}
            </span>
            <ChevronsUpDown className="ml-1 sm:ml-2 h-4 w-4 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          className="w-[calc(100vw-1rem)] max-w-[350px] p-0"
          align="start"
        >
          <Command>
            <CommandInput placeholder="Search key results..." />
            <CommandList>
              <CommandEmpty>No key result found.</CommandEmpty>
              <CommandItem
                value="__all__"
                onSelect={() => {
                  onKeyResultChange(null);
                  setKrFilterOpen(false);
                }}
              >
                <Check
                  className={cn(
                    "mr-2 h-4 w-4",
                    selectedKeyResult === null ? "opacity-100" : "opacity-0",
                  )}
                />
                All Key Results
              </CommandItem>
              <CommandItem
                value="__no_kr__"
                onSelect={() => {
                  onKeyResultChange("no-kr");
                  setKrFilterOpen(false);
                }}
              >
                <Check
                  className={cn(
                    "mr-2 h-4 w-4",
                    selectedKeyResult === "no-kr" ? "opacity-100" : "opacity-0",
                  )}
                />
                No Key Result
              </CommandItem>
              {companyKRs.length > 0 && (
                <CommandGroup heading="Company KRs">
                  {companyKRs.map((kr) => (
                    <CommandItem
                      key={kr.id}
                      value={`company-${kr.id}-${kr.title}`}
                      onSelect={() => {
                        onKeyResultChange(kr.id);
                        setKrFilterOpen(false);
                      }}
                    >
                      <Check
                        className={cn(
                          "mr-2 h-4 w-4 shrink-0",
                          selectedKeyResult === kr.id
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
              {teamKRsByTeam.map(([teamName, krs]) => (
                <CommandGroup key={teamName} heading={teamName}>
                  {krs.map((kr) => (
                    <CommandItem
                      key={kr.id}
                      value={`team-${kr.id}-${kr.title}-${teamName}`}
                      onSelect={() => {
                        onKeyResultChange(kr.id);
                        setKrFilterOpen(false);
                      }}
                    >
                      <Check
                        className={cn(
                          "mr-2 h-4 w-4 shrink-0",
                          selectedKeyResult === kr.id
                            ? "opacity-100"
                            : "opacity-0",
                        )}
                      />
                      <Target className="mr-2 h-3 w-3 shrink-0 text-muted-foreground" />
                      <span className="truncate">{kr.title}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              ))}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      )}

      {/* Date Filter */}
      <Select
        value={selectedDate}
        onValueChange={(v) => onDateChange(v as DateFilter)}
      >
        <SelectTrigger className="w-[120px] sm:w-[140px] shrink-0">
          <SelectValue placeholder="Due Date" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">Due {tasksP}</SelectItem>
          <SelectItem value="overdue">Overdue</SelectItem>
          <SelectItem value="today">Due Today</SelectItem>
          <SelectItem value="this-week">This Week</SelectItem>
          <SelectItem value="this-month">This Month</SelectItem>
          <SelectItem value="no-date">No Due Date</SelectItem>
        </SelectContent>
      </Select>

      {/* Clear Filters */}
      {hasFilters && (
        <Button
          variant="ghost"
          size="sm"
          onClick={onClearFilters}
          className="h-9 px-2 text-muted-foreground shrink-0"
        >
          <X className="h-4 w-4" />
          <span className="hidden sm:inline ml-1">Clear</span>
        </Button>
      )}
    </div>

    {/* Selected KR badge */}
    {selectedKR && (
      <div className="flex items-center gap-2">
        <span className="text-xs text-muted-foreground">KR:</span>
        <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 border border-primary/20 px-3 py-1 text-xs font-medium text-primary max-w-[500px]">
          <Target className="h-3 w-3 shrink-0" />
          <span className="truncate">
            {selectedKR.team_name && (
              <span className="text-primary/60 mr-1">{selectedKR.team_name} ·</span>
            )}
            {selectedKR.title}
          </span>
          <button
            onClick={() => onKeyResultChange(null)}
            className="ml-1 shrink-0 hover:text-destructive transition-colors"
          >
            <X className="h-3 w-3" />
          </button>
        </span>
      </div>
    )}
    </div>
  );
}
