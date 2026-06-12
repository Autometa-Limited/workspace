"use client";

import { useRef, useState } from "react";
import {
  DndContext,
  DragEndEvent,
  DragOverEvent,
  DragOverlay,
  DragStartEvent,
  PointerSensor,
  useSensor,
  useSensors,
  closestCorners,
} from "@dnd-kit/core";
// Native scroll div used instead of Radix ScrollArea — ScrollArea's
// pointer-event handling conflicts with @dnd-kit's PointerSensor,
// preventing horizontal scroll on the board.
import {
  TaskWithRelations,
  TaskStatus,
  TASK_STATUS_CONFIG,
} from "@/lib/types/tasks";
import { TaskCard } from "@/components/tasks/task-card";
import { cn } from "@/lib/utils";
import { DroppableColumn } from "./droppable-column";
import { DraggableTask } from "./draggable-task";
import type { PipelineStage } from "@/lib/types/pipelines";
import { STAGE_COLORS } from "@/lib/types/pipelines";

// Default board columns - used when no custom pipeline is configured
const DEFAULT_COLUMNS: TaskStatus[] = [
  "backlog",
  "todo",
  "in_progress",
  "blocked",
  "in_review",
  "done",
];

// Re-export for backward compatibility
export const BOARD_COLUMNS = DEFAULT_COLUMNS;

interface BoardColumn {
  id: string;
  label: string;
  color: string;
}

interface BoardKanbanViewProps {
  tasks: TaskWithRelations[];
  orgSlug: string;
  onStatusChange?: (taskId: string, status: string) => void;
  onDelete?: (taskId: string) => void;
  pipelineStages?: PipelineStage[];
}

