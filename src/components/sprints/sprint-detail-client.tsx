"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Play,
  CheckCircle2,
  XCircle,
  Calendar,
  Target,
  AlertTriangle,
  Users,
  FileText,
  LayoutGrid,
  List,
  RefreshCw,
  History,
  ArrowRight,
  Archive,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { toast } from "sonner";
import {
  SprintWithRelations,
  SPRINT_STATUS_CONFIG,
  getSprintProgress,
  getSprintTimeProgress,
} from "@/lib/types/sprints";
import { TaskWithRelations } from "@/lib/types/tasks";
import { Retro } from "@/lib/types/retros";
import {
  HistoricalSprintTask,
  formatLeaveReason,
} from "@/lib/types/sprint-history";
import {
  updateSprint,
  startSprint,
  completeSprint,
  cancelSprint,
} from "@/lib/actions/sprints";
import { createRetro } from "@/lib/actions/retros";
import { bulkMoveTasks } from "@/lib/actions/tasks";
import { SprintKanban } from "./sprint-kanban";
import { SprintTaskList } from "./sprint-task-list";
import {
  PaginationBar,
  getPageSizeOptions,
} from "@/components/ui/pagination-bar";
import { SprintHistoryView } from "./sprint-history-view";
import { CloseSprintDialog } from "./close-sprint-dialog";

interface SprintDetailClientProps {
  sprint: SprintWithRelations;
  tasks: TaskWithRelations[];
  historicalTasks: HistoricalSprintTask[];
  people: { id: string; name: string }[];
  availableSprints: { id: string; name: string; status: string }[];
  retro: Retro | null;
  orgSlug: string;
}

