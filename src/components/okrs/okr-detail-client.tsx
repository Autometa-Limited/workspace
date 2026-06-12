"use client";

import { useState, useTransition, useRef, useEffect } from "react";
import Link from "next/link";
import {
  Target,
  Building2,
  Pencil,
  Plus,
  Trash2,
  Calendar,
  CheckCircle2,
  AlertCircle,
  Clock,
  Save,
  X,
  ListChecks,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import type {
  CompanyOKR,
  TeamOKR,
  KeyResult,
  LinkedTask,
} from "@/lib/types/okrs";
import {
  updateCompanyOKR,
  updateTeamOKR,
  updateKeyResult,
  deleteKeyResult,
  addKeyResult,
} from "@/lib/actions/okrs";
import { createTask } from "@/lib/actions/tasks";

// Special placeholder values for Select (empty string not allowed)
const NO_OWNER = "__no_owner__";
const UNASSIGNED = "__unassigned__";
const NO_SPRINT = "__no_sprint__";
import {
  calculateKRProgress,
  calculateKRProgressFromTasks,
  calculateOKRProgressFromKRs,
  getProgressStatus,
  getStatusBgColor,
} from "@/lib/utils/progress-helpers";
import { TASK_STATUS_CONFIG, TASK_PRIORITY_CONFIG } from "@/lib/types/tasks";
import { OKR_STATUS_COLORS } from "@/lib/constants/status-colors";

interface OKRDetailClientProps {
  okr: CompanyOKR | TeamOKR;
  type: "company" | "team";
  people: { id: string; name: string }[];
  sprints: { id: string; name: string }[];
  teams: { id: string; name: string }[];
  orgSlug: string;
  canManage?: boolean;
}

const OKR_STATUSES = [
  "draft",
  "active",
  "on_track",
  "at_risk",
  "behind",
  "achieved",
  "cancelled",
];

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

// Inline editable text component
function EditableText({
  value,
  onSave,
  placeholder,
  className,
  as = "text",
}: {
  value: string;
  onSave: (value: string) => Promise<void>;
  placeholder?: string;
  className?: string;
  as?: "text" | "textarea";
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [editValue, setEditValue] = useState(value);
  const [isSaving, setIsSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement>(null);

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      if (inputRef.current instanceof HTMLInputElement) {
        inputRef.current.select();
      }
    }
  }, [isEditing]);

  const handleSave = async () => {
    if (editValue === value) {
      setIsEditing(false);
      return;
    }
    setIsSaving(true);
    try {
      await onSave(editValue);
    } finally {
      setIsSaving(false);
      setIsEditing(false);
    }
  };

  if (isEditing) {
    const commonProps = {
      value: editValue,
      onChange: (
        e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
      ) => setEditValue(e.target.value),
      onBlur: handleSave,
      onKeyDown: (e: React.KeyboardEvent) => {
        if (e.key === "Enter" && as === "text") {
          e.preventDefault();
          handleSave();
        }
        if (e.key === "Escape") {
          setEditValue(value);
          setIsEditing(false);
        }
      },
      disabled: isSaving,
      className: cn("w-full", className),
      placeholder,
    };

    return as === "textarea" ? (
      <Textarea
        ref={inputRef as React.RefObject<HTMLTextAreaElement>}
        {...commonProps}
        rows={3}
      />
    ) : (
      <Input
        ref={inputRef as React.RefObject<HTMLInputElement>}
        {...commonProps}
      />
    );
  }

  return (
    <div
      onClick={() => {
        setEditValue(value);
        setIsEditing(true);
      }}
      className={cn(
        "cursor-pointer hover:bg-muted rounded px-2 py-1 -mx-2 -my-1 transition-colors",
        !value && "text-muted-foreground italic",
        className,
      )}
    >
      {value || placeholder || "Click to edit"}
    </div>
  );
}

