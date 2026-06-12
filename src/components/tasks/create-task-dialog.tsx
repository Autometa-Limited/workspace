"use client";

import { useState, useTransition, useMemo } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Plus, HelpCircle } from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { toast } from "sonner";
import { createTask } from "@/lib/actions/tasks";
import {
  Person,
  Sprint,
  Team,
  TASK_PRIORITY_CONFIG,
  TASK_STATUS_CONFIG,
  TaskStatus,
} from "@/lib/types/tasks";
import { KeyResultOption } from "./task-filters";
import { KeyResultCombobox } from "@/components/ui/key-result-combobox";
import { usePipeline } from "@/contexts/pipeline-context";
import { useOrgConfig } from "@/contexts/org-config-context";

// Placeholder values for Select (empty string not allowed)
const UNASSIGNED = "__unassigned__";
const NO_SPRINT = "__no_sprint__";
const NO_TEAM = "__no_team__";

interface CreateTaskDialogProps {
  people: Person[];
  sprints: Sprint[];
  teams: Team[];
  keyResults: KeyResultOption[];
  /** If provided, the team is fixed and user cannot change it */
  defaultTeamId?: string;
  /** Called after a task is successfully created so the parent can refresh */
  onTaskCreated?: () => void;
  /** Auto-open dialog on mount (e.g. from OKR page "Create Task" link) */
  autoOpen?: boolean;
  /** Pre-select this key result when dialog opens */
  defaultKeyResultId?: string | null;
  /** Called when dialog is dismissed without creating (e.g. go back to OKR page) */
  onDismiss?: () => void;
}

