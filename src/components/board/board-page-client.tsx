"use client";

import {
  useState,
  useMemo,
  useCallback,
  useOptimistic,
  useTransition,
} from "react";
import { SprintWithRelations } from "@/lib/types/sprints";
import { TaskWithRelations, TaskStatus } from "@/lib/types/tasks";
import { EmptyBoardState } from "./empty-board-state";
import { SprintHeader } from "./sprint-header";
import { AssigneeFilterBar } from "./assignee-filter-bar";
import { BoardKanbanView } from "./board-kanban-view";
import { CreateBlockerDialog, BlockerFormData } from "./create-blocker-dialog";
import {
  updateTaskStatus,
  deleteTask,
  moveTaskToStage,
} from "@/lib/actions/tasks";
import { createBlockerForTask } from "@/lib/actions/blockers";
import { toast } from "sonner";
import type { Pipeline, PipelineStage } from "@/lib/types/pipelines";
import { PipelineSettingsDialog } from "./pipeline-settings-dialog";
import { BoardDashboards } from "@/components/dashboard/board-dashboards";
import type { Dashboard } from "@/lib/actions/dashboards";
import { cn } from "@/lib/utils";

interface BoardPageClientProps {
  sprint: SprintWithRelations | null;
  tasks: TaskWithRelations[];
  assignees: { id: string; name: string; avatar_url?: string }[];
  teams: { id: string; name: string }[];
  orgSlug: string;
  teamSlug?: string;
  teamId: string;
  pipelines?: Pipeline[];
  pipelineStages?: PipelineStage[];
  dashboards?: Dashboard[];
}

