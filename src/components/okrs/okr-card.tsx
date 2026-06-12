"use client";

import { useState, useTransition, useEffect } from "react";
import Link from "next/link";
import {
  MoreHorizontal,
  Trash2,
  Target,
  ChevronDown,
  ChevronRight,
  Calendar,
  AlertCircle,
  CheckCircle2,
  Clock,
  ListChecks,
  ExternalLink,
  Pencil,
  Plus,
  Archive,
  Snowflake,
} from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import type { CompanyOKR, TeamOKR, KeyResult } from "@/lib/types/okrs";
import { TASK_STATUS_CONFIG, TASK_PRIORITY_CONFIG } from "@/lib/types/tasks";
import {
  deleteCompanyOKR,
  deleteTeamOKR,
  closeCompanyOKR,
  closeTeamOKR,
  updateCompanyOKR,
  updateTeamOKR,
} from "@/lib/actions/okrs";
import {
  calculateKRProgress,
  calculateKRProgressFromTasks,
  calculateOKRProgressFromKRs,
  getProgressStatus,
  getStatusBgColor,
} from "@/lib/utils/progress-helpers";
import { OKR_STATUS_COLORS } from "@/lib/constants/status-colors";

interface OKRCardProps {
  okr: CompanyOKR | TeamOKR;
  type: "company" | "team";
  orgSlug: string;
  defaultExpanded?: boolean;
  canManage?: boolean;
  periods?: { id: string; name: string }[];
}

function getOkrStatusColor(status: string): string {
  return (
    OKR_STATUS_COLORS[status as keyof typeof OKR_STATUS_COLORS] || "bg-gray-500"
  );
}

function getProgressColor(percent: number): string {
  const status = getProgressStatus(percent, { onTrack: 70, atRisk: 40 });
  return getStatusBgColor(status);
}

