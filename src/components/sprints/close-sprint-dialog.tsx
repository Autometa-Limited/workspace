"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  CheckCircle2,
  FileText,
  AlertTriangle,
  ArrowRight,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { completeSprint } from "@/lib/actions/sprints";
import { SprintWithRelations } from "@/lib/types/sprints";
import { TaskWithSprintCount, BOUNCING_TASK_THRESHOLD } from "@/lib/types/sprint-history";

interface CloseSprintDialogProps {
  sprint: SprintWithRelations;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  incompleteTasks?: TaskWithSprintCount[];
  availableSprints?: { id: string; name: string; status: string }[];
}

export function CloseSprintDialog({
  sprint,
  open,
  onOpenChange,
  incompleteTasks = [],
  availableSprints = [],
}: CloseSprintDialogProps) {
  const [isPending, startTransition] = useTransition();
  const [createRetro, setCreateRetro] = useState(true);
  const [targetSprintId, setTargetSprintId] = useState<string>(
    availableSprints[0]?.id || "backlog"
  );

  const taskProgress = sprint.task_count
    ? Math.round(((sprint.completed_task_count || 0) / sprint.task_count) * 100)
    : 0;

  const incompleteCount = incompleteTasks.length;
  const bouncingTasks = incompleteTasks.filter(
    (t) => t.sprint_count >= BOUNCING_TASK_THRESHOLD - 1 // -1 because current sprint isn't in count yet
  );

  const handleComplete = () => {
    startTransition(async () => {
      const teams = createRetro && sprint.team_id ? [sprint.team_id] : [];
      const result = await completeSprint(sprint.id, {
        teams,
        moveIncompleteTasks: incompleteCount > 0,
        targetSprintId: targetSprintId === "backlog" ? null : targetSprintId,
      });

      if (!result.success) {
        toast.error("Failed to complete sprint", { description: result.error });
        return;
      }

      const { retroCount, movedTaskCount, targetSprintName } = result.data;

      let message = "Sprint completed!";
      const descriptions: string[] = [];

      if (retroCount > 0) {
        descriptions.push("Retrospective created");
      }
      if (movedTaskCount > 0) {
        descriptions.push(
          targetSprintName
            ? `${movedTaskCount} tasks moved to ${targetSprintName}`
            : `${movedTaskCount} tasks moved to backlog`
        );
      }

      toast.success(message, {
        description: descriptions.length > 0 ? descriptions.join(". ") : undefined,
      });
      onOpenChange(false);
    });
  };

  const teamName = sprint.team?.name || "Team";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 text-success" />
            Complete Sprint
          </DialogTitle>
          <DialogDescription>
            Complete &quot;{sprint.name || `Sprint ${sprint.number}`}&quot; for{" "}
            {teamName}.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {/* Sprint Summary */}
          <div className="bg-muted/50 rounded-lg p-4 space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">Task Progress</span>
              <span className="font-medium">
                {sprint.completed_task_count || 0}/{sprint.task_count || 0} tasks
              </span>
            </div>
            <Progress value={taskProgress} className="h-2" />
          </div>

          {/* Incomplete Tasks Section */}
          {incompleteCount > 0 && (
            <div className="bg-amber-50 dark:bg-amber-900/20 rounded-lg p-4 space-y-3">
              <div className="flex items-center gap-2 text-amber-700 dark:text-warning">
                <AlertTriangle className="h-4 w-4" />
                <span className="font-medium">
                  {incompleteCount} incomplete task{incompleteCount !== 1 ? "s" : ""}
                </span>
              </div>

              {/* Target Sprint Selector */}
              <div className="space-y-2">
                <label className="text-sm text-muted-foreground">
                  Move incomplete tasks to:
                </label>
                <Select value={targetSprintId} onValueChange={setTargetSprintId}>
                  <SelectTrigger className="bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {availableSprints.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        <div className="flex items-center gap-2">
                          <span>{s.name}</span>
                          <Badge variant="outline" className="text-xs">
                            {s.status}
                          </Badge>
                        </div>
                      </SelectItem>
                    ))}
                    <SelectItem value="backlog">
                      <span className="text-muted-foreground">Backlog (no sprint)</span>
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Show where tasks are going */}
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <ArrowRight className="h-3 w-3" />
                <span>
                  {incompleteCount} task{incompleteCount !== 1 ? "s" : ""} will be moved
                  to{" "}
                  {targetSprintId === "backlog"
                    ? "backlog"
                    : availableSprints.find((s) => s.id === targetSprintId)?.name ||
                      "selected sprint"}
                </span>
              </div>
            </div>
          )}

          {/* Bouncing Tasks Warning */}
          {bouncingTasks.length > 0 && (
            <div className="bg-red-50 dark:bg-red-900/20 rounded-lg p-4 space-y-2">
              <div className="flex items-center gap-2 text-red-700 dark:text-destructive">
                <RefreshCw className="h-4 w-4" />
                <span className="font-medium">
                  {bouncingTasks.length} task{bouncingTasks.length !== 1 ? "s" : ""}{" "}
                  bouncing across sprints
                </span>
              </div>
              <ul className="space-y-1 text-sm">
                {bouncingTasks.slice(0, 3).map((task) => (
                  <li key={task.id} className="flex items-center gap-2">
                    <Badge variant="destructive" className="text-xs">
                      {task.sprint_count + 1} sprints
                    </Badge>
                    <span className="truncate text-muted-foreground">
                      {task.title}
                    </span>
                  </li>
                ))}
                {bouncingTasks.length > 3 && (
                  <li className="text-xs text-muted-foreground">
                    +{bouncingTasks.length - 3} more
                  </li>
                )}
              </ul>
              <p className="text-xs text-muted-foreground mt-2">
                Consider breaking these tasks down or re-prioritizing.
              </p>
            </div>
          )}

          {/* Create Retro Option */}
          <div
            className="flex items-center gap-3 p-3 rounded-lg border cursor-pointer hover:bg-muted/50"
            onClick={() => setCreateRetro(!createRetro)}
          >
            <Checkbox
              checked={createRetro}
              onCheckedChange={(checked) => setCreateRetro(!!checked)}
            />
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-muted-foreground" />
              <div>
                <p className="text-sm font-medium">Create Retrospective</p>
                <p className="text-xs text-muted-foreground">
                  Create a retro document for {teamName}
                </p>
              </div>
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={handleComplete}
            disabled={isPending}
            className="bg-success hover:bg-green-700"
          >
            {isPending ? "Completing..." : "Complete Sprint"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