export function BoardPageClient({
  sprint,
  tasks: initialTasks,
  assignees,
  teams,
  orgSlug,
  teamSlug,
  teamId,
  pipelines = [],
  pipelineStages = [],
  dashboards = [],
}: BoardPageClientProps) {
  // Board vs Dashboards view — dashboards are configured in Settings → Modules
  // and surfaced here, alongside the board.
  const [view, setView] = useState<"board" | "dashboards">("board");
  // Which pipeline's board is being viewed. A team can have several; the
  // tabs below switch between them. Defaults to the first pipeline.
  const [selectedPipelineId, setSelectedPipelineId] = useState<string | null>(
    pipelines[0]?.id ?? null,
  );
  const firstPipelineId = pipelines[0]?.id ?? null;

  // Columns for the active pipeline only.
  const activeStages = useMemo(
    () =>
      pipelineStages
        .filter((s) => s.pipeline_id === selectedPipelineId)
        .sort((a, b) => a.position - b.position),
    [pipelineStages, selectedPipelineId],
  );
  const hasCustomPipeline = activeStages.length > 0;

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedAssignee, setSelectedAssignee] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  // Blocker dialog state
  const [blockerDialogOpen, setBlockerDialogOpen] = useState(false);
  const [pendingBlockTask, setPendingBlockTask] = useState<{
    task: TaskWithRelations;
    previousStatus: string;
  } | null>(null);

  // Optimistic updates for instant UI feedback
  const [optimisticTasks, updateOptimisticTasks] = useOptimistic(
    initialTasks,
    (
      currentTasks,
      { taskId, newStatus }: { taskId: string; newStatus: TaskStatus },
    ) => {
      return currentTasks.map((task) =>
        task.id === taskId ? { ...task, status: newStatus } : task,
      );
    },
  );

  // Filter tasks based on search and assignee
  const filteredTasks = useMemo(() => {
    return optimisticTasks.filter((task) => {
      // Pipeline filter — only show tasks on the selected pipeline. Tasks with
      // no pipeline yet fall under the team's first pipeline so they don't
      // vanish.
      if (selectedPipelineId) {
        const taskPipeline = task.pipeline_id ?? firstPipelineId;
        if (taskPipeline !== selectedPipelineId) return false;
      }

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

      // Assignee filter
      if (selectedAssignee && task.assignee_id !== selectedAssignee) {
        return false;
      }

      return true;
    });
  }, [
    optimisticTasks,
    searchQuery,
    selectedAssignee,
    selectedPipelineId,
    firstPipelineId,
  ]);

  // Handle status change with optimistic update
  const handleStatusChange = useCallback(
    (taskId: string, status: string) => {
      // Find the task
      const task = optimisticTasks.find((t) => t.id === taskId);
      if (!task) return;

      if (hasCustomPipeline) {
        // Custom pipeline: status is a stage ID
        const stage = activeStages.find((s) => s.id === status);
        if (!stage) return;

        // If stage maps to blocked, show blocker dialog
        if (stage.maps_to_status === "blocked") {
          setPendingBlockTask({
            task,
            previousStatus: task.status,
          });
          setBlockerDialogOpen(true);
          return;
        }

        startTransition(async () => {
          // Optimistically update
          updateOptimisticTasks({
            taskId,
            newStatus: (stage.maps_to_status || task.status) as TaskStatus,
          });

          // Single atomic call — updates pipeline_stage_id + status + completed_at
          const result = await moveTaskToStage(taskId, stage.id);
          if (!result.success) {
            toast.error("Failed to move task", { description: result.error });
          }
        });
      } else {
        // Default: status is a TaskStatus string
        // If moving to blocked, show the blocker dialog instead of updating directly
        if (status === "blocked") {
          setPendingBlockTask({
            task,
            previousStatus: task.status,
          });
          setBlockerDialogOpen(true);
          return;
        }

        // For all other status changes, update directly
        startTransition(async () => {
          // Optimistically update the UI immediately
          updateOptimisticTasks({ taskId, newStatus: status as TaskStatus });

          // Then update the server
          const result = await updateTaskStatus(taskId, { status });
          if (!result.success) {
            toast.error("Failed to update task status", {
              description: result.error,
            });
          }
        });
      }
    },
    [
      optimisticTasks,
      startTransition,
      updateOptimisticTasks,
      hasCustomPipeline,
      activeStages,
    ],
  );

  const handleDelete = useCallback(
    (taskId: string) => {
      startTransition(async () => {
        const result = await deleteTask(taskId);
        if (!result.success) {
          toast.error("Failed to delete task", { description: result.error });
        } else {
          toast.success("Task deleted");
        }
      });
    },
    [startTransition],
  );

  // Handle blocker creation and task blocking
  const handleBlockerSubmit = async (blockerData: BlockerFormData) => {
    if (!pendingBlockTask) return;

    const { task, previousStatus } = pendingBlockTask;

    // Create blocker and update task status
    const result = await createBlockerForTask(task.id, previousStatus, {
      title: blockerData.title,
      description: blockerData.description,
      priority: blockerData.priority,
      blocking_team_id: blockerData.blocking_team_id,
    });

    if (result.success) {
      // Optimistically update UI
      startTransition(() => {
        updateOptimisticTasks({ taskId: task.id, newStatus: "blocked" });
      });
      toast.success("Blocker created", {
        description: `Task "${task.title}" is now blocked`,
      });
    } else {
      toast.error("Failed to create blocker", { description: result.error });
    }

    // Close dialog and reset state
    setBlockerDialogOpen(false);
    setPendingBlockTask(null);
  };

  // Handle blocker dialog cancel
  const handleBlockerCancel = () => {
    setPendingBlockTask(null);
    // Task stays in original position (no status change)
  };

  // Pipeline switcher — one tab per pipeline the team has.
  const pipelineTabs =
    pipelines.length > 0 ? (
      <div className="flex flex-wrap items-center gap-1.5">
        {pipelines.map((p) => (
          <button
            key={p.id}
            onClick={() => setSelectedPipelineId(p.id)}
            className={cn(
              "rounded-md px-3 py-1.5 text-sm transition-colors",
              selectedPipelineId === p.id
                ? "bg-orange-100 font-medium text-orange-700 dark:bg-orange-950/30 dark:text-orange-300"
                : "text-muted-foreground hover:bg-muted",
            )}
          >
            {p.name}
          </button>
        ))}
      </div>
    ) : null;

  // Board / Dashboards switch (dashboards live here, beside the board).
  const viewToggle = (
    <div className="inline-flex rounded-md border p-0.5">
      {(["board", "dashboards"] as const).map((v) => (
        <button
          key={v}
          onClick={() => setView(v)}
          className={cn(
            "rounded px-3 py-1 text-sm capitalize transition-colors",
            view === v
              ? "bg-orange-100 font-medium text-orange-700 dark:bg-orange-950/30 dark:text-orange-300"
              : "text-muted-foreground hover:bg-muted",
          )}
        >
          {v}
        </button>
      ))}
    </div>
  );

  // Dashboards view — independent of sprint/pipeline state.
  if (view === "dashboards") {
    return (
      <div className="space-y-4">
        {viewToggle}
        <BoardDashboards
          orgSlug={orgSlug}
          dashboards={dashboards}
          people={assignees}
        />
      </div>
    );
  }

  // No active sprint
  if (!sprint) {
    return (
      <div className="space-y-4">
        {viewToggle}
        {pipelineTabs}
        <div className="flex justify-end">
          <PipelineSettingsDialog teamId={teamId} stages={activeStages} />
        </div>
        <EmptyBoardState orgSlug={orgSlug} teamSlug={teamSlug || ""} />
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {/* Board / Dashboards toggle */}
      {viewToggle}

      {/* Pipeline switcher tabs */}
      {pipelineTabs}

      {/* Sprint Header */}
      <SprintHeader sprint={sprint} />

      {/* Filter Bar */}
      <AssigneeFilterBar
        assignees={assignees}
        selectedAssignee={selectedAssignee}
        searchQuery={searchQuery}
        onAssigneeSelect={setSelectedAssignee}
        onSearchChange={setSearchQuery}
      />

      {/* Task Count + Pipeline Settings */}
      <div className="flex items-center justify-between mb-4">
        <div className="text-sm text-muted-foreground">
          {filteredTasks.length} task{filteredTasks.length !== 1 ? "s" : ""}
          {(searchQuery || selectedAssignee) && (
            <span> (filtered from {optimisticTasks.length})</span>
          )}
        </div>
        <PipelineSettingsDialog teamId={teamId} stages={activeStages} />
      </div>

      {/* Kanban Board */}
      <BoardKanbanView
        tasks={filteredTasks}
        orgSlug={orgSlug}
        onStatusChange={handleStatusChange}
        onDelete={handleDelete}
        pipelineStages={activeStages}
      />

      {/* Blocker Dialog - shown when moving task to blocked */}
      {pendingBlockTask && (
        <CreateBlockerDialog
          open={blockerDialogOpen}
          onOpenChange={setBlockerDialogOpen}
          task={pendingBlockTask.task}
          teams={teams}
          onSubmit={handleBlockerSubmit}
          onCancel={handleBlockerCancel}
        />
      )}
    </div>
  );
}