// Inline editable select component
function EditableSelect({
  value,
  displayValue,
  onSave,
  children,
  placeholder,
}: {
  value: string;
  displayValue: React.ReactNode;
  onSave: (value: string) => Promise<void>;
  children: React.ReactNode;
  placeholder?: string;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const handleChange = async (newValue: string) => {
    if (newValue === value) {
      setIsOpen(false);
      return;
    }
    setIsSaving(true);
    try {
      await onSave(newValue);
    } finally {
      setIsSaving(false);
      setIsOpen(false);
    }
  };

  return (
    <Select
      value={value}
      onValueChange={handleChange}
      open={isOpen}
      onOpenChange={setIsOpen}
      disabled={isSaving}
    >
      <SelectTrigger className="border-0 shadow-none h-auto p-0 hover:bg-muted rounded px-1 -mx-1 font-normal justify-start gap-1 min-w-0 max-w-full">
        <span className="truncate min-w-0">
          {displayValue || (
            <span className="text-muted-foreground italic">
              {placeholder || "None"}
            </span>
          )}
        </span>
      </SelectTrigger>
      <SelectContent>{children}</SelectContent>
    </Select>
  );
}

export function OKRDetailClient({
  okr,
  type,
  people,
  sprints,
  teams,
  orgSlug,
  canManage = false,
}: OKRDetailClientProps) {
  const [isPending, startTransition] = useTransition();

  // Add KR State
  const [showAddKR, setShowAddKR] = useState(false);
  const [krTitle, setKrTitle] = useState("");
  const [krNotes, setKrNotes] = useState("");
  const [krTargetValue, setKrTargetValue] = useState("");
  const [krStartValue, setKrStartValue] = useState("0");
  const [krUnit, setKrUnit] = useState("");
  const [krOwnerId, setKrOwnerId] = useState(NO_OWNER);
  const [krDueDate, setKrDueDate] = useState("");

  // Edit KR State
  const [editingKR, setEditingKR] = useState<KeyResult | null>(null);
  const [editKrTitle, setEditKrTitle] = useState("");
  const [editKrNotes, setEditKrNotes] = useState("");
  const [editKrCurrentValue, setEditKrCurrentValue] = useState("");
  const [editKrTargetValue, setEditKrTargetValue] = useState("");
  const [editKrUnit, setEditKrUnit] = useState("");
  const [editKrOwnerId, setEditKrOwnerId] = useState(NO_OWNER);

  // Delete KR State
  const [deletingKR, setDeletingKR] = useState<KeyResult | null>(null);

  // Add Task State
  const [addingTaskToKR, setAddingTaskToKR] = useState<KeyResult | null>(null);
  const [taskTitle, setTaskTitle] = useState("");
  const [taskPriority, setTaskPriority] = useState("p2");
  const [taskAssigneeId, setTaskAssigneeId] = useState(UNASSIGNED);
  const [taskSprintId, setTaskSprintId] = useState(NO_SPRINT);
  const NO_TEAM = "__no_team__";
  const okrTeamId = type === "team" ? (okr as TeamOKR).team_id : null;
  const [taskTeamId, setTaskTeamId] = useState(okrTeamId || NO_TEAM);

  const teamName = "team" in okr ? (okr as TeamOKR).team?.name : null;
  const parentOkr =
    "parent_okr" in okr
      ? (okr as TeamOKR & { parent_okr?: { id: string; objective: string } })
          .parent_okr
      : null;

  const saveOKRField = async (field: string, value: string | null) => {
    const updateFn = type === "company" ? updateCompanyOKR : updateTeamOKR;
    const result = await updateFn(okr.id, { [field]: value });

    if (!result.success) {
      toast.error("Failed to update", { description: result.error });
    } else {
      toast.success("Updated");
    }
  };

  const handleAddKR = async () => {
    if (!krTitle || !krTargetValue) return;
    startTransition(async () => {
      const result = await addKeyResult(type, okr.id, {
        title: krTitle,
        notes: krNotes || undefined,
        target_value: parseFloat(krTargetValue),
        start_value: parseFloat(krStartValue) || 0,
        unit: krUnit || undefined,
        owner_id: krOwnerId === NO_OWNER ? undefined : krOwnerId,
        due_date: krDueDate || undefined,
      });

      if (!result.success) {
        toast.error("Failed to add key result", { description: result.error });
      } else {
        toast.success("Key result added");
        setKrTitle("");
        setKrNotes("");
        setKrTargetValue("");
        setKrStartValue("0");
        setKrUnit("");
        setKrOwnerId(NO_OWNER);
        setKrDueDate("");
        setShowAddKR(false);
      }
    });
  };

  const openEditKR = (kr: KeyResult) => {
    setEditKrTitle(kr.title);
    setEditKrNotes(kr.notes || "");
    setEditKrCurrentValue(kr.current_value.toString());
    setEditKrTargetValue(kr.target_value.toString());
    setEditKrUnit(kr.unit || "");
    setEditKrOwnerId(kr.owner_id || NO_OWNER);
    setEditingKR(kr);
  };

  const handleUpdateKR = async () => {
    if (!editingKR) return;
    startTransition(async () => {
      const result = await updateKeyResult(type, editingKR.id, {
        title: editKrTitle,
        notes: editKrNotes || null,
        target_value: parseFloat(editKrTargetValue),
        current_value: parseFloat(editKrCurrentValue),
        unit: editKrUnit || undefined,
        owner_id: editKrOwnerId === NO_OWNER ? null : editKrOwnerId,
      });

      if (!result.success) {
        toast.error("Failed to update key result", {
          description: result.error,
        });
      } else {
        toast.success("Key result updated");
        setEditingKR(null);
      }
    });
  };

  const handleDeleteKR = async () => {
    if (!deletingKR) return;
    startTransition(async () => {
      const result = await deleteKeyResult(type, deletingKR.id);
      if (!result.success) {
        toast.error("Failed to delete key result", {
          description: result.error,
        });
      } else {
        toast.success("Key result deleted");
        setDeletingKR(null);
      }
    });
  };

  const handleQuickUpdateProgress = async (kr: KeyResult, newValue: number) => {
    startTransition(async () => {
      const result = await updateKeyResult(type, kr.id, {
        current_value: newValue,
      });

      if (!result.success) {
        toast.error("Failed to update progress", { description: result.error });
      } else {
        toast.success("Progress updated");
      }
    });
  };

  const handleAddTask = async () => {
    if (!addingTaskToKR || !taskTitle.trim()) return;
    const resolvedTeamId =
      okrTeamId || (taskTeamId !== NO_TEAM ? taskTeamId : undefined);
    if (!resolvedTeamId) {
      toast.error("Please select a team");
      return;
    }
    startTransition(async () => {
      const result = await createTask({
        title: taskTitle.trim(),
        priority: taskPriority,
        team_id: resolvedTeamId,
        assignee_id: taskAssigneeId === UNASSIGNED ? undefined : taskAssigneeId,
        sprint_id: taskSprintId === NO_SPRINT ? undefined : taskSprintId,
        team_kr_id: type === "team" ? addingTaskToKR.id : undefined,
        company_kr_id: type === "company" ? addingTaskToKR.id : undefined,
      });

      if (!result.success) {
        toast.error("Failed to create task", { description: result.error });
      } else {
        toast.success("Task created");
        setTaskTitle("");
        setTaskPriority("p2");
        setTaskAssigneeId(UNASSIGNED);
        setTaskSprintId(NO_SPRINT);
        setTaskTeamId(okrTeamId || NO_TEAM);
        setAddingTaskToKR(null);
      }
    });
  };

  return (
    <div className="space-y-6">
      {/* OKR Header Card */}
      <Card>
        <CardHeader className="pb-4">
          <div className="flex items-start gap-4">
            <div
              className={cn(
                "flex-shrink-0 w-12 h-12 rounded-lg flex items-center justify-center",
                type === "company"
                  ? "bg-primary/10 text-primary"
                  : "bg-info/10 text-info",
              )}
            >
              {type === "company" ? (
                <Building2 className="h-6 w-6" />
              ) : (
                <Target className="h-6 w-6" />
              )}
            </div>
            <div className="flex-1 space-y-3">
              {/* Badges row */}
              <div className="flex items-center gap-2 flex-wrap">
                {teamName && (
                  <Badge variant="outline" className="text-xs">
                    {teamName}
                  </Badge>
                )}
                {canManage ? (
                  <EditableSelect
                    value={okr.status}
                    displayValue={
                      <Badge
                        className={cn("text-xs", getOkrStatusColor(okr.status))}
                      >
                        {okr.status.replace("_", " ")}
                      </Badge>
                    }
                    onSave={(v) => saveOKRField("status", v)}
                  >
                    {OKR_STATUSES.map((s) => (
                      <SelectItem key={s} value={s}>
                        {s.replace("_", " ")}
                      </SelectItem>
                    ))}
                  </EditableSelect>
                ) : (
                  <Badge
                    className={cn(
                      "text-xs text-white",
                      getOkrStatusColor(okr.status),
                    )}
                  >
                    {okr.status.replace("_", " ")}
                  </Badge>
                )}
              </div>

              {/* Objective */}
              {canManage ? (
                <EditableText
                  value={okr.objective}
                  onSave={(v) => saveOKRField("objective", v)}
                  placeholder="Enter objective..."
                  className="text-xl font-semibold"
                />
              ) : (
                <h1 className="text-xl font-semibold">{okr.objective}</h1>
              )}

              {/* Description */}
              {canManage ? (
                <EditableText
                  value={okr.description || ""}
                  onSave={(v) => saveOKRField("description", v || null)}
                  placeholder="Add a description..."
                  className="text-muted-foreground"
                  as="textarea"
                />
              ) : (
                okr.description && (
                  <p className="text-muted-foreground">{okr.description}</p>
                )
              )}

              {/* Meta row - Owner and Parent */}
              <div className="flex items-center gap-4 text-sm">
                <div className="flex items-center gap-2">
                  <span className="text-muted-foreground">Owner:</span>
                  {canManage ? (
                    <EditableSelect
                      value={okr.owner_id || NO_OWNER}
                      displayValue={
                        okr.owner ? (
                          <span className="flex items-center gap-1.5">
                            <Avatar className="h-5 w-5">
                              <AvatarFallback className="text-[10px]">
                                {okr.owner.name.slice(0, 2).toUpperCase()}
                              </AvatarFallback>
                            </Avatar>
                            {okr.owner.name}
                          </span>
                        ) : null
                      }
                      placeholder="Unassigned"
                      onSave={(v) =>
                        saveOKRField("owner_id", v === NO_OWNER ? null : v)
                      }
                    >
                      <SelectItem value={NO_OWNER}>Unassigned</SelectItem>
                      {people.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.name}
                        </SelectItem>
                      ))}
                    </EditableSelect>
                  ) : okr.owner ? (
                    <span className="flex items-center gap-1.5">
                      <Avatar className="h-5 w-5">
                        <AvatarFallback className="text-[10px]">
                          {okr.owner.name.slice(0, 2).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      {okr.owner.name}
                    </span>
                  ) : (
                    <span className="text-muted-foreground italic">
                      Unassigned
                    </span>
                  )}
                </div>
                {parentOkr && (
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <span>Aligned to:</span>
                    <Link
                      href={`/org/${orgSlug}/okrs/${parentOkr.id}`}
                      className="hover:underline"
                    >
                      {parentOkr.objective}
                    </Link>
                  </div>
                )}
              </div>
            </div>
          </div>
        </CardHeader>
        <CardContent className="pt-0">
          {/* Progress Overview - derived from tasks */}
          {(() => {
            const derivedProgress = calculateOKRProgressFromKRs(
              okr.key_results,
            );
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

            return (
              <div className="flex items-center gap-4 pt-4 border-t">
                <div className="flex-1">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-sm font-medium">
                      Overall Progress
                    </span>
                    <span className="text-sm font-bold">
                      {derivedProgress}%
                    </span>
                  </div>
                  <Progress
                    value={derivedProgress}
                    className="h-2"
                    indicatorClassName={getProgressColor(derivedProgress)}
                  />
                </div>
                <div className="text-sm text-muted-foreground">
                  {completedKRs}/{okr.key_results?.length || 0} KRs complete
                </div>
              </div>
            );
          })()}
        </CardContent>
      </Card>

      {/* Key Results */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-lg">Key Results</CardTitle>
          {canManage && (
            <Button size="sm" onClick={() => setShowAddKR(true)}>
              <Plus className="h-4 w-4 mr-1" />
              Add Key Result
            </Button>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          {okr.key_results && okr.key_results.length > 0 ? (
            okr.key_results.map((kr) => {
              const { progress, status, taskProgress, hasTasks } =
                getKRStatusInfo(kr);
              return (
                <div key={kr.id} className="border rounded-lg p-4 space-y-3">
                  {/* KR Header */}
                  <div className="flex items-start justify-between">
                    <div className="flex items-start gap-3">
                      <div className="flex-shrink-0 mt-0.5">
                        {status === "achieved" ? (
                          <CheckCircle2 className="h-5 w-5 text-success" />
                        ) : status === "behind" ? (
                          <AlertCircle className="h-5 w-5 text-destructive" />
                        ) : status === "at_risk" ? (
                          <Clock className="h-5 w-5 text-warning" />
                        ) : (
                          <div
                            className={cn(
                              "w-5 h-5 rounded-full border-2",
                              progress > 0
                                ? "border-info bg-info/20"
                                : "border-muted-foreground",
                            )}
                          />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <h4 className="font-medium">{kr.title}</h4>
                        {kr.notes && (
                          <p className="text-sm text-muted-foreground mt-1 whitespace-pre-wrap">
                            {kr.notes}
                          </p>
                        )}
                        <div className="flex items-center gap-3 mt-1 text-sm text-muted-foreground">
                          {kr.owner && <span>{kr.owner.name}</span>}
                          {kr.due_date && (
                            <span className="flex items-center gap-1">
                              <Calendar className="h-3 w-3" />
                              {new Date(kr.due_date).toLocaleDateString(
                                "en-US",
                                {
                                  month: "short",
                                  day: "numeric",
                                },
                              )}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    {canManage && (
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openEditKR(kr)}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-destructive"
                          onClick={() => setDeletingKR(kr)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    )}
                  </div>

                  {/* Progress Bar with task-based or value-based progress */}
                  <div className="flex items-center gap-4">
                    <div className="flex-1">
                      <Progress
                        value={progress}
                        className="h-2"
                        indicatorClassName={getProgressColor(progress)}
                      />
                    </div>
                    {hasTasks ? (
                      // Show task-based progress (read-only, derived from tasks)
                      <div className="text-sm text-muted-foreground whitespace-nowrap">
                        {taskProgress.done} / {taskProgress.total} tasks done
                      </div>
                    ) : (
                      // Show value-based progress with inline update
                      <div className="flex items-center gap-2">
                        <Input
                          type="number"
                          value={kr.current_value}
                          onChange={(e) => {
                            const newValue = parseFloat(e.target.value);
                            if (!isNaN(newValue)) {
                              handleQuickUpdateProgress(kr, newValue);
                            }
                          }}
                          className="w-20 h-8 text-sm"
                        />
                        <span className="text-sm text-muted-foreground">
                          / {kr.target_value} {kr.unit}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Linked Tasks */}
                  <div className="pt-3 border-t">
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                        <ListChecks className="h-4 w-4" />
                        <span>
                          {kr.tasks?.length || 0} linked task
                          {(kr.tasks?.length || 0) !== 1 ? "s" : ""}
                        </span>
                      </div>
                      <Button variant="ghost" size="sm" asChild>
                        <Link
                          href={`/org/${orgSlug}/tasks?newTask=1&kr=${kr.id}`}
                        >
                          <Plus className="h-3 w-3 mr-1" />
                          Create Task
                        </Link>
                      </Button>
                    </div>
                    {kr.tasks && kr.tasks.length > 0 && (
                      <div className="space-y-1">
                        {kr.tasks.map((task) => {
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
                              className="flex items-center gap-2 p-2 rounded hover:bg-muted/50 transition-colors"
                            >
                              <Badge
                                variant="outline"
                                className={cn(
                                  "text-[10px] px-1.5 py-0",
                                  priorityConfig?.color,
                                )}
                              >
                                {priorityConfig?.label || task.priority}
                              </Badge>
                              <span className="flex-1 text-sm truncate">
                                {task.title}
                              </span>
                              <Badge
                                variant="secondary"
                                className={cn(
                                  "text-[10px] px-1.5 py-0",
                                  statusConfig?.color,
                                )}
                              >
                                {statusConfig?.label || task.status}
                              </Badge>
                              {task.assignee && (
                                <Avatar className="h-5 w-5">
                                  <AvatarFallback className="text-[9px]">
                                    {task.assignee.name
                                      .slice(0, 2)
                                      .toUpperCase()}
                                  </AvatarFallback>
                                </Avatar>
                              )}
                            </Link>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          ) : (
            <div className="text-center py-8 text-muted-foreground">
              <Target className="h-12 w-12 mx-auto mb-3 opacity-20" />
              <p>No key results yet</p>
              {canManage && (
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-3"
                  onClick={() => setShowAddKR(true)}
                >
                  <Plus className="h-4 w-4 mr-1" />
                  Add your first key result
                </Button>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add Key Result Dialog */}
      <Dialog open={showAddKR} onOpenChange={setShowAddKR}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Key Result</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="text-sm font-medium">Title *</label>
              <Input
                value={krTitle}
                onChange={(e) => setKrTitle(e.target.value)}
                placeholder="e.g., Increase revenue to $100K"
                className="mt-1"
              />
            </div>
            <div>
              <label className="text-sm font-medium">Notes</label>
              <Textarea
                value={krNotes}
                onChange={(e) => setKrNotes(e.target.value)}
                placeholder="Additional details, context, or how this will be measured..."
                className="mt-1 resize-none"
                rows={3}
              />
            </div>
            <div className="grid grid-cols-3 gap-4">
              <div>
                <label className="text-sm font-medium">Start Value</label>
                <Input
                  type="number"
                  value={krStartValue}
                  onChange={(e) => setKrStartValue(e.target.value)}
                  placeholder="0"
                  className="mt-1"
                />
              </div>
              <div>
                <label className="text-sm font-medium">Target Value *</label>
                <Input
                  type="number"
                  value={krTargetValue}
                  onChange={(e) => setKrTargetValue(e.target.value)}
                  placeholder="100"
                  className="mt-1"
                />
              </div>
              <div>
                <label className="text-sm font-medium">Unit</label>
                <Input
                  value={krUnit}
                  onChange={(e) => setKrUnit(e.target.value)}
                  placeholder="e.g., %, $"
                  className="mt-1"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-sm font-medium">Owner</label>
                <Select value={krOwnerId} onValueChange={setKrOwnerId}>
                  <SelectTrigger className="mt-1">
                    <SelectValue placeholder="Select owner..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_OWNER}>No owner</SelectItem>
                    {people.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-sm font-medium">Due Date</label>
                <Input
                  type="date"
                  value={krDueDate}
                  onChange={(e) => setKrDueDate(e.target.value)}
                  className="mt-1"
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAddKR(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleAddKR}
              disabled={isPending || !krTitle || !krTargetValue}
            >
              {isPending ? "Adding..." : "Add Key Result"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Key Result Dialog */}
      <Dialog
        open={!!editingKR}
        onOpenChange={(open) => !open && setEditingKR(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Key Result</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="text-sm font-medium">Title *</label>
              <Input
                value={editKrTitle}
                onChange={(e) => setEditKrTitle(e.target.value)}
                className="mt-1"
              />
            </div>
            <div>
              <label className="text-sm font-medium">Notes</label>
              <Textarea
                value={editKrNotes}
                onChange={(e) => setEditKrNotes(e.target.value)}
                placeholder="Additional details, context, or how this will be measured..."
                className="mt-1 resize-none"
                rows={3}
              />
            </div>
            <div className="grid grid-cols-3 gap-4">
              <div>
                <label className="text-sm font-medium">Current Value</label>
                <Input
                  type="number"
                  value={editKrCurrentValue}
                  onChange={(e) => setEditKrCurrentValue(e.target.value)}
                  className="mt-1"
                />
              </div>
              <div>
                <label className="text-sm font-medium">Target Value *</label>
                <Input
                  type="number"
                  value={editKrTargetValue}
                  onChange={(e) => setEditKrTargetValue(e.target.value)}
                  className="mt-1"
                />
              </div>
              <div>
                <label className="text-sm font-medium">Unit</label>
                <Input
                  value={editKrUnit}
                  onChange={(e) => setEditKrUnit(e.target.value)}
                  className="mt-1"
                />
              </div>
            </div>
            <div>
              <label className="text-sm font-medium">Owner</label>
              <Select value={editKrOwnerId} onValueChange={setEditKrOwnerId}>
                <SelectTrigger className="mt-1">
                  <SelectValue placeholder="Select owner..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_OWNER}>No owner</SelectItem>
                  {people.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingKR(null)}>
              Cancel
            </Button>
            <Button onClick={handleUpdateKR} disabled={isPending}>
              {isPending ? "Saving..." : "Save Changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add Task Dialog */}
      <Dialog
        open={!!addingTaskToKR}
        onOpenChange={(open) => !open && setAddingTaskToKR(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Task to Key Result</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="text-sm font-medium">Task Title *</label>
              <Input
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="What needs to be done?"
                className="mt-1"
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-sm font-medium">Priority</label>
                <Select value={taskPriority} onValueChange={setTaskPriority}>
                  <SelectTrigger className="mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(TASK_PRIORITY_CONFIG).map(
                      ([key, config]) => (
                        <SelectItem key={key} value={key}>
                          {config.label}
                        </SelectItem>
                      ),
                    )}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-sm font-medium">Assignee</label>
                <Select
                  value={taskAssigneeId}
                  onValueChange={setTaskAssigneeId}
                >
                  <SelectTrigger className="mt-1">
                    <SelectValue placeholder="Select assignee..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={UNASSIGNED}>Unassigned</SelectItem>
                    {people.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            {type === "company" && (
              <div>
                <label className="text-sm font-medium">Team *</label>
                <Select value={taskTeamId} onValueChange={setTaskTeamId}>
                  <SelectTrigger className="mt-1">
                    <SelectValue placeholder="Select team..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_TEAM}>Select team...</SelectItem>
                    {teams.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div>
              <label className="text-sm font-medium">Sprint</label>
              <Select value={taskSprintId} onValueChange={setTaskSprintId}>
                <SelectTrigger className="mt-1">
                  <SelectValue placeholder="Select sprint..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_SPRINT}>No sprint</SelectItem>
                  {sprints.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddingTaskToKR(null)}>
              Cancel
            </Button>
            <Button
              onClick={handleAddTask}
              disabled={isPending || !taskTitle.trim()}
            >
              {isPending ? "Creating..." : "Create Task"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Key Result Confirmation Dialog */}
      <Dialog
        open={!!deletingKR}
        onOpenChange={(open) => !open && setDeletingKR(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Key Result</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Are you sure you want to delete this key result?
            </p>
            {deletingKR && (
              <div className="p-3 rounded-lg bg-muted">
                <p className="font-medium">{deletingKR.title}</p>
                <p className="text-sm text-muted-foreground mt-1">
                  Progress: {deletingKR.current_value} /{" "}
                  {deletingKR.target_value} {deletingKR.unit}
                </p>
              </div>
            )}
            <p className="text-sm text-destructive">
              All tasks linked to this key result will also be archived. This
              action cannot be undone.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeletingKR(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleDeleteKR}
              disabled={isPending}
            >
              {isPending ? "Deleting..." : "Delete Key Result"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
