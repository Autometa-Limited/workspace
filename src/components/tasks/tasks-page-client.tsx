"use client";

import { useState, useMemo, useTransition, useEffect } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TaskFilters, KeyResultOption, DateFilter } from "./task-filters";
import { ListView } from "./list-view";
// Dialogs are user-triggered — keep them off the initial Tasks page chunk.
const CreateTaskDialog = dynamic(
  () => import("./create-task-dialog").then((m) => m.CreateTaskDialog),
  { ssr: false },
);
const ReportBlockerDialog = dynamic(
  () =>
    import("@/components/blockers/report-blocker-dialog").then(
      (m) => m.ReportBlockerDialog,
    ),
  { ssr: false },
);
import {
  TaskWithRelations,
  Person,
  Sprint,
  Team,
  TaskStatus,
  scopeKeyResultsToTeams,
} from "@/lib/types/tasks";
import type { PipelineStage } from "@/lib/types/pipelines";
import { useUser } from "@/contexts/user-context";
import {
  updateTaskStatus,
  deleteTask,
  getTasksPaginated,
  bulkUpdateTasks,
  bulkDeleteTasks,
} from "@/lib/actions/tasks";
// updateTask no longer needed here — bulk ops go through bulkUpdateTasks
import {
  Search,
  Trash2,
  CheckCircle2,
  X,
  Circle,
  Flag,
  UserRound,
  Bot,
  Zap,
  Target,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { TASK_STATUS_CONFIG } from "@/lib/types/tasks";
import {
  PaginationBar,
  getPageSizeOptions,
} from "@/components/ui/pagination-bar";

interface TasksPageClientProps {
  initialTasks: TaskWithRelations[];
  initialTotal: number;
  initialPageSize: number;
  people: Person[];
  sprints: Sprint[];
  teams: Team[];
  keyResults: KeyResultOption[];
  orgSlug: string;
  orgId?: string;
  currentPersonId?: string;
  pipelineStages?: PipelineStage[];
}

export function TasksPageClient({
  initialTasks,
  initialTotal,
  initialPageSize,
  people,
  sprints,
  teams,
  keyResults,
  orgSlug,
  orgId,
  currentPersonId,
  pipelineStages = [],
}: TasksPageClientProps) {
  const { user, isOrgOwner } = useUser();
  const searchParams = useSearchParams();
  const router = useRouter();
  const autoNewTask = searchParams.get("newTask") === "1";
  const defaultKR = searchParams.get("kr");

  // All filters are URL-driven so links are shareable/bookmarkable.
  // assignee uses "name-slug-XXXXXX" format (e.g. "hamza-ahmed-e914e1"):
  //   - human-readable (no raw UUID)
  //   - duplicate-proof (6-char ID prefix makes collisions virtually impossible)
  //   - no full internal ID leak
  const toAssigneeParam = (id: string, name: string): string => {
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    return `${slug}-${id.replace(/-/g, "").slice(0, 6)}`;
  };
  const assigneeParam = searchParams.get("assignee");
  // Members default to their own ID when no URL param; owners see all.
  const defaultAssigneeId = isOrgOwner ? null : (user?.id ?? null);
  const selectedAssignee: string | null = assigneeParam === "unassigned"
    ? "unassigned"
    : assigneeParam
      ? (people.find((p) => p.id.replace(/-/g, "").startsWith(assigneeParam.slice(-6)))?.id ?? null)
      : defaultAssigneeId;

  const selectedStatus = (searchParams.get("status") as TaskStatus | null) ?? null;
  const selectedSprint = searchParams.get("sprint") ?? null;
  const selectedTeam = searchParams.get("team") ?? null;
  // Pipeline stage filter — only meaningful when a single team is selected
  // (stages are per-team). Filters by task.pipeline_stage_id.
  const selectedStage = searchParams.get("stage") ?? null;
  const teamStages = useMemo(() => {
    // Use the selected team, or — when the org has a single team — default to
    // it so single-team orgs get stage filtering without picking a team.
    const teamId =
      selectedTeam && selectedTeam !== "no-team"
        ? selectedTeam
        : teams.length === 1
          ? teams[0].id
          : null;
    return teamId ? pipelineStages.filter((s) => s.team_id === teamId) : [];
  }, [pipelineStages, selectedTeam, teams]);

  // When a person is selected, scope sprints + KRs to their teams.
  // When a team is selected, scope to that team. Team takes priority.
  const selectedPerson = selectedAssignee && selectedAssignee !== "unassigned"
    ? people.find((p) => p.id === selectedAssignee) ?? null
    : null;
  const memberTeamIds = isOrgOwner ? null : (user?.team_ids ?? null);
  const contextualSprints = useMemo(() => {
    if (selectedTeam && selectedTeam !== "no-team") {
      return sprints.filter((s) => s.team_id === selectedTeam);
    }
    const scopeTeamIds = selectedPerson?.team_ids?.length
      ? selectedPerson.team_ids
      : memberTeamIds?.length
        ? memberTeamIds
        : null;
    if (scopeTeamIds) {
      return sprints.filter((s) => !s.team_id || scopeTeamIds.includes(s.team_id));
    }
    return sprints;
  }, [selectedPerson, selectedTeam, sprints, memberTeamIds]);
  const contextualKeyResults = useMemo(() => {
    if (selectedTeam && selectedTeam !== "no-team") {
      return keyResults.filter((kr) => kr.team_id === selectedTeam || !kr.team_id);
    }
    const scopeTeamIds = selectedPerson?.team_ids?.length
      ? selectedPerson.team_ids
      : memberTeamIds?.length
        ? memberTeamIds
        : null;
    if (scopeTeamIds) {
      return keyResults.filter((kr) => !kr.team_id || scopeTeamIds.includes(kr.team_id));
    }
    return keyResults;
  }, [selectedPerson, selectedTeam, keyResults, memberTeamIds]);
  const selectedKeyResult = searchParams.get("kr") ?? null;
  const selectedDate = (searchParams.get("date") as DateFilter) || "all";
  const selectedExactDate = searchParams.get("exactDate") ?? null;
  const searchQuery = searchParams.get("q") ?? "";
  const includeClosedOkr = searchParams.get("closedOkr") === "1";

  // Helper: push updated filter params while preserving unrelated params.
  const setFilter = (key: string, value: string | null) => {
    const params = new URLSearchParams(searchParams.toString());
    if (value && value !== "all") {
      params.set(key, value);
    } else {
      params.delete(key);
    }
    router.replace(`?${params.toString()}`, { scroll: false });
  };

  const [tasks, setTasks] = useState<TaskWithRelations[]>(initialTasks);
  const [total, setTotal] = useState(initialTotal);
  const [pageSize, setPageSize] = useState(initialPageSize);
  const [loadingMore, setLoadingMore] = useState(false);

  // Sync when server re-renders with fresh data (after revalidatePath in
  // server actions). Without this, useState ignores new props after mount.
  useEffect(() => setTasks(initialTasks), [initialTasks]);
  useEffect(() => setTotal(initialTotal), [initialTotal]);
  const [selectedTaskIds, setSelectedTaskIds] = useState<Set<string>>(
    new Set(),
  );
  const [isPending, startTransition] = useTransition();
  const [updatingTaskId, setUpdatingTaskId] = useState<string | null>(null);
  const [sprintConfirmOpen, setSprintConfirmOpen] = useState(false);

  // Blocker dialog state
  const [blockerDialogOpen, setBlockerDialogOpen] = useState(false);
  const [pendingBlockTask, setPendingBlockTask] = useState<{
    id: string;
    title: string;
    status: string;
  } | null>(null);

  const handlePageSizeChange = async (newSize: number) => {
    setPageSize(newSize);
    if (newSize > tasks.length && tasks.length < total) {
      setLoadingMore(true);
      try {
        const result = await getTasksPaginated(newSize, orgId);
        setTasks(result.tasks);
        setTotal(result.total);
      } finally {
        setLoadingMore(false);
      }
    }
  };

  const filteredTasks = useMemo(() => {
    return tasks.filter((task) => {
      // Hide tasks whose KR belongs to a closed/frozen OKR unless toggled
      if (task.okr_hidden && !includeClosedOkr) {
        return false;
      }

      // Search filter
      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        if (!task.title.toLowerCase().includes(query)) {
          return false;
        }
      }

      // Assignee filter
      if (selectedAssignee) {
        if (selectedAssignee === "unassigned") {
          if (task.assignee_id) return false;
        } else {
          if (task.assignee_id !== selectedAssignee) return false;
        }
      }

      // Status filter
      if (selectedStatus && task.status !== selectedStatus) {
        return false;
      }

      // Sprint filter
      if (selectedSprint) {
        if (selectedSprint === "no-sprint") {
          if (task.sprint_id) return false;
        } else {
          if (task.sprint_id !== selectedSprint) return false;
        }
      }

      // Team filter (via task.team_id)
      if (selectedTeam) {
        if (selectedTeam === "no-team") {
          if (task.team_id) return false;
        } else {
          if (task.team_id !== selectedTeam) return false;
        }
      }

      // Pipeline stage filter (team-scoped)
      if (selectedStage && task.pipeline_stage_id !== selectedStage) {
        return false;
      }

      // Key Result filter
      if (selectedKeyResult) {
        if (selectedKeyResult === "no-kr") {
          if (task.team_kr_id || task.company_kr_id) return false;
        } else {
          if (
            task.team_kr_id !== selectedKeyResult &&
            task.company_kr_id !== selectedKeyResult
          )
            return false;
        }
      }

      // Date filter
      if (selectedDate !== "all") {
        const today = new Date().toISOString().split("T")[0];
        const dueDate = task.due_date as string | null;
        if (selectedDate === "no-date") {
          if (dueDate) return false;
        } else if (!dueDate) {
          return false;
        } else if (selectedDate === "overdue") {
          if (dueDate >= today) return false;
        } else if (selectedDate === "today") {
          if (dueDate !== today) return false;
        } else if (selectedDate === "this-week") {
          const d = new Date(today + "T00:00:00");
          const day = d.getDay();
          const weekStart = new Date(d);
          weekStart.setDate(d.getDate() - (day === 0 ? 6 : day - 1));
          const weekEnd = new Date(weekStart);
          weekEnd.setDate(weekStart.getDate() + 6);
          if (
            dueDate < weekStart.toISOString().split("T")[0] ||
            dueDate > weekEnd.toISOString().split("T")[0]
          )
            return false;
        } else if (selectedDate === "this-month") {
          const month = today.slice(0, 7);
          if (!dueDate.startsWith(month)) return false;
        }
      }

      // Exact date filter — match by due date (same field as the "Due Tasks"
      // presets next to it). Task.due_date is a "YYYY-MM-DD" date string.
      if (selectedExactDate) {
        const dueDate = (task.due_date as string | null)?.split("T")[0];
        if (dueDate !== selectedExactDate) return false;
      }

      return true;
    });
  }, [
    tasks,
    searchQuery,
    selectedAssignee,
    selectedStatus,
    selectedSprint,
    selectedTeam,
    selectedStage,
    selectedKeyResult,
    selectedDate,
    selectedExactDate,
    includeClosedOkr,
  ]);

  // Show selected rows first. Even if a filter would now exclude them (e.g. a
  // bulk change removed them from the current assignee filter), keep them
  // pinned so the user doesn't lose sight of their selection.
  const displayTasks = useMemo(() => {
    if (selectedTaskIds.size === 0) return filteredTasks;

    const filteredIds = new Set(filteredTasks.map((t) => t.id));
    const selectedFromFiltered: typeof filteredTasks = [];
    const rest: typeof filteredTasks = [];
    for (const t of filteredTasks) {
      if (selectedTaskIds.has(t.id)) selectedFromFiltered.push(t);
      else rest.push(t);
    }

    // Selected tasks that the current filter would drop — pin them too.
    const selectedDropped = tasks.filter(
      (t) => selectedTaskIds.has(t.id) && !filteredIds.has(t.id),
    );

    return [...selectedDropped, ...selectedFromFiltered, ...rest];
  }, [tasks, filteredTasks, selectedTaskIds]);

  // Key Results offered in the bulk-assign toolbar, scoped to the SELECTED
  // tasks' teams. The full keyResults list spans every team (loaded that way so
  // the filter dropdowns stay complete), but assigning e.g. a Finance KR to a
  // Systems task is nonsensical — so only show team KRs for the teams the
  // selected tasks belong to. Company KRs (no team) are always assignable.
  const bulkKeyResults = useMemo(() => {
    const selectedTeamIds = new Set(
      tasks
        .filter((t) => selectedTaskIds.has(t.id))
        .map((t) => t.team_id)
        .filter((id): id is string => Boolean(id)),
    );
    return scopeKeyResultsToTeams(keyResults, selectedTeamIds);
  }, [tasks, selectedTaskIds, keyResults]);

  const closedOkrTaskCount = useMemo(
    () => tasks.filter((t) => t.okr_hidden).length,
    [tasks],
  );

  const handleClearFilters = () => {
    const params = new URLSearchParams(searchParams.toString());
    ["q", "assignee", "status", "sprint", "team", "stage", "kr", "date", "exactDate", "closedOkr"].forEach(
      (k) => params.delete(k),
    );
    router.replace(`?${params.toString()}`, { scroll: false });
  };

  const hasActiveFilters =
    searchQuery ||
    selectedAssignee ||
    selectedStatus ||
    selectedSprint ||
    selectedTeam ||
    selectedStage ||
    selectedKeyResult ||
    selectedDate !== "all" ||
    selectedExactDate;

  // Filters run client-side on the loaded batch. When a filter becomes active
  // and we haven't fetched the full dataset yet, pull it so results are
  // complete instead of silently missing unloaded matches.
  useEffect(() => {
    if (!hasActiveFilters) return;
    if (tasks.length >= total) return;
    if (loadingMore) return;

    let cancelled = false;
    setLoadingMore(true);
    getTasksPaginated(total)
      .then((result) => {
        if (cancelled) return;
        setTasks(result.tasks);
        setTotal(result.total);
      })
      .finally(() => {
        // Always clear the loading flag, even if the effect was cancelled —
        // otherwise a fast filter toggle would strand the "Loading…" state.
        setLoadingMore(false);
      });
    return () => {
      cancelled = true;
    };
    // Only trigger on transition into a filtered state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasActiveFilters]);

  // Whenever the dataset we're paginating over shifts to a smaller range,
  // snap page size to the smallest available option. Stops the bar from
  // sitting on "50" when only a handful of filtered results exist.
  const paginationTotalForEffect = hasActiveFilters
    ? filteredTasks.length
    : total;
  useEffect(() => {
    const opts = getPageSizeOptions(paginationTotalForEffect);
    if (opts.length === 0) return;
    if (!opts.includes(pageSize) || pageSize > paginationTotalForEffect) {
      setPageSize(opts[0]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paginationTotalForEffect]);

  const handleStatusChange = async (taskId: string, newStatus: string) => {
    // Intercept "blocked" status - show blocker dialog instead
    if (newStatus === "blocked") {
      const task = tasks.find((t) => t.id === taskId);
      if (task) {
        setPendingBlockTask({
          id: task.id,
          title: task.title,
          status: task.status,
        });
        setBlockerDialogOpen(true);
      }
      return;
    }

    setUpdatingTaskId(taskId);
    startTransition(async () => {
      const result = await updateTaskStatus(taskId, { status: newStatus });
      if (!result.success) {
        toast.error("Failed to update task", {
          description: result.error,
        });
      } else {
        toast.success("Task updated");
      }
      setUpdatingTaskId(null);
    });
  };

  const handleDelete = async (taskId: string) => {
    startTransition(async () => {
      const result = await deleteTask(taskId);
      if (!result.success) {
        toast.error("Failed to delete task", { description: result.error });
      } else {
        toast.success("Task deleted");
      }
    });
  };

  const handleBlockerDialogCancel = () => {
    setPendingBlockTask(null);
    setBlockerDialogOpen(false);
  };

  const handleBlockerDialogSuccess = () => {
    setPendingBlockTask(null);
    setBlockerDialogOpen(false);
  };

  // ───── Bulk selection ─────
  // Listen for agent requesting to clear selection
  useEffect(() => {
    const handler = () => clearSelection();
    window.addEventListener("agent:clear-selection", handler);
    return () => window.removeEventListener("agent:clear-selection", handler);
  }, []);

  // Show/hide agent trigger in header based on selection
  useEffect(() => {
    if (selectedTaskIds.size > 0) {
      window.dispatchEvent(new Event("agent:hide-trigger"));
    } else {
      window.dispatchEvent(new Event("agent:show-trigger"));
    }
  }, [selectedTaskIds.size]);

  const handleToggleSelect = (taskId: string) => {
    setSelectedTaskIds((prev) => {
      const next = new Set(prev);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });
  };

  const handleToggleSelectAll = (taskIds: string[], selected: boolean) => {
    setSelectedTaskIds((prev) => {
      const next = new Set(prev);
      if (selected) taskIds.forEach((id) => next.add(id));
      else taskIds.forEach((id) => next.delete(id));
      return next;
    });
  };

  const clearSelection = () => setSelectedTaskIds(new Set());

  const handleBulkDelete = () => {
    if (selectedTaskIds.size === 0) return;
    if (
      !confirm(`Delete ${selectedTaskIds.size} task(s)? This cannot be undone.`)
    )
      return;
    const ids = Array.from(selectedTaskIds);
    startTransition(async () => {
      const result = await bulkDeleteTasks(ids);
      if (!result.success) {
        toast.error(result.error || "Failed to delete tasks");
        return;
      }
      toast.success(`${ids.length} task(s) deleted`);
      setTasks((prev) => prev.filter((t) => !selectedTaskIds.has(t.id)));
      setTotal((prev) => Math.max(0, prev - ids.length));
      clearSelection();
    });
  };

  // Warn when a bulk change would remove the selected rows from the
  // currently-filtered view — otherwise they appear to "vanish" mid-edit.
  const confirmFilterDrop = (
    field: "status" | "assignee_id",
    newValue: string | null,
  ): boolean => {
    let filterValue: string | null = null;
    if (field === "status") filterValue = selectedStatus;
    if (field === "assignee_id") {
      filterValue = selectedAssignee === "unassigned" ? null : selectedAssignee;
    }
    if (!filterValue) return true;
    if (filterValue === newValue) return true;
    return confirm(
      "The selected task(s) won't match your current filter after this change. Proceed?",
    );
  };

  const handleBulkStatusChange = (newStatus: string) => {
    if (selectedTaskIds.size === 0) return;
    if (!confirmFilterDrop("status", newStatus)) return;
    const ids = Array.from(selectedTaskIds);
    startTransition(async () => {
      const result = await bulkUpdateTasks(ids, { status: newStatus });
      if (!result.success) {
        toast.error(result.error || "Failed to update tasks");
        return;
      }
      toast.success(`${ids.length} task(s) updated`);
      setTasks((prev) =>
        prev.map((t) =>
          selectedTaskIds.has(t.id)
            ? { ...t, status: newStatus as TaskStatus }
            : t,
        ),
      );
    });
  };

  const handleBulkPriorityChange = (priority: string) => {
    if (selectedTaskIds.size === 0) return;
    const ids = Array.from(selectedTaskIds);
    startTransition(async () => {
      const result = await bulkUpdateTasks(ids, { priority });
      if (!result.success) {
        toast.error(result.error || "Failed to update tasks");
        return;
      }
      toast.success(`Priority set to ${priority.toUpperCase()}`);
      setTasks((prev) =>
        prev.map((t) =>
          selectedTaskIds.has(t.id)
            ? { ...t, priority: priority as TaskWithRelations["priority"] }
            : t,
        ),
      );
    });
  };

  const handleBulkAssign = (
    assigneeId: string | null,
    assigneeName: string,
  ) => {
    if (selectedTaskIds.size === 0) return;
    if (!confirmFilterDrop("assignee_id", assigneeId)) return;
    const ids = Array.from(selectedTaskIds);
    startTransition(async () => {
      const result = await bulkUpdateTasks(ids, { assignee_id: assigneeId });
      if (!result.success) {
        toast.error(result.error || "Failed to assign tasks");
        return;
      }
      toast.success(`Assigned to ${assigneeName}`);
      setTasks((prev) =>
        prev.map((t) => {
          if (!selectedTaskIds.has(t.id)) return t;
          const newAssignee = assigneeId
            ? people.find((p) => p.id === assigneeId) || null
            : null;
          return {
            ...t,
            assignee_id: assigneeId,
            assignee: newAssignee,
          } as TaskWithRelations;
        }),
      );
    });
  };

  const handleBulkMoveToActiveSprint = () => {
    if (selectedTaskIds.size === 0) return;

    // Group selected tasks by team_id
    const selected = tasks.filter((t) => selectedTaskIds.has(t.id));
    const teamGroups = new Map<string, string[]>();
    for (const t of selected) {
      if (!t.team_id) continue;
      const arr = teamGroups.get(t.team_id) || [];
      arr.push(t.id);
      teamGroups.set(t.team_id, arr);
    }

    // Find each team's active sprint
    const teamSprintMap = new Map<string, string>();
    const teamsWithoutActive = new Set<string>();
    for (const [teamId] of teamGroups) {
      const active = sprints.find(
        (s) => s.team_id === teamId && s.status === "active",
      );
      if (active) {
        teamSprintMap.set(teamId, active.id);
      } else {
        const name = teams.find((t) => t.id === teamId)?.name || "Unknown";
        teamsWithoutActive.add(name);
      }
    }

    if (teamSprintMap.size === 0) {
      toast.error("No active sprint found", {
        description:
          "Selected tasks' teams don't have any active sprint running.",
      });
      setSprintConfirmOpen(false);
      return;
    }

    startTransition(async () => {
      let totalMoved = 0;
      for (const [teamId, taskIds] of teamGroups) {
        const sprintId = teamSprintMap.get(teamId);
        if (!sprintId) continue;
        const result = await bulkUpdateTasks(taskIds, { sprint_id: sprintId });
        if (result.success) totalMoved += taskIds.length;
      }

      if (totalMoved > 0) {
        toast.success(
          `Moved ${totalMoved} task${totalMoved > 1 ? "s" : ""} to active sprint`,
        );
        setTasks((prev) =>
          prev.map((t) => {
            if (!selectedTaskIds.has(t.id)) return t;
            const sprintId = teamSprintMap.get(t.team_id || "");
            if (!sprintId) return t;
            const sprint = sprints.find((s) => s.id === sprintId);
            return {
              ...t,
              sprint_id: sprintId,
              sprint: sprint ? { id: sprint.id, name: sprint.name } : null,
            } as TaskWithRelations;
          }),
        );
      }

      if (teamsWithoutActive.size > 0) {
        toast.warning(
          `No active sprint for: ${Array.from(teamsWithoutActive).join(", ")}`,
        );
      }

      setSprintConfirmOpen(false);
    });
  };

  const handleBulkKeyResultChange = (kr: KeyResultOption | null) => {
    if (selectedTaskIds.size === 0) return;
    const ids = Array.from(selectedTaskIds);
    const patch: {
      team_kr_id?: string | null;
      company_kr_id?: string | null;
    } = kr
      ? kr.type === "company"
        ? { company_kr_id: kr.id, team_kr_id: null }
        : { team_kr_id: kr.id, company_kr_id: null }
      : { team_kr_id: null, company_kr_id: null };

    startTransition(async () => {
      const result = await bulkUpdateTasks(ids, patch);
      if (!result.success) {
        toast.error(result.error || "Failed to update key result");
        return;
      }
      toast.success(
        kr
          ? `Linked to ${kr.type === "company" ? "Company" : "Team"} KR: ${kr.title}`
          : "Key result cleared",
      );
      setTasks((prev) =>
        prev.map((t) => {
          if (!selectedTaskIds.has(t.id)) return t;
          return {
            ...t,
            team_kr_id: patch.team_kr_id ?? null,
            company_kr_id: patch.company_kr_id ?? null,
            team_kr:
              kr?.type === "team"
                ? {
                    id: kr.id,
                    title: kr.title,
                    okr_objective: kr.okr_objective,
                  }
                : null,
            company_kr:
              kr?.type === "company"
                ? {
                    id: kr.id,
                    title: kr.title,
                    okr_objective: kr.okr_objective,
                  }
                : null,
          } as TaskWithRelations;
        }),
      );
    });
  };

  return (
    <div className="space-y-4">
      {/* Top Row: Search + View Toggle + Create */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1 sm:flex-none sm:w-64">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search tasks..."
            value={searchQuery}
            onChange={(e) => setFilter("q", e.target.value || null)}
            className="pl-9"
          />
        </div>

        <CreateTaskDialog
          people={people}
          sprints={contextualSprints}
          teams={teams}
          keyResults={contextualKeyResults}
          autoOpen={autoNewTask}
          defaultKeyResultId={defaultKR}
          onDismiss={autoNewTask ? () => router.back() : undefined}
          onTaskCreated={async () => {
            const result = await getTasksPaginated(
              Math.max(tasks.length, pageSize),
            );
            setTasks(result.tasks);
            setTotal(result.total);
          }}
        />
      </div>

      {/* Filters Row - Horizontally scrollable on mobile */}
      <div className="overflow-x-auto -mx-4 px-4 md:mx-0 md:px-0 md:overflow-visible pb-2 md:pb-0 scrollbar-thin">
        <TaskFilters
          people={people}
          sprints={contextualSprints}
          teams={teams}
          keyResults={contextualKeyResults}
          selectedAssignee={selectedAssignee}
          selectedStatus={selectedStatus}
          selectedSprint={selectedSprint}
          selectedTeam={selectedTeam}
          selectedKeyResult={selectedKeyResult}
          pipelineStages={teamStages}
          selectedStage={selectedStage}
          onStageChange={(v) => setFilter("stage", v)}
          onAssigneeChange={(v) => {
            if (!v || v === "unassigned") { setFilter("assignee", v === "unassigned" ? "unassigned" : null); return; }
            const person = people.find((p) => p.id === v);
            setFilter("assignee", person ? toAssigneeParam(person.id, person.name) : null);
          }}
          onStatusChange={(v) => setFilter("status", v)}
          onSprintChange={(v) => setFilter("sprint", v)}
          onTeamChange={(v) => {
            // Stage filter is team-specific — clear it when the team changes.
            const params = new URLSearchParams(searchParams.toString());
            if (v && v !== "all") params.set("team", v);
            else params.delete("team");
            params.delete("stage");
            router.replace(`?${params.toString()}`, { scroll: false });
          }}
          onKeyResultChange={(v) => setFilter("kr", v)}
          selectedDate={selectedDate}
          selectedExactDate={selectedExactDate}
          onDateChange={(v) => {
            const params = new URLSearchParams(searchParams.toString());
            if (v && v !== "all") { params.set("date", v); params.delete("exactDate"); }
            else { params.delete("date"); }
            router.replace(`?${params.toString()}`, { scroll: false });
          }}
          onExactDateChange={(v) => {
            const params = new URLSearchParams(searchParams.toString());
            if (v) { params.set("exactDate", v); params.delete("date"); }
            else { params.delete("exactDate"); }
            router.replace(`?${params.toString()}`, { scroll: false });
          }}
          onClearFilters={handleClearFilters}
        />
      </div>

      {/* Task Count + Closed OKR toggle */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="text-sm text-muted-foreground">
          {filteredTasks.length} task{filteredTasks.length !== 1 ? "s" : ""}
          {hasActiveFilters ? (
            <span>
              {" "}
              (filtered from {tasks.length} of {total})
            </span>
          ) : (
            <span> out of {total}</span>
          )}
        </div>
        {closedOkrTaskCount > 0 && (
          <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeClosedOkr}
              onChange={(e) => setFilter("closedOkr", e.target.checked ? "1" : null)}
              className="h-3.5 w-3.5 rounded border-input accent-primary"
            />
            Include closed/frozen OKR tasks ({closedOkrTaskCount})
          </label>
        )}
      </div>

      {/* Bulk Selection Action Bar */}
      {selectedTaskIds.size > 0 && (
        <div className="flex flex-wrap items-center gap-1 p-2 sm:p-3 bg-foreground text-background rounded-lg">
          <span className="text-sm font-semibold mr-3">
            {selectedTaskIds.size} selected
          </span>
          <span className="hidden sm:block h-4 w-px bg-background/20 mx-1" />

          <Button
            size="sm"
            variant="ghost"
            className="h-8 text-sm text-background hover:bg-background/10 hover:text-background"
            disabled={isPending}
            onClick={() => handleBulkStatusChange("done")}
          >
            <CheckCircle2 className="h-4 w-4 mr-1.5" />
            Mark Done
          </Button>

          <Button
            size="sm"
            variant="ghost"
            className="h-8 text-sm text-background hover:bg-background/10 hover:text-background"
            disabled={isPending}
            onClick={() => handleBulkStatusChange("in_progress")}
          >
            <Circle className="h-4 w-4 mr-1.5" />
            In Progress
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                size="sm"
                variant="ghost"
                className="h-8 text-sm text-background hover:bg-background/10 hover:text-background"
                disabled={isPending}
              >
                <Flag className="h-4 w-4 mr-1.5" />
                Set Priority
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {(["p0", "p1", "p2", "p3"] as const).map((p) => (
                <DropdownMenuItem
                  key={p}
                  onClick={() => handleBulkPriorityChange(p)}
                >
                  {p.toUpperCase()}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                size="sm"
                variant="ghost"
                className="h-8 text-sm text-background hover:bg-background/10 hover:text-background"
                disabled={isPending}
              >
                <UserRound className="h-4 w-4 mr-1.5" />
                Assign
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="start"
              className="max-h-64 overflow-y-auto"
            >
              <DropdownMenuItem
                onClick={() => handleBulkAssign(null, "Unassigned")}
                className="text-muted-foreground"
              >
                Unassigned
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {people.map((p) => (
                <DropdownMenuItem
                  key={p.id}
                  onClick={() => handleBulkAssign(p.id, p.name)}
                >
                  {p.name}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          <Button
            size="sm"
            variant="ghost"
            className="h-8 text-sm text-background hover:bg-background/10 hover:text-background"
            disabled={isPending}
            onClick={() => setSprintConfirmOpen(true)}
          >
            <Zap className="h-4 w-4 mr-1.5" />
            Active Sprint
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                size="sm"
                variant="ghost"
                className="h-8 text-sm text-background hover:bg-background/10 hover:text-background"
                disabled={isPending}
              >
                <Target className="h-4 w-4 mr-1.5" />
                Key Result
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="start"
              className="max-h-80 w-80 overflow-y-auto"
            >
              <DropdownMenuItem
                onClick={() => handleBulkKeyResultChange(null)}
                className="text-muted-foreground"
              >
                No Key Result
              </DropdownMenuItem>
              {bulkKeyResults.filter((k) => k.type === "company").length > 0 && (
                <>
                  <DropdownMenuSeparator />
                  <div className="px-2 py-1 text-xs font-medium text-muted-foreground uppercase tracking-wide">
                    Company KRs
                  </div>
                  {bulkKeyResults
                    .filter((k) => k.type === "company")
                    .map((kr) => (
                      <DropdownMenuItem
                        key={kr.id}
                        onClick={() => handleBulkKeyResultChange(kr)}
                        className="flex flex-col items-start gap-0.5"
                      >
                        <span className="font-medium truncate w-full">
                          {kr.title}
                        </span>
                        <span className="text-xs text-muted-foreground truncate w-full">
                          {kr.okr_objective}
                        </span>
                      </DropdownMenuItem>
                    ))}
                </>
              )}
              {bulkKeyResults.filter((k) => k.type === "team").length > 0 && (
                <>
                  <DropdownMenuSeparator />
                  <div className="px-2 py-1 text-xs font-medium text-muted-foreground uppercase tracking-wide">
                    Team KRs
                  </div>
                  {bulkKeyResults
                    .filter((k) => k.type === "team")
                    .map((kr) => (
                      <DropdownMenuItem
                        key={kr.id}
                        onClick={() => handleBulkKeyResultChange(kr)}
                        className="flex flex-col items-start gap-0.5"
                      >
                        <span className="font-medium truncate w-full">
                          {kr.title}
                        </span>
                        <span className="text-xs text-muted-foreground truncate w-full">
                          {kr.team_name ? `${kr.team_name} · ` : ""}
                          {kr.okr_objective}
                        </span>
                      </DropdownMenuItem>
                    ))}
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>

          <Button
            size="sm"
            variant="ghost"
            className="h-8 text-sm text-background hover:bg-background/10 hover:text-background"
            disabled={isPending}
            onClick={handleBulkDelete}
          >
            <Trash2 className="h-4 w-4 mr-1.5" />
            Delete
          </Button>

          <Button
            size="sm"
            variant="ghost"
            className="h-8 text-sm text-background hover:bg-background/10 hover:text-background"
            onClick={() => {
              const selected = displayTasks.filter((t) =>
                selectedTaskIds.has(t.id),
              );
              window.dispatchEvent(
                new CustomEvent("agent:ask-about-tasks", {
                  detail: {
                    tasks: selected.map((t) => ({ id: t.id, title: t.title })),
                  },
                }),
              );
            }}
          >
            <Bot className="h-4 w-4 mr-1.5" />
            Ask Agent
          </Button>

          <Button
            size="sm"
            variant="ghost"
            className="h-8 w-8 p-0 ml-auto text-background hover:bg-background/10 hover:text-background"
            onClick={clearSelection}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      )}

      {/* View */}
      {(() => {
        // When filters are active, paginate over the filtered set. Otherwise
        // paginate over the full server total.
        const paginationTotal = hasActiveFilters ? filteredTasks.length : total;
        const opts = getPageSizeOptions(paginationTotal);
        const effective = opts.includes(pageSize)
          ? pageSize
          : opts[0] || pageSize;
        return (
          <>
            <ListView
              tasks={displayTasks.slice(0, effective)}
              orgSlug={orgSlug}
              onStatusChange={handleStatusChange}
              onDelete={handleDelete}
              selectedTaskIds={selectedTaskIds}
              onToggleSelect={handleToggleSelect}
              onToggleSelectAll={handleToggleSelectAll}
            />
            {loadingMore && (
              <p className="text-xs text-muted-foreground text-center py-2">
                Loading more tasks…
              </p>
            )}
            {filteredTasks.length > 0 && (
              <PaginationBar
                total={paginationTotal}
                pageSize={effective}
                onChange={handlePageSizeChange}
                label="tasks"
              />
            )}
          </>
        );
      })()}

      {/* Blocker Dialog - shown when changing task status to blocked */}
      <ReportBlockerDialog
        open={blockerDialogOpen}
        onOpenChange={setBlockerDialogOpen}
        teams={teams}
        preSelectedTask={pendingBlockTask || undefined}
        onCancel={handleBlockerDialogCancel}
        onSuccess={handleBlockerDialogSuccess}
      />

      {/* Active Sprint confirmation */}
      <Dialog open={sprintConfirmOpen} onOpenChange={setSprintConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Zap className="h-5 w-5 text-amber-500" />
              Move to Active Sprint?
            </DialogTitle>
            <DialogDescription>
              Do you want to add these {selectedTaskIds.size} task
              {selectedTaskIds.size > 1 ? "s" : ""} to their team&apos;s active
              sprint?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setSprintConfirmOpen(false)}
              disabled={isPending}
            >
              Cancel
            </Button>
            <Button onClick={handleBulkMoveToActiveSprint} disabled={isPending}>
              {isPending ? "Moving..." : "Yes, Move"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