export function SprintDetailClient({
  sprint,
  tasks,
  historicalTasks,
  people,
  availableSprints,
  retro,
  orgSlug,
}: SprintDetailClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [goals, setGoals] = useState(sprint.goals || "");
  const [isEditingGoals, setIsEditingGoals] = useState(false);
  const [showCloseDialog, setShowCloseDialog] = useState(false);

  const statusConfig = SPRINT_STATUS_CONFIG[sprint.status];
  const taskProgress = getSprintProgress(sprint);
  const timeProgress = getSprintTimeProgress(sprint);
  const isReadOnly =
    sprint.status === "completed" || sprint.status === "cancelled";

  const [sprintPageSize, setSprintPageSize] = useState(10);
  const [viewMode, setViewMode] = useState<"kanban" | "list" | "history">(
    isReadOnly && historicalTasks.length > 0 ? "history" : "kanban",
  );

  // Calculate task stats from current tasks
  const completedTasks = tasks.filter((t) => t.status === "done").length;
  const inProgressTasks = tasks.filter(
    (t) => t.status === "in_progress",
  ).length;
  const blockedTasks = tasks.filter((t) => t.status === "blocked").length;

  // Calculate historical stats for completed sprints
  const wasCompletedInSprint = (task: HistoricalSprintTask) => {
    return (
      task.leave_reason === "completed" ||
      task.status_on_leave === "done" ||
      (task.current_status === "done" && !task.leave_reason)
    );
  };
  const historicalCompleted = historicalTasks.filter((t) =>
    wasCompletedInSprint(t),
  ).length;
  const historicalMoved = historicalTasks.filter(
    (t) => t.leave_reason === "moved" && !wasCompletedInSprint(t),
  ).length;
  const historicalTotal = historicalTasks.length;
  const historicalCompletionRate =
    historicalTotal > 0
      ? Math.round((historicalCompleted / historicalTotal) * 100)
      : 0;

  // Find bouncing tasks (tasks with sprint history count >= 3)
  // Note: This would need to be passed from server or fetched
  const bouncingTasks: { id: string; title: string; sprintCount: number }[] =
    [];

  const handleSaveGoals = () => {
    startTransition(async () => {
      const result = await updateSprint(sprint.id, { goals: goals || null });
      if (result.success) {
        toast.success("Goals updated");
        setIsEditingGoals(false);
      } else {
        toast.error(result.error || "Failed to update goals");
      }
    });
  };

  const handleStartSprint = () => {
    startTransition(async () => {
      const result = await startSprint(sprint.id);
      if (result.success) {
        toast.success("Sprint started");
        router.refresh();
      } else {
        toast.error(result.error || "Failed to start sprint");
      }
    });
  };

  const handleCancelSprint = () => {
    if (!confirm("Are you sure you want to cancel this sprint?")) return;
    startTransition(async () => {
      const result = await cancelSprint(sprint.id);
      if (result.success) {
        toast.success("Sprint cancelled");
        router.refresh();
      } else {
        toast.error(result.error || "Failed to cancel sprint");
      }
    });
  };

  const handleCreateRetro = () => {
    if (!sprint.team_id) {
      toast.error("Sprint has no team assigned");
      return;
    }
    startTransition(async () => {
      const result = await createRetro({
        sprint_id: sprint.id,
        team_id: sprint.team_id,
      });
      if (result.success) {
        toast.success("Retrospective created");
        router.push(`/org/${orgSlug}/retros/${result.data.id}`);
      } else {
        toast.error(result.error || "Failed to create retro");
      }
    });
  };

  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  };

  // Get incomplete tasks for close dialog and bulk actions
  const incompleteTasks = tasks.filter(
    (t) => t.status !== "done" && t.status !== "cancelled",
  );

  // Get incomplete tasks from historical view (for completed sprints)
  // Only show tasks that haven't been moved yet and are still actionable
  const incompleteHistoricalTasks = historicalTasks.filter(
    (t) =>
      t.leave_reason !== "completed" &&
      t.leave_reason !== "moved" &&
      t.current_status !== "done" &&
      t.current_status !== "cancelled",
  );

  // Find next available sprint for bulk move
  const nextSprint =
    availableSprints.find((s) => s.status === "active") ||
    availableSprints.find((s) => s.status === "planning");

  const handleMoveToNextSprint = () => {
    if (!nextSprint) {
      toast.error("No available sprint to move tasks to");
      return;
    }

    const taskIdsToMove = incompleteHistoricalTasks.map((t) => t.id);
    if (taskIdsToMove.length === 0) {
      toast.error("No incomplete tasks to move");
      return;
    }

    startTransition(async () => {
      const result = await bulkMoveTasks(
        taskIdsToMove,
        nextSprint.id,
        sprint.id,
      );
      if (result.success) {
        toast.success(
          `Moved ${result.data.moved} task(s) to ${nextSprint.name || "next sprint"}`,
        );
        router.refresh();
      } else {
        toast.error(result.error || "Failed to move tasks");
      }
    });
  };

  const handleMoveToBacklog = () => {
    const taskIdsToMove = incompleteHistoricalTasks.map((t) => t.id);
    if (taskIdsToMove.length === 0) {
      toast.error("No incomplete tasks to move");
      return;
    }

    startTransition(async () => {
      const result = await bulkMoveTasks(taskIdsToMove, null, sprint.id);
      if (result.success) {
        toast.success(`Moved ${result.data.moved} task(s) to backlog`);
        router.refresh();
      } else {
        toast.error(result.error || "Failed to move tasks");
      }
    });
  };

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <Card>
        <CardContent className="pt-6">
          <div className="flex items-start justify-between">
            <div className="space-y-2">
              <div className="flex items-center gap-3">
                <Badge className={statusConfig.color}>
                  {statusConfig.label}
                </Badge>
                {sprint.team && (
                  <Link
                    href={`/org/${orgSlug}/team/${sprint.team.slug}/sprints`}
                    className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"
                  >
                    <Users className="h-3 w-3" />
                    {sprint.team.name}
                  </Link>
                )}
              </div>
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Calendar className="h-4 w-4" />
                {formatDate(sprint.start_date)} - {formatDate(sprint.end_date)}
                {sprint.status === "active" && timeProgress && (
                  <span className="ml-2">
                    ({timeProgress.daysRemaining} days remaining)
                  </span>
                )}
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex items-center gap-2">
              {sprint.status === "planning" && (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleCancelSprint}
                    disabled={isPending}
                  >
                    <XCircle className="h-4 w-4 mr-1" />
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    onClick={handleStartSprint}
                    disabled={isPending}
                  >
                    <Play className="h-4 w-4 mr-1" />
                    Start Sprint
                  </Button>
                </>
              )}
              {sprint.status === "active" && (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleCancelSprint}
                    disabled={isPending}
                  >
                    <XCircle className="h-4 w-4 mr-1" />
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => setShowCloseDialog(true)}
                    disabled={isPending}
                  >
                    <CheckCircle2 className="h-4 w-4 mr-1" />
                    Complete Sprint
                  </Button>
                </>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Progress Section */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
              <Target className="h-4 w-4" />
              Task Progress
            </CardTitle>
          </CardHeader>
          <CardContent>
            {isReadOnly && historicalTotal > 0 ? (
              <div className="space-y-2">
                <div className="flex justify-between text-sm">
                  <span>
                    {historicalCompleted} of {historicalTotal} tasks
                  </span>
                  <span>{historicalCompletionRate}%</span>
                </div>
                <Progress value={historicalCompletionRate} className="h-2" />
                <div className="flex gap-4 text-xs text-muted-foreground mt-2">
                  <span>{historicalCompleted} completed</span>
                  <span>{historicalMoved} moved</span>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex justify-between text-sm">
                  <span>
                    {completedTasks} of {tasks.length} tasks
                  </span>
                  <span>{Math.round(taskProgress)}%</span>
                </div>
                <Progress value={taskProgress} className="h-2" />
                <div className="flex gap-4 text-xs text-muted-foreground mt-2">
                  <span>{completedTasks} done</span>
                  <span>{inProgressTasks} in progress</span>
                  {blockedTasks > 0 && (
                    <span className="text-destructive">
                      {blockedTasks} blocked
                    </span>
                  )}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {sprint.status === "active" && timeProgress && (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
                <Calendar className="h-4 w-4" />
                Time Progress
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                <div className="flex justify-between text-sm">
                  <span>
                    {timeProgress.totalDays - timeProgress.daysRemaining} of{" "}
                    {timeProgress.totalDays} days
                  </span>
                  <span>{Math.round(timeProgress.percent)}%</span>
                </div>
                <Progress
                  value={timeProgress.percent}
                  className={`h-2 ${timeProgress.isOverdue ? "[&>div]:bg-destructive" : ""}`}
                />
                {timeProgress.isOverdue && (
                  <p className="text-xs text-destructive">Sprint is overdue!</p>
                )}
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Goals Section */}
      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
              <FileText className="h-4 w-4" />
              Sprint Goals
            </CardTitle>
            {!isReadOnly && !isEditingGoals && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setIsEditingGoals(true)}
              >
                Edit
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {isEditingGoals ? (
            <div className="space-y-2">
              <Textarea
                value={goals}
                onChange={(e) => setGoals(e.target.value)}
                placeholder="What are the goals for this sprint?"
                rows={4}
              />
              <div className="flex gap-2">
                <Button
                  size="sm"
                  onClick={handleSaveGoals}
                  disabled={isPending}
                >
                  Save
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setGoals(sprint.goals || "");
                    setIsEditingGoals(false);
                  }}
                >
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <p className="text-sm whitespace-pre-wrap">
              {sprint.goals || (
                <span className="text-muted-foreground italic">
                  No goals set
                </span>
              )}
            </p>
          )}
        </CardContent>
      </Card>

      {/* Bouncing Tasks Alert */}
      {bouncingTasks.length > 0 && (
        <Card className="border-amber-200 bg-amber-50 dark:border-amber-800 dark:bg-amber-900/20">
          <CardContent className="pt-4">
            <div className="flex items-start gap-3">
              <RefreshCw className="h-5 w-5 text-warning dark:text-warning mt-0.5" />
              <div>
                <p className="font-medium text-amber-800 dark:text-amber-200">
                  Bouncing Tasks Detected
                </p>
                <p className="text-sm text-amber-700 dark:text-amber-300 mt-1">
                  {bouncingTasks.length} task(s) have been in 3+ sprints.
                  Consider breaking them down or re-prioritizing.
                </p>
                <ul className="mt-2 space-y-1">
                  {bouncingTasks.map((task) => (
                    <li key={task.id} className="text-sm">
                      <Link
                        href={`/org/${orgSlug}/tasks/${task.id}`}
                        className="text-amber-700 dark:text-amber-300 hover:underline"
                      >
                        {task.title}
                      </Link>
                      <Badge variant="outline" className="ml-2 text-xs">
                        {task.sprintCount} sprints
                      </Badge>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Tasks Section */}
      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm font-medium">
              {isReadOnly && historicalTasks.length > 0
                ? `Tasks (${historicalTasks.length} historical)`
                : `Tasks (${tasks.length})`}
            </CardTitle>
            <div className="flex items-center gap-2">
              <Tabs
                value={viewMode}
                onValueChange={(v) =>
                  setViewMode(v as "kanban" | "list" | "history")
                }
              >
                <TabsList className="h-8">
                  {isReadOnly && historicalTasks.length > 0 && (
                    <TabsTrigger value="history" className="px-2 h-7">
                      <History className="h-4 w-4" />
                    </TabsTrigger>
                  )}
                  <TabsTrigger value="kanban" className="px-2 h-7">
                    <LayoutGrid className="h-4 w-4" />
                  </TabsTrigger>
                  <TabsTrigger value="list" className="px-2 h-7">
                    <List className="h-4 w-4" />
                  </TabsTrigger>
                </TabsList>
              </Tabs>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {viewMode === "history" && historicalTasks.length > 0 ? (
            <SprintHistoryView
              historicalTasks={historicalTasks}
              orgSlug={orgSlug}
            />
          ) : tasks.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8">
              No tasks in this sprint yet
            </p>
          ) : viewMode === "kanban" ? (
            <SprintKanban
              tasks={tasks}
              people={people}
              orgSlug={orgSlug}
              readOnly={isReadOnly}
            />
          ) : (
            (() => {
              const opts = getPageSizeOptions(tasks.length);
              const effective = opts.includes(sprintPageSize)
                ? sprintPageSize
                : opts[0] || sprintPageSize;
              return (
                <>
                  <SprintTaskList
                    tasks={tasks.slice(0, effective)}
                    people={people}
                    orgSlug={orgSlug}
                    readOnly={isReadOnly}
                  />
                  <PaginationBar
                    total={tasks.length}
                    pageSize={effective}
                    onChange={setSprintPageSize}
                    label="tasks"
                  />
                </>
              );
            })()
          )}
        </CardContent>
      </Card>

      {/* Completed Sprint Summary */}
      {sprint.status === "completed" && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Sprint Summary
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div>
                <p className="text-2xl font-bold">{historicalCompleted}</p>
                <p className="text-xs text-muted-foreground">Tasks Completed</p>
              </div>
              <div>
                <p className="text-2xl font-bold">{historicalMoved}</p>
                <p className="text-xs text-muted-foreground">Tasks Moved</p>
              </div>
              <div>
                <p className="text-2xl font-bold">
                  {historicalCompletionRate}%
                </p>
                <p className="text-xs text-muted-foreground">Completion Rate</p>
              </div>
              <div>
                {retro ? (
                  <Link href={`/org/${orgSlug}/retros/${retro.id}`}>
                    <Button variant="outline" size="sm" className="w-full">
                      View Retro
                    </Button>
                  </Link>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full"
                    onClick={handleCreateRetro}
                    disabled={isPending}
                  >
                    Create Retro
                  </Button>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Bulk Move Actions for Incomplete Tasks */}
      {isReadOnly && incompleteHistoricalTasks.length > 0 && (
        <Card className="border-border bg-muted/50">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-brand" />
              {incompleteHistoricalTasks.length} Incomplete Task
              {incompleteHistoricalTasks.length !== 1 ? "s" : ""} Remaining
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground mb-4">
              These tasks were not completed in this sprint. Move them to
              continue working on them.
            </p>
            <div className="flex flex-wrap gap-3">
              {nextSprint && (
                <Button
                  variant="default"
                  size="sm"
                  onClick={handleMoveToNextSprint}
                  disabled={isPending}
                >
                  <ArrowRight className="h-4 w-4 mr-2" />
                  Move to {nextSprint.name || "Next Sprint"}
                </Button>
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={handleMoveToBacklog}
                disabled={isPending}
              >
                <Archive className="h-4 w-4 mr-2" />
                Move to Backlog
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Close Sprint Dialog */}
      <CloseSprintDialog
        open={showCloseDialog}
        onOpenChange={setShowCloseDialog}
        sprint={sprint}
        incompleteTasks={incompleteTasks.map((t) => ({
          id: t.id,
          title: t.title,
          status: t.status,
          sprint_count: 1, // Would need actual count from server
        }))}
        availableSprints={availableSprints}
      />
    </div>
  );
}