function getKRStatusInfo(kr: KeyResult) {
  // Use task-based progress if tasks are linked, otherwise fall back to current_value
  const hasTasks = kr.tasks && kr.tasks.length > 0;
  const taskProgress = calculateKRProgressFromTasks(kr.tasks);
  const valueProgress = calculateKRProgress(
    kr.current_value,
    kr.target_value,
    kr.start_value,
  );

  // Prefer task-based progress when tasks exist
  const progress = hasTasks ? taskProgress.progress : valueProgress;

  const dueDate = kr.due_date ? new Date(kr.due_date) : null;
  const now = new Date();
  const daysUntilDue = dueDate
    ? Math.ceil((dueDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
    : null;

  let status: "on_track" | "at_risk" | "behind" | "achieved" = "on_track";

  if (progress >= 100) {
    status = "achieved";
  } else if (daysUntilDue !== null && daysUntilDue < 0) {
    status = "behind";
  } else if (progress < 30 && daysUntilDue !== null && daysUntilDue < 14) {
    status = "behind";
  } else if (progress < 50 && daysUntilDue !== null && daysUntilDue < 30) {
    status = "at_risk";
  }

  return { progress, status, daysUntilDue, taskProgress, hasTasks };
}

export function OKRCard({
  okr,
  type,
  orgSlug,
  defaultExpanded = false,
  canManage = false,
  periods = [],
}: OKRCardProps) {
  const periodName = okr.period_id
    ? (periods.find((p) => p.id === okr.period_id)?.name ?? null)
    : null;
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [showMenu, setShowMenu] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [showCloseDialog, setShowCloseDialog] = useState(false);
  const [closingRemarks, setClosingRemarks] = useState("");
  const [closingPeriodId, setClosingPeriodId] = useState(okr.period_id ?? "");
  const [isPending, startTransition] = useTransition();

  // Sync expanded state with parent's expandAll toggle
  useEffect(() => {
    setExpanded(defaultExpanded);
  }, [defaultExpanded]);

  const teamName = "team" in okr ? (okr as TeamOKR).team?.name : null;
  const krCount = okr.key_results?.length || 0;

  // Calculate OKR progress from tasks (derived, not stored)
  const derivedOkrProgress = calculateOKRProgressFromKRs(okr.key_results);

  const completedKRs =
    okr.key_results?.filter((kr) => {
      const hasTasks = kr.tasks && kr.tasks.length > 0;
      if (hasTasks) {
        const { progress } = calculateKRProgressFromTasks(kr.tasks);
        return progress >= 100;
      }
      return (
        calculateKRProgress(
          kr.current_value,
          kr.target_value,
          kr.start_value,
        ) >= 100
      );
    }).length || 0;

  const handleDelete = async () => {
    startTransition(async () => {
      const result =
        type === "company"
          ? await deleteCompanyOKR(okr.id)
          : await deleteTeamOKR(okr.id);

      if (!result.success) {
        toast.error("Failed to delete OKR", { description: result.error });
      } else {
        toast.success("OKR deleted");
      }
      setShowDeleteDialog(false);
    });
  };

  const handleClose = async () => {
    startTransition(async () => {
      // If period changed, update it first
      if (closingPeriodId !== (okr.period_id ?? "")) {
        const updateResult =
          type === "company"
            ? await updateCompanyOKR(okr.id, {
                period_id: closingPeriodId || null,
              })
            : await updateTeamOKR(okr.id, {
                period_id: closingPeriodId || null,
              });
        if (!updateResult.success) {
          toast.error("Failed to update period", {
            description: updateResult.error,
          });
          return;
        }
      }

      const result =
        type === "company"
          ? await closeCompanyOKR(okr.id, {
              closing_remarks: closingRemarks.trim() || null,
            })
          : await closeTeamOKR(okr.id, {
              closing_remarks: closingRemarks.trim() || null,
            });

      if (!result.success) {
        toast.error("Failed to close OKR", { description: result.error });
      } else {
        const unlinked = result.data?.unlinkedBlockers ?? [];
        if (unlinked.length > 0) {
          const preview = unlinked
            .slice(0, 3)
            .map((b) => `"${b.title}"`)
            .join(", ");
          const suffix =
            unlinked.length > 3 ? `, +${unlinked.length - 3} more` : "";
          toast.success("OKR closed and moved to Documentation & Records", {
            description: `${unlinked.length} open blocker${unlinked.length === 1 ? "" : "s"} unlinked — relink to an active OKR: ${preview}${suffix}`,
            duration: 10000,
          });
        } else {
          toast.success("OKR closed and moved to Documentation & Records");
        }
      }
      setShowCloseDialog(false);
      setClosingRemarks("");
    });
  };

  const isClosed = okr.status === "closed";
  const isFrozen = okr.status === "frozen";

  const handleToggleFreeze = () => {
    startTransition(async () => {
      const newStatus = isFrozen ? "active" : "frozen";
      const result =
        type === "company"
          ? await updateCompanyOKR(okr.id, { status: newStatus })
          : await updateTeamOKR(okr.id, { status: newStatus });
      if (!result.success) {
        toast.error(`Failed to ${isFrozen ? "unfreeze" : "freeze"} OKR`, {
          description: result.error,
        });
      } else {
        toast.success(isFrozen ? "OKR unfrozen" : "OKR frozen");
      }
      setShowMenu(false);
    });
  };

  const detailUrl = `/org/${orgSlug}/okrs/${okr.id}`;

  return (
    <>
      <Card className="group">
        {/* Collapsed Header - Always Visible */}
        <div
          className="flex items-center gap-2 sm:gap-3 p-3 sm:p-4 cursor-pointer hover:bg-muted/50 transition-colors"
          onClick={() => setExpanded(!expanded)}
        >
          {/* Expand Icon */}
          <div className="text-muted-foreground shrink-0">
            {expanded ? (
              <ChevronDown className="h-4 w-4 sm:h-5 sm:w-5" />
            ) : (
              <ChevronRight className="h-4 w-4 sm:h-5 sm:w-5" />
            )}
          </div>

          {/* OKR Icon */}
          <div
            className={cn(
              "shrink-0 w-8 h-8 sm:w-10 sm:h-10 rounded-lg flex items-center justify-center",
              type === "company"
                ? "bg-primary/10 text-primary"
                : "bg-info/10 text-info",
            )}
          >
            <Target className="h-4 w-4 sm:h-5 sm:w-5" />
          </div>

          {/* Title & Meta */}
          <div className="flex-1 min-w-0 overflow-hidden">
            <h3 className="font-semibold text-sm leading-tight truncate">
              {okr.objective}
            </h3>
            <div className="flex flex-wrap items-center gap-1 sm:gap-2 mt-1">
              {teamName && (
                <Badge
                  variant="outline"
                  className="text-[10px] sm:text-xs h-4 sm:h-5 px-1 sm:px-2"
                >
                  {teamName}
                </Badge>
              )}
              <Badge
                className={cn(
                  "text-[10px] sm:text-xs h-4 sm:h-5 px-1 sm:px-2",
                  getOkrStatusColor(okr.status),
                )}
              >
                {okr.status.replace("_", " ")}
              </Badge>
              {periodName && (
                <Badge
                  variant="outline"
                  className="text-[10px] sm:text-xs h-4 sm:h-5 px-1 sm:px-2 text-muted-foreground"
                >
                  <Calendar className="h-2.5 w-2.5 mr-1" />
                  {periodName}
                </Badge>
              )}
              {okr.owner && (
                <span className="hidden sm:inline text-xs text-muted-foreground truncate max-w-[100px]">
                  {okr.owner.name}
                </span>
              )}
            </div>
          </div>

          {/* Progress Circle - compact on mobile */}
          <div className="relative w-10 h-10 sm:w-12 sm:h-12 shrink-0">
            <svg className="w-10 h-10 sm:w-12 sm:h-12 transform -rotate-90">
              <circle
                cx="50%"
                cy="50%"
                r="16"
                stroke="currentColor"
                strokeWidth="3"
                fill="none"
                className="text-muted sm:hidden"
              />
              <circle
                cx="50%"
                cy="50%"
                r="16"
                stroke="currentColor"
                strokeWidth="3"
                fill="none"
                strokeDasharray={`${derivedOkrProgress * 1.005} 100.5`}
                className={cn(
                  "sm:hidden",
                  derivedOkrProgress >= 70
                    ? "text-success"
                    : derivedOkrProgress >= 40
                      ? "text-warning"
                      : "text-destructive",
                )}
              />
              <circle
                cx="24"
                cy="24"
                r="20"
                stroke="currentColor"
                strokeWidth="4"
                fill="none"
                className="text-muted hidden sm:block"
              />
              <circle
                cx="24"
                cy="24"
                r="20"
                stroke="currentColor"
                strokeWidth="4"
                fill="none"
                strokeDasharray={`${derivedOkrProgress * 1.256} 125.6`}
                className={cn(
                  "hidden sm:block",
                  derivedOkrProgress >= 70
                    ? "text-success"
                    : derivedOkrProgress >= 40
                      ? "text-warning"
                      : "text-destructive",
                )}
              />
            </svg>
            <div className="absolute inset-0 flex items-center justify-center">
              <span className="text-[10px] sm:text-xs font-bold">
                {derivedOkrProgress}%
              </span>
            </div>
          </div>

          {/* Menu Button - hidden on mobile to save space */}
          <div
            className="relative hidden sm:block"
            onClick={(e) => e.stopPropagation()}
          >
            <Button
              variant="ghost"
              size="sm"
              className="h-8 w-8 p-0 opacity-0 group-hover:opacity-100"
              onClick={() => setShowMenu(!showMenu)}
            >
              <MoreHorizontal className="h-4 w-4" />
            </Button>
            {showMenu && (
              <div className="absolute right-0 top-full mt-1 z-50 w-40 rounded-md border bg-popover p-1 shadow-md">
                {canManage && (
                  <>
                    <Link
                      href={detailUrl}
                      className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-accent"
                      onClick={() => setShowMenu(false)}
                    >
                      <Pencil className="h-4 w-4" />
                      Edit OKR
                    </Link>
                    <Link
                      href={detailUrl}
                      className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-accent"
                      onClick={() => setShowMenu(false)}
                    >
                      <Plus className="h-4 w-4" />
                      Add Key Result
                    </Link>
                    <div className="my-1 border-t" />
                  </>
                )}
                <Link
                  href={detailUrl}
                  className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-accent"
                  onClick={() => setShowMenu(false)}
                >
                  <ExternalLink className="h-4 w-4" />
                  View Details
                </Link>
                {canManage && (
                  <>
                    <div className="my-1 border-t" />
                    {!isClosed && (
                      <>
                        <button
                          className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm text-info hover:bg-accent"
                          onClick={handleToggleFreeze}
                          disabled={isPending}
                        >
                          <Snowflake className="h-4 w-4" />
                          {isFrozen ? "Unfreeze OKR" : "Freeze OKR"}
                        </button>
                        <button
                          className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm text-warning hover:bg-accent"
                          onClick={() => {
                            setShowCloseDialog(true);
                            setShowMenu(false);
                          }}
                        >
                          <Archive className="h-4 w-4" />
                          Close OKR
                        </button>
                      </>
                    )}
                    <button
                      className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm text-destructive hover:bg-accent"
                      onClick={() => {
                        setShowDeleteDialog(true);
                        setShowMenu(false);
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                      Delete OKR
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Expanded Content - Key Results */}
        {expanded && (
          <CardContent className="pt-0 pb-4 px-4 border-t">
            {okr.description && (
              <p className="text-sm text-muted-foreground mb-4 pl-8">
                {okr.description}
              </p>
            )}

            {okr.key_results && okr.key_results.length > 0 ? (
              <div className="space-y-2 pl-8">
                {okr.key_results.map((kr) => {
                  const { progress, status, taskProgress, hasTasks } =
                    getKRStatusInfo(kr);
                  return (
                    <div
                      key={kr.id}
                      className="group/kr flex items-center gap-3 rounded-lg border p-3 hover:bg-muted/30"
                    >
                      {/* Status Icon */}
                      <div className="flex-shrink-0">
                        {status === "achieved" ? (
                          <CheckCircle2 className="h-4 w-4 text-success" />
                        ) : status === "behind" ? (
                          <AlertCircle className="h-4 w-4 text-destructive" />
                        ) : status === "at_risk" ? (
                          <Clock className="h-4 w-4 text-warning" />
                        ) : (
                          <div
                            className={cn(
                              "w-4 h-4 rounded-full border-2",
                              progress > 0
                                ? "border-info bg-info/20"
                                : "border-muted-foreground",
                            )}
                          />
                        )}
                      </div>

                      {/* KR Content */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-medium truncate">
                            {kr.title}
                          </span>
                          <div className="flex items-center gap-2">
                            {/* Due Date */}
                            {kr.due_date && (
                              <span className="text-xs text-muted-foreground flex items-center gap-1">
                                <Calendar className="h-3 w-3" />
                                {new Date(kr.due_date).toLocaleDateString(
                                  "en-US",
                                  { month: "short", day: "numeric" },
                                )}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-3 mt-1">
                          <Progress
                            value={progress}
                            className="flex-1 h-1.5"
                            indicatorClassName={getProgressColor(progress)}
                          />
                          <span className="text-xs text-muted-foreground whitespace-nowrap min-w-[80px] text-right">
                            {hasTasks ? (
                              // Show task-based progress
                              <>
                                {taskProgress.done} / {taskProgress.total} tasks
                              </>
                            ) : (
                              // Fall back to value-based progress
                              <>
                                {kr.current_value} / {kr.target_value}
                                {kr.unit && ` ${kr.unit}`}
                              </>
                            )}
                          </span>
                        </div>
                        {kr.owner && (
                          <span className="text-xs text-muted-foreground mt-1 block">
                            {kr.owner.name}
                          </span>
                        )}

                        {/* Linked Tasks */}
                        {kr.tasks && kr.tasks.length > 0 && (
                          <div className="mt-2 pt-2 border-t border-dashed">
                            <div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-1.5">
                              <ListChecks className="h-3 w-3" />
                              <span>
                                {kr.tasks.length} linked task
                                {kr.tasks.length > 1 ? "s" : ""}
                              </span>
                            </div>
                            <div className="space-y-1">
                              {kr.tasks.slice(0, 3).map((task) => {
                                const statusConfig =
                                  TASK_STATUS_CONFIG[
                                    task.status as keyof typeof TASK_STATUS_CONFIG
                                  ];
                                const priorityConfig =
                                  TASK_PRIORITY_CONFIG[
                                    task.priority as keyof typeof TASK_PRIORITY_CONFIG
                                  ];
                                return (
                                  <Link
                                    key={task.id}
                                    href={`/org/${orgSlug}/tasks/${task.id}`}
                                    className="flex items-center gap-2 text-xs p-1.5 rounded bg-muted/50 hover:bg-muted transition-colors"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <Badge
                                      variant="outline"
                                      className={cn(
                                        "text-[10px] px-1 py-0",
                                        priorityConfig?.color,
                                      )}
                                    >
                                      {priorityConfig?.label || task.priority}
                                    </Badge>
                                    <span className="flex-1 truncate">
                                      {task.title}
                                    </span>
                                    <Badge
                                      variant="secondary"
                                      className={cn(
                                        "text-[10px] px-1 py-0",
                                        statusConfig?.color,
                                      )}
                                    >
                                      {statusConfig?.label || task.status}
                                    </Badge>
                                    {task.assignee && (
                                      <Avatar className="h-4 w-4">
                                        <AvatarFallback className="text-[8px]">
                                          {task.assignee.name
                                            .slice(0, 2)
                                            .toUpperCase()}
                                        </AvatarFallback>
                                      </Avatar>
                                    )}
                                  </Link>
                                );
                              })}
                              {kr.tasks.length > 3 && (
                                <div className="text-xs text-muted-foreground pl-1.5">
                                  +{kr.tasks.length - 3} more task
                                  {kr.tasks.length - 3 > 1 ? "s" : ""}
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}

                {/* Edit & Manage Link */}
                <Link
                  href={detailUrl}
                  className="flex items-center justify-center gap-2 text-sm text-primary hover:text-primary/80 py-2 mt-2 rounded-lg hover:bg-primary/5 transition-colors font-medium"
                >
                  <Pencil className="h-4 w-4" />
                  Edit OKR & Manage Key Results
                </Link>
              </div>
            ) : (
              <div className="pl-8">
                <Link
                  href={detailUrl}
                  className="flex items-center gap-2 text-sm text-primary hover:text-primary/80 font-medium"
                >
                  <Plus className="h-4 w-4" />
                  Add Key Results
                </Link>
              </div>
            )}
          </CardContent>
        )}
      </Card>

      {/* Delete Confirmation Dialog */}
      <Dialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete OKR</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Are you sure you want to delete this OKR? This will also delete all
            associated key results. This action cannot be undone.
          </p>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setShowDeleteDialog(false)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleDelete}
              disabled={isPending}
            >
              {isPending ? "Deleting..." : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Close OKR Dialog */}
      <Dialog
        open={showCloseDialog}
        onOpenChange={(o) => {
          setShowCloseDialog(o);
          if (!o) {
            setClosingRemarks("");
            setClosingPeriodId(okr.period_id ?? "");
          }
        }}
      >
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Archive className="h-5 w-5 text-warning" />
              Close OKR
            </DialogTitle>
            <p className="text-sm text-muted-foreground pt-1">
              {okr.objective}
            </p>
          </DialogHeader>

          <div className="space-y-5">
            {/* Period */}
            {periods.length > 0 && (
              <div>
                <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Period
                </label>
                <select
                  value={closingPeriodId}
                  onChange={(e) => setClosingPeriodId(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm mt-1"
                >
                  <option value="">No period</option>
                  {periods.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Key Results summary */}
            {okr.key_results && okr.key_results.length > 0 && (
              <div>
                <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Key Results
                </label>
                <div className="mt-2 space-y-2">
                  {okr.key_results.map((kr) => {
                    const { progress, status } = getKRStatusInfo(kr);
                    const statusIcon =
                      progress >= 100 ? (
                        <CheckCircle2 className="h-4 w-4 text-success shrink-0" />
                      ) : status === "behind" ? (
                        <AlertCircle className="h-4 w-4 text-destructive shrink-0" />
                      ) : (
                        <Clock className="h-4 w-4 text-warning shrink-0" />
                      );
                    const completedTasks = (kr.tasks || []).filter(
                      (t) => t.status === "done" || t.status === "completed",
                    ).length;
                    const totalTasks = (kr.tasks || []).length;
                    return (
                      <div
                        key={kr.id}
                        className="rounded-lg border bg-muted/30 p-3"
                      >
                        <div className="flex items-start gap-2">
                          {statusIcon}
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium leading-snug">
                              {kr.title}
                            </p>
                            <div className="flex items-center gap-3 mt-1.5">
                              <div className="flex-1 h-1.5 rounded-full bg-border overflow-hidden">
                                <div
                                  className={cn(
                                    "h-full rounded-full transition-all",
                                    getProgressColor(progress),
                                  )}
                                  style={{
                                    width: `${Math.min(progress, 100)}%`,
                                  }}
                                />
                              </div>
                              <span className="text-xs text-muted-foreground shrink-0 font-medium">
                                {Math.round(progress)}%
                              </span>
                              {totalTasks > 0 && (
                                <span className="text-xs text-muted-foreground shrink-0">
                                  {completedTasks}/{totalTasks} tasks
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        {/* Tasks list */}
                        {kr.tasks && kr.tasks.length > 0 && (
                          <div className="mt-2 ml-6 space-y-1">
                            {kr.tasks.map((task) => {
                              const isDone =
                                task.status === "done" ||
                                task.status === "completed";
                              return (
                                <div
                                  key={task.id}
                                  className="flex items-center gap-2"
                                >
                                  <div
                                    className={cn(
                                      "h-3 w-3 rounded-sm border shrink-0 flex items-center justify-center",
                                      isDone
                                        ? "bg-success border-success"
                                        : "border-muted-foreground/40",
                                    )}
                                  >
                                    {isDone && (
                                      <svg
                                        className="h-2 w-2 text-white"
                                        fill="none"
                                        viewBox="0 0 24 24"
                                        stroke="currentColor"
                                        strokeWidth={3}
                                      >
                                        <path
                                          strokeLinecap="round"
                                          strokeLinejoin="round"
                                          d="M5 13l4 4L19 7"
                                        />
                                      </svg>
                                    )}
                                  </div>
                                  <span
                                    className={cn(
                                      "text-xs",
                                      isDone
                                        ? "line-through text-muted-foreground"
                                        : "text-foreground",
                                    )}
                                  >
                                    {task.title}
                                  </span>
                                  {task.assignee && (
                                    <span className="text-[10px] text-muted-foreground ml-auto shrink-0">
                                      {task.assignee.name}
                                    </span>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Overall progress */}
            <div className="rounded-lg border bg-muted/20 px-4 py-3 flex items-center justify-between">
              <span className="text-sm font-medium">Overall Progress</span>
              <div className="flex items-center gap-2">
                <div className="w-24 h-2 rounded-full bg-border overflow-hidden">
                  <div
                    className={cn(
                      "h-full rounded-full",
                      getProgressColor(derivedOkrProgress),
                    )}
                    style={{ width: `${Math.min(derivedOkrProgress, 100)}%` }}
                  />
                </div>
                <span className="text-sm font-semibold">
                  {Math.round(derivedOkrProgress)}%
                </span>
                <span className="text-xs text-muted-foreground">
                  ({completedKRs}/{krCount} KRs achieved)
                </span>
              </div>
            </div>

            {/* Closing statement */}
            <div>
              <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Closing Statement
              </label>
              <textarea
                value={closingRemarks}
                onChange={(e) => setClosingRemarks(e.target.value)}
                placeholder="What was achieved? What were the key learnings? Why is this being closed?"
                rows={4}
                className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm mt-1.5 resize-none focus:outline-none focus:ring-1 focus:ring-ring"
              />
            </div>
          </div>

          <DialogFooter className="pt-2">
            <Button
              variant="outline"
              onClick={() => {
                setShowCloseDialog(false);
                setClosingRemarks("");
                setClosingPeriodId(okr.period_id ?? "");
              }}
            >
              Cancel
            </Button>
            <Button
              onClick={handleClose}
              disabled={isPending}
              className="bg-warning hover:bg-warning/90 text-warning-foreground"
            >
              {isPending ? "Closing..." : "Close OKR"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