export function CreateTaskDialog({
  people,
  sprints,
  teams,
  keyResults,
  defaultTeamId,
  onTaskCreated,
  autoOpen = false,
  defaultKeyResultId = null,
  onDismiss,
}: CreateTaskDialogProps) {
  const [open, setOpen] = useState(autoOpen);
  const [isPending, startTransition] = useTransition();
  const { getStatusOptions } = usePipeline();
  const { singular, field } = useOrgConfig();
  const T = singular("Tasks"); // "Task" or org alias

  // Form state
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState<TaskStatus>("backlog");
  const [priority, setPriority] = useState("p2");
  const [teamId, setTeamId] = useState(defaultTeamId || NO_TEAM);
  const [assigneeId, setAssigneeId] = useState(UNASSIGNED);
  const [sprintId, setSprintId] = useState(NO_SPRINT);
  const [keyResultId, setKeyResultId] = useState<string | null>(
    defaultKeyResultId,
  );
  const [dueDate, setDueDate] = useState("");
  const [estimatedHours, setEstimatedHours] = useState("");
  const [storyPoints, setStoryPoints] = useState("");
  const [sprintQuery, setSprintQuery] = useState("");

  // Filter sprints by selected team + search query, with active sprints first
  const filteredSprints = useMemo(() => {
    const effectiveTeamId = teamId !== NO_TEAM ? teamId : null;
    let list = effectiveTeamId
      ? sprints.filter((s) => s.team_id === effectiveTeamId)
      : sprints;
    const q = sprintQuery.trim().toLowerCase();
    if (q) {
      list = list.filter((s) => (s.name || "").toLowerCase().includes(q));
    }
    return [...list].sort((a, b) => {
      const aActive = a.status === "active" ? 0 : 1;
      const bActive = b.status === "active" ? 0 : 1;
      if (aActive !== bActive) return aActive - bActive;
      return 0;
    });
  }, [sprints, teamId, sprintQuery]);

  // Filter key results by selected team
  const filteredKeyResults = useMemo(() => {
    const effectiveTeamId = teamId !== NO_TEAM ? teamId : null;
    if (!effectiveTeamId) return keyResults;
    return keyResults.filter((kr) => {
      // Company KRs are always visible
      if (kr.type === "company") return true;
      // Team KRs only if they match the selected team
      return kr.team_id === effectiveTeamId;
    });
  }, [keyResults, teamId]);

  // Filter people by selected team membership
  const filteredPeople = useMemo(() => {
    // For now, show all people (team filtering of assignees would require additional data)
    // Could be enhanced later to filter by team membership
    return people;
  }, [people]);

  const resetForm = () => {
    setTitle("");
    setDescription("");
    setStatus("backlog");
    setPriority("p2");
    setTeamId(defaultTeamId || NO_TEAM);
    setAssigneeId(UNASSIGNED);
    setSprintId(NO_SPRINT);
    setKeyResultId(null);
    setDueDate("");
    setEstimatedHours("");
  };

  // When team changes, reset sprint and key result if they don't belong to new team
  const handleTeamChange = (newTeamId: string) => {
    setTeamId(newTeamId);

    // Reset sprint if it doesn't belong to the new team
    if (sprintId !== NO_SPRINT) {
      const sprint = sprints.find((s) => s.id === sprintId);
      if (sprint && sprint.team_id !== newTeamId && newTeamId !== NO_TEAM) {
        setSprintId(NO_SPRINT);
      }
    }

    // Reset key result if it's a team KR that doesn't belong to the new team
    if (keyResultId) {
      const kr = keyResults.find((k) => k.id === keyResultId);
      if (
        kr &&
        kr.type === "team" &&
        kr.team_id !== newTeamId &&
        newTeamId !== NO_TEAM
      ) {
        setKeyResultId(null);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!title.trim()) {
      toast.error("Title is required");
      return;
    }

    if (teamId === NO_TEAM) {
      toast.error("Team is required");
      return;
    }

    startTransition(async () => {
      // Determine if it's a company or team KR
      const selectedKR = keyResultId
        ? keyResults.find((kr) => kr.id === keyResultId)
        : undefined;

      const result = await createTask({
        title: title.trim(),
        description: description.trim() || undefined,
        status,
        priority,
        team_id: teamId,
        assignee_id: assigneeId !== UNASSIGNED ? assigneeId : undefined,
        sprint_id: sprintId !== NO_SPRINT ? sprintId : undefined,
        team_kr_id: selectedKR?.type === "team" ? keyResultId : undefined,
        company_kr_id: selectedKR?.type === "company" ? keyResultId : undefined,
        due_date: dueDate || undefined,
        estimated_hours: estimatedHours
          ? parseFloat(estimatedHours)
          : undefined,
        story_points: storyPoints ? parseFloat(storyPoints) : undefined,
      });

      if (!result.success) {
        toast.error("Failed to create task", { description: result.error });
        return;
      }

      toast.success(`${T} created`);
      resetForm();
      setOpen(false);
      onTaskCreated?.();
    });
  };

  // Field labels resolve for the selected team (Default fallback when none).
  const ft = teamId === NO_TEAM ? null : teamId;

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) {
          resetForm();
          onDismiss?.();
        }
      }}
    >
      <DialogTrigger asChild>
        <Button data-testid="create-task-trigger">
          <Plus className="h-4 w-4 mr-2" />
          New {T}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Create {T}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Title */}
          <div>
            <label className="text-sm font-medium">
              {field("Tasks", "Title", ft)} *
            </label>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={`${T} title...`}
              className="mt-1"
              data-testid="task-title-input"
            />
          </div>

          {/* Description */}
          <div>
            <label className="text-sm font-medium">
              {field("Tasks", "Description", ft)}
            </label>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={`${T} description...`}
              rows={3}
              className="mt-1 resize-none"
            />
          </div>

          {/* Team */}
          <div>
            <label className="text-sm font-medium">Team *</label>
            <Select
              value={teamId}
              onValueChange={handleTeamChange}
              disabled={!!defaultTeamId}
            >
              <SelectTrigger className="mt-1">
                <SelectValue placeholder="Select team..." />
              </SelectTrigger>
              <SelectContent>
                {!defaultTeamId && (
                  <SelectItem value={NO_TEAM} disabled>
                    Select a team...
                  </SelectItem>
                )}
                {teams.map((team) => (
                  <SelectItem key={team.id} value={team.id}>
                    {team.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Status & Priority */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-sm font-medium">
                {field("Tasks", "Status", ft)}
              </label>
              <Select
                value={status}
                onValueChange={(v) => setStatus(v as TaskStatus)}
              >
                <SelectTrigger className="mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {getStatusOptions(teamId !== NO_TEAM ? teamId : "").map(
                    (opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ),
                  )}
                </SelectContent>
              </Select>
            </div>

            <div>
              <label className="text-sm font-medium">
                {field("Tasks", "Priority", ft)}
              </label>
              <Select value={priority} onValueChange={setPriority}>
                <SelectTrigger className="mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(TASK_PRIORITY_CONFIG).map(([key, config]) => (
                    <SelectItem key={key} value={key}>
                      {config.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Assignee */}
          <div>
            <label className="text-sm font-medium">
              {field("Tasks", "Assignee", ft)}
            </label>
            <Select value={assigneeId} onValueChange={setAssigneeId}>
              <SelectTrigger className="mt-1">
                <SelectValue
                  placeholder={`Select ${field("Tasks", "Assignee", ft).toLowerCase()}...`}
                />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={UNASSIGNED}>Unassigned</SelectItem>
                {filteredPeople.map((person) => (
                  <SelectItem key={person.id} value={person.id}>
                    {person.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Key Result */}
          <div>
            <label className="text-sm font-medium">Link to Key Result</label>
            <div className="mt-1">
              <KeyResultCombobox
                value={keyResultId}
                onChange={setKeyResultId}
                keyResults={filteredKeyResults}
                placeholder="Select key result..."
              />
            </div>
          </div>

          {/* Sprint & Due Date */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-sm font-medium">Sprint</label>
              <Select
                value={sprintId}
                onValueChange={setSprintId}
                onOpenChange={(open) => {
                  if (!open) setSprintQuery("");
                }}
              >
                <SelectTrigger className="mt-1">
                  <SelectValue placeholder="Select sprint..." />
                </SelectTrigger>
                <SelectContent>
                  <div className="p-1 sticky top-0 bg-popover z-10">
                    <Input
                      value={sprintQuery}
                      onChange={(e) => setSprintQuery(e.target.value)}
                      onKeyDown={(e) => e.stopPropagation()}
                      placeholder="Search sprints..."
                      className="h-8 text-sm"
                    />
                  </div>
                  <SelectItem value={NO_SPRINT}>No Sprint</SelectItem>
                  {filteredSprints.length === 0 ? (
                    <div className="px-2 py-3 text-xs text-muted-foreground text-center">
                      No sprints match
                    </div>
                  ) : (
                    filteredSprints.map((sprint) => (
                      <SelectItem key={sprint.id} value={sprint.id}>
                        {sprint.name}
                        {sprint.status === "active" && (
                          <span className="ml-2 text-[10px] text-green-600 font-medium">
                            ● Active
                          </span>
                        )}
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
            </div>

            <div>
              <label className="text-sm font-medium">Due Date</label>
              <Input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="mt-1"
              />
              {!dueDate && (
                <p className="text-xs text-amber-600 mt-1">
                  Required for overdue notifications
                </p>
              )}
            </div>
          </div>

          {/* Estimates */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-sm font-medium">Estimated Hours</label>
              <Input
                type="number"
                min="0"
                step="0.5"
                value={estimatedHours}
                onChange={(e) => setEstimatedHours(e.target.value)}
                placeholder="e.g., 4"
                className="mt-1"
              />
            </div>
            <div>
              <label className="text-sm font-medium inline-flex items-center gap-1">
                Story Points
                <TooltipProvider delayDuration={150}>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        className="text-muted-foreground/70 hover:text-foreground"
                      >
                        <HelpCircle className="h-3 w-3" />
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="top" className="text-xs">
                      <div className="space-y-0.5">
                        <p className="font-semibold mb-1">Effort scale</p>
                        <p>0.5 — very small (quick fix)</p>
                        <p>1 — small (1 day)</p>
                        <p>2 — medium</p>
                        <p>3 — complex</p>
                        <p>5 — very complex</p>
                      </div>
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              </label>
              <Input
                type="number"
                min="0"
                step="0.5"
                value={storyPoints}
                onChange={(e) => setStoryPoints(e.target.value)}
                placeholder="e.g., 1"
                className="mt-1"
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isPending} data-testid="create-task-submit">
              {isPending ? "Creating..." : `Create ${T}`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