export function BoardKanbanView({
  tasks,
  orgSlug,
  onStatusChange,
  onDelete,
  pipelineStages = [],
}: BoardKanbanViewProps) {
  const [activeTask, setActiveTask] = useState<TaskWithRelations | null>(null);
  const hasCustomPipeline = pipelineStages.length > 0;

  // Build a map: status -> stage_id for tasks without pipeline_stage_id
  const statusToStageId = new Map<string, string>();
  if (hasCustomPipeline) {
    pipelineStages.forEach((stage) => {
      if (stage.maps_to_status) {
        statusToStageId.set(stage.maps_to_status, stage.id);
      }
    });
  }

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
  );

  // Click-and-drag horizontal pan (active only when starting on empty board area,
  // not on a card, button, or input).
  const scrollRef = useRef<HTMLDivElement>(null);
  const [isPanning, setIsPanning] = useState(false);
  const panState = useRef({ startX: 0, startScroll: 0 });

  const handlePanStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const el = e.target as HTMLElement;
    if (
      el.closest(
        '[data-draggable-card], button, a, input, textarea, [role="button"]',
      )
    ) {
      return;
    }
    const container = scrollRef.current;
    if (!container) return;
    setIsPanning(true);
    panState.current = {
      startX: e.clientX,
      startScroll: container.scrollLeft,
    };

    const handleMove = (ev: PointerEvent) => {
      const c = scrollRef.current;
      if (!c) return;
      c.scrollLeft =
        panState.current.startScroll - (ev.clientX - panState.current.startX);
    };
    const handleUp = () => {
      setIsPanning(false);
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
    };
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
  };

  // Build columns from either custom stages or defaults
  const columns: BoardColumn[] = hasCustomPipeline
    ? pipelineStages.map((stage) => ({
        id: stage.id,
        label: stage.name,
        color: stage.color,
      }))
    : DEFAULT_COLUMNS.map((status) => ({
        id: status,
        label: TASK_STATUS_CONFIG[status].label,
        color: status, // used in getDefaultColumnColor
      }));

  const getTasksForColumn = (columnId: string) => {
    if (hasCustomPipeline) {
      return tasks.filter((task) => {
        // Task has explicit pipeline stage
        if (task.pipeline_stage_id) {
          return task.pipeline_stage_id === columnId;
        }
        // Fallback: map task status to pipeline stage via maps_to_status
        const mappedStageId = statusToStageId.get(task.status);
        return mappedStageId === columnId;
      });
    }
    return tasks.filter((task) => task.status === columnId);
  };

  const getColumnDotColor = (column: BoardColumn) => {
    if (hasCustomPipeline) {
      const stageColor = STAGE_COLORS[column.color];
      if (stageColor) {
        // Extract a solid bg color from the stage color config
        const colorMap: Record<string, string> = {
          gray: "bg-gray-400",
          amber: "bg-warning",
          blue: "bg-info",
          purple: "bg-purple-500",
          green: "bg-success",
          red: "bg-destructive",
          orange: "bg-brand",
          pink: "bg-pink-500",
        };
        return colorMap[column.color] || "bg-gray-400";
      }
      return "bg-gray-400";
    }
    // Default status colors
    switch (column.id) {
      case "backlog":
        return "bg-slate-400";
      case "todo":
        return "bg-warning";
      case "in_progress":
        return "bg-info";
      case "in_review":
        return "bg-purple-500";
      case "done":
        return "bg-success";
      case "blocked":
        return "bg-destructive";
      default:
        return "bg-gray-400";
    }
  };

  const handleDragStart = (event: DragStartEvent) => {
    const task = tasks.find((t) => t.id === event.active.id);
    if (task) {
      setActiveTask(task);
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveTask(null);

    if (!over) return;

    const taskId = active.id as string;
    const newColumnId = over.id as string;

    // Find the task
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return;

    if (hasCustomPipeline) {
      // Custom pipeline: check if dropped on a valid stage
      const validStageIds = pipelineStages.map((s) => s.id);
      if (
        task.pipeline_stage_id !== newColumnId &&
        validStageIds.includes(newColumnId)
      ) {
        onStatusChange?.(taskId, newColumnId);
      }
    } else {
      // Default: check if status changed
      if (
        task.status !== newColumnId &&
        DEFAULT_COLUMNS.includes(newColumnId as TaskStatus)
      ) {
        onStatusChange?.(taskId, newColumnId);
      }
    }
  };

  const handleDragOver = (event: DragOverEvent) => {
    // Optional: Add visual feedback during drag
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragOver={handleDragOver}
    >
      <div
        ref={scrollRef}
        className={cn(
          "w-full overflow-x-auto select-none",
          isPanning && "cursor-grabbing",
        )}
        onPointerDown={handlePanStart}
      >
        <div className="flex gap-3 sm:gap-4 pb-4 min-w-max px-1">
          {columns.map((column) => {
            const columnTasks = getTasksForColumn(column.id);

            return (
              <DroppableColumn key={column.id} id={column.id}>
                <div className="flex-shrink-0 w-[260px] sm:w-[280px] md:w-[320px] bg-muted/30 rounded-lg">
                  {/* Column Header */}
                  <div className="flex items-center justify-between p-2.5 sm:p-3 border-b">
                    <div className="flex items-center gap-2">
                      <div
                        className={cn(
                          "h-2 w-2 rounded-full",
                          getColumnDotColor(column),
                        )}
                      />
                      <span className="font-medium text-xs sm:text-sm">
                        {column.label}
                      </span>
                    </div>
                    <span className="text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded-full">
                      {columnTasks.length}
                    </span>
                  </div>

                  {/* Column Content */}
                  <div className="p-1.5 sm:p-2 space-y-2 min-h-[150px] sm:min-h-[200px] max-h-[calc(100vh-240px)] sm:max-h-[calc(100vh-320px)] overflow-y-auto">
                    {columnTasks.length === 0 ? (
                      <div className="flex items-center justify-center h-24 text-xs text-muted-foreground">
                        Drop tasks here
                      </div>
                    ) : (
                      columnTasks.map((task) => (
                        <DraggableTask key={task.id} id={task.id}>
                          <TaskCard
                            task={task}
                            variant="kanban"
                            orgSlug={orgSlug}
                            onStatusChange={onStatusChange}
                            onDelete={onDelete}
                          />
                        </DraggableTask>
                      ))
                    )}
                  </div>
                </div>
              </DroppableColumn>
            );
          })}
        </div>
      </div>

      {/* Drag Overlay - shows the dragged task */}
      <DragOverlay>
        {activeTask ? (
          <div className="opacity-90 rotate-3 shadow-xl">
            <TaskCard task={activeTask} variant="kanban" orgSlug={orgSlug} />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
