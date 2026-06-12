"use client";

import {
  useState,
  useTransition,
  useRef,
  useEffect,
  useCallback,
  useMemo,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Trash2,
  Target,
  Building2,
  ExternalLink,
  Plus,
  Link as LinkIcon,
  Tag,
  Clock,
  CheckCircle2,
  Circle,
  X,
  Search,
  Calendar,
  HelpCircle,
} from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { getTagColor } from "@/lib/tag-color";
import { toast } from "sonner";
import {
  updateTask,
  deleteTask,
  createTaskLink,
  deleteTaskLink,
  createTaskReference,
  deleteTaskReference,
  searchTasks,
  createTask,
  moveTaskToStage,
} from "@/lib/actions/tasks";
import type { PipelineStage } from "@/lib/types/pipelines";
import {
  TaskWithRelations,
  TASK_STATUS_CONFIG,
  TASK_PRIORITY_CONFIG,
  TASK_LINK_TYPE_CONFIG,
  REFERENCE_TYPE_CONFIG,
  TaskStatus,
  TaskLinkType,
} from "@/lib/types/tasks";
import { KeyResultCombobox } from "@/components/ui/key-result-combobox";
import { SprintHistoryCard } from "./sprint-history-card";
import { TaskHats } from "./task-hats";
import { TaskCustomFields } from "./task-custom-fields";
import { TaskAttachments } from "./task-attachments";
import { TaskDocument } from "./task-document";
import { TaskGroomingCard } from "./task-grooming-card";
import { WorkspaceDocLink } from "./workspace-doc-link";
import { DeliveryLinks } from "./delivery-links";
import type { TaskWorkspaceRefView } from "@/lib/types/task-workspace-refs";
import type {
  CustomFieldDefinition,
  TaskCustomFieldValue,
} from "@/lib/types/pipelines";
import { TaskSprintHistoryEntry } from "@/lib/types/sprint-history";
import { useOrgConfig } from "@/contexts/org-config-context";
import { ReportBlockerDialog } from "@/components/blockers/report-blocker-dialog";

interface KeyResultOption {
  id: string;
  title: string;
  type: "company" | "team";
  okr_objective: string;
  okr_id: string;
  team_name?: string;
}

interface TaskDetailClientProps {
  task: TaskWithRelations;
  people: { id: string; name: string }[];
  sprints: { id: string; name: string }[];
  keyResults: KeyResultOption[];
  teams: { id: string; name: string }[];
  orgSlug: string;
  sprintHistory?: TaskSprintHistoryEntry[];
  pipelineStages?: PipelineStage[];
  deliveryRefs?: TaskWorkspaceRefView[];
  customFieldDefs?: CustomFieldDefinition[];
  customFieldValues?: TaskCustomFieldValue[];
}

const UNASSIGNED = "__unassigned__";
const NO_SPRINT = "__no_sprint__";
const NO_TEAM = "__no_team__";

// Click-to-edit text field
function EditableText({
  value,
  onSave,
  placeholder,
  className,
  inputClassName,
  multiline = false,
}: {
  value: string;
  onSave: (value: string) => Promise<void>;
  placeholder?: string;
  className?: string;
  inputClassName?: string;
  multiline?: boolean;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [editValue, setEditValue] = useState(value);
  const [isSaving, setIsSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement>(null);

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

  const handleSave = async () => {
    if (editValue.trim() === value) {
      setIsEditing(false);
      return;
    }
    setIsSaving(true);
    try {
      await onSave(editValue.trim());
      setIsEditing(false);
    } catch {
      setEditValue(value);
    } finally {
      setIsSaving(false);
    }
  };

  const handleCancel = () => {
    setEditValue(value);
    setIsEditing(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !multiline) {
      e.preventDefault();
      handleSave();
    }
    if (e.key === "Escape") {
      handleCancel();
    }
  };

  if (isEditing) {
    return (
      <div className="flex items-start gap-1">
        {multiline ? (
          <Textarea
            ref={inputRef as React.RefObject<HTMLTextAreaElement>}
            value={editValue}
            onChange={(e) => setEditValue(e.target.value)}
            onKeyDown={handleKeyDown}
            onBlur={handleSave}
            className={cn("min-h-[80px]", inputClassName)}
            disabled={isSaving}
          />
        ) : (
          <Input
            ref={inputRef as React.RefObject<HTMLInputElement>}
            value={editValue}
            onChange={(e) => setEditValue(e.target.value)}
            onKeyDown={handleKeyDown}
            onBlur={handleSave}
            className={inputClassName}
            disabled={isSaving}
          />
        )}
      </div>
    );
  }

  return (
    <div
      onClick={() => {
        setEditValue(value);
        setIsEditing(true);
      }}
      className={cn(
        "cursor-pointer rounded px-1 -mx-1 hover:bg-muted transition-colors",
        !value && "text-muted-foreground italic",
        className,
      )}
    >
      {value || placeholder || "Click to add..."}
    </div>
  );
}

// Click-to-edit select field
function EditableSelect({
  value,
  displayValue,
  onSave,
  children,
  placeholder,
  className,
}: {
  value: string;
  displayValue: React.ReactNode;
  onSave: (value: string) => Promise<void>;
  children: React.ReactNode;
  placeholder?: string;
  className?: string;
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
      <SelectTrigger
        className={cn(
          "border-0 shadow-none h-auto p-0 hover:bg-muted rounded px-1 -mx-1 font-normal justify-start gap-0 min-w-0 max-w-full",
          className,
        )}
      >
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

function SearchableSprintSelect({
  value,
  currentName,
  sprints,
  onSave,
}: {
  value: string;
  currentName?: string;
  sprints: { id: string; name: string }[];
  onSave: (value: string) => Promise<void>;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sprints;
    return sprints.filter((s) => s.name.toLowerCase().includes(q));
  }, [sprints, query]);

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
      setQuery("");
    }
  };

  return (
    <Select
      value={value}
      onValueChange={handleChange}
      open={isOpen}
      onOpenChange={(open) => {
        setIsOpen(open);
        if (!open) setQuery("");
      }}
      disabled={isSaving}
    >
      <SelectTrigger className="border-0 shadow-none h-auto p-0 hover:bg-muted rounded px-1 -mx-1 font-normal justify-start gap-0 min-w-0 max-w-full">
        <span className="truncate min-w-0">
          {currentName ? (
            <span className="text-sm text-primary truncate">{currentName}</span>
          ) : (
            <span className="text-muted-foreground italic">None</span>
          )}
        </span>
      </SelectTrigger>
      <SelectContent>
        <div className="p-1 sticky top-0 bg-popover z-10">
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.stopPropagation()}
            placeholder="Search sprints..."
            className="h-8 text-sm"
            autoFocus
          />
        </div>
        <SelectItem value={NO_SPRINT}>None</SelectItem>
        {filtered.length === 0 ? (
          <div className="px-2 py-3 text-xs text-muted-foreground text-center">
            No sprints match
          </div>
        ) : (
          filtered.map((sprint) => (
            <SelectItem key={sprint.id} value={sprint.id}>
              {sprint.name}
            </SelectItem>
          ))
        )}
      </SelectContent>
    </Select>
  );
}

// Editable tags component
function EditableTags({
  tags,
  onSave,
}: {
  tags: string[];
  onSave: (tags: string[]) => Promise<void>;
}) {
  const [isAdding, setIsAdding] = useState(false);
  const [newTag, setNewTag] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isAdding && inputRef.current) {
      inputRef.current.focus();
    }
  }, [isAdding]);

  const handleAddTag = async () => {
    const trimmed = newTag.trim();
    if (!trimmed || tags.includes(trimmed)) {
      setIsAdding(false);
      setNewTag("");
      return;
    }
    try {
      await onSave([...tags, trimmed]);
      setNewTag("");
      setIsAdding(false);
    } catch {
      // Error handling done in parent
    }
  };

  const handleRemoveTag = async (tagToRemove: string) => {
    await onSave(tags.filter((t) => t !== tagToRemove));
  };

  return (
    <div className="flex flex-wrap gap-1 items-center">
      {tags.map((tag) => {
        const c = getTagColor(tag);
        return (
          <span
            key={tag}
            className="text-xs gap-1 pr-1 pl-2 py-0.5 inline-flex items-center rounded-full border font-bold group"
            style={{
              backgroundColor: c.bg,
              borderColor: c.border,
              color: c.fg,
            }}
          >
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: c.fg }}
            />
            {tag}
            <button
              onClick={() => handleRemoveTag(tag)}
              className="opacity-0 group-hover:opacity-100 transition-opacity"
              style={{ color: c.fg }}
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        );
      })}
      {isAdding ? (
        <Input
          ref={inputRef}
          value={newTag}
          onChange={(e) => setNewTag(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              handleAddTag();
            }
            if (e.key === "Escape") {
              setIsAdding(false);
              setNewTag("");
            }
          }}
          onBlur={handleAddTag}
          className="h-6 w-24 text-xs"
          placeholder="Add tag..."
        />
      ) : (
        <button
          onClick={() => setIsAdding(true)}
          className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-0.5"
        >
          <Plus className="h-3 w-3" />
          Add
        </button>
      )}
    </div>
  );
}

// Task search component for linking
function TaskSearch({
  excludeTaskId,
  onSelect,
  onClose,
}: {
  excludeTaskId: string;
  onSelect: (task: { id: string; title: string }) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<
    { id: string; title: string; status: string }[]
  >([]);
  const [isSearching, setIsSearching] = useState(false);

  const doSearch = useCallback(
    async (searchQuery: string) => {
      if (!searchQuery.trim()) {
        setResults([]);
        return;
      }
      setIsSearching(true);
      const data = await searchTasks(searchQuery, excludeTaskId);
      setResults(data);
      setIsSearching(false);
    },
    [excludeTaskId],
  );

  useEffect(() => {
    const timer = setTimeout(() => doSearch(query), 300);
    return () => clearTimeout(timer);
  }, [query, doSearch]);

  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search tasks..."
          className="pl-8"
          autoFocus
        />
      </div>
      <div className="max-h-48 overflow-y-auto space-y-1">
        {isSearching && (
          <p className="text-sm text-muted-foreground text-center py-2">
            Searching...
          </p>
        )}
        {!isSearching && results.length === 0 && query && (
          <p className="text-sm text-muted-foreground text-center py-2">
            No tasks found
          </p>
        )}
        {results.map((result) => (
          <button
            key={result.id}
            onClick={() => onSelect(result)}
            className="w-full text-left p-2 hover:bg-muted rounded-md flex items-center gap-2"
          >
            <Badge
              variant="secondary"
              className={cn(
                "text-xs",
                TASK_STATUS_CONFIG[result.status as TaskStatus]?.color,
              )}
            >
              {TASK_STATUS_CONFIG[result.status as TaskStatus]?.label ||
                result.status}
            </Badge>
            <span className="text-sm truncate">{result.title}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

// Format date for display
function formatDate(dateString: string | null, includeTime = false) {
  if (!dateString) return null;
  const date = new Date(dateString);
  if (includeTime) {
    return date.toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  }
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

// Format relative time
function formatRelativeTime(dateString: string) {
  const date = new Date(dateString);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return "just now";
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;
  return formatDate(dateString);
}

export function TaskDetailClient({
  task,
  people,
  sprints,
  keyResults,
  teams,
  orgSlug,
  sprintHistory = [],
  pipelineStages = [],
  deliveryRefs = [],
  customFieldDefs = [],
  customFieldValues = [],
}: TaskDetailClientProps) {
  const router = useRouter();
  const { field, singular, teamModuleEnabled } = useOrgConfig();
  const ft = task.team_id ?? null; // field labels resolve for this task's team
  // Delivery-system cards are opt-in per team (default off).
  const showDelivery = teamModuleEnabled("Delivery", ft);
  const showHats = teamModuleEnabled("Hats", ft);
  const [isPending, startTransition] = useTransition();
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [showLinkDialog, setShowLinkDialog] = useState(false);
  const [showReferenceDialog, setShowReferenceDialog] = useState(false);
  const [showSubtaskInput, setShowSubtaskInput] = useState(false);
  const [newSubtaskTitle, setNewSubtaskTitle] = useState("");
  const [selectedLinkType, setSelectedLinkType] =
    useState<TaskLinkType>("relates_to");
  const [newRefType, setNewRefType] = useState("other");
  const [newRefUrl, setNewRefUrl] = useState("");
  const [newRefTitle, setNewRefTitle] = useState("");
  const subtaskInputRef = useRef<HTMLInputElement>(null);

  // Blocker dialog state
  const [blockerDialogOpen, setBlockerDialogOpen] = useState(false);

  const statusConfig = TASK_STATUS_CONFIG[task.status];
  const priorityConfig = TASK_PRIORITY_CONFIG[task.priority];

  // When the task's team uses a custom pipeline, the Status field shows
  // pipeline stages (e.g. "QA / Staging") instead of the raw task status.
  const hasPipeline = pipelineStages.length > 0;
  const currentStage =
    pipelineStages.find((s) => s.id === task.pipeline_stage_id) || null;

  const linkedKR = task.team_kr || task.company_kr;
  const linkedKRType = task.team_kr
    ? "team"
    : task.company_kr
      ? "company"
      : null;

  const saveField = async (field: string, value: unknown) => {
    const result = await updateTask(task.id, { [field]: value });
    if (!result.success) {
      toast.error("Failed to update", { description: result.error });
      throw new Error(result.error);
    }
    toast.success("Updated");
  };

  // Handle status change - intercept "blocked" to show blocker dialog
  const handleStatusChange = async (newStatus: string) => {
    if (newStatus === "blocked") {
      setBlockerDialogOpen(true);
      return;
    }
    await saveField("status", newStatus);
  };

  // Move the task to a pipeline stage (also updates the mapped status).
  const handleStageChange = async (stageId: string) => {
    const stage = pipelineStages.find((s) => s.id === stageId);
    if (stage?.maps_to_status === "blocked") {
      setBlockerDialogOpen(true);
      return;
    }
    const result = await moveTaskToStage(task.id, stageId);
    if (!result.success) {
      toast.error("Failed to move stage", { description: result.error });
      throw new Error(result.error);
    }
    toast.success("Stage updated");
    router.refresh();
  };

  const handleDelete = async () => {
    startTransition(async () => {
      const result = await deleteTask(task.id);
      if (!result.success) {
        toast.error("Failed to delete task", { description: result.error });
      } else {
        toast.success("Task deleted");
        router.push(`/org/${orgSlug}/tasks`);
      }
    });
  };

  const handleAddSubtask = async () => {
    if (!newSubtaskTitle.trim()) {
      setShowSubtaskInput(false);
      return;
    }
    const result = await createTask({
      title: newSubtaskTitle.trim(),
      parent_task_id: task.id,
      team_id: task.team_id,
      status: "todo",
      priority: task.priority,
    });
    if (!result.success) {
      toast.error("Failed to create subtask", { description: result.error });
    } else {
      toast.success("Subtask created");
      setNewSubtaskTitle("");
      setShowSubtaskInput(false);
    }
  };

  const handleAddLink = async (targetTask: { id: string; title: string }) => {
    const result = await createTaskLink({
      source_task_id: task.id,
      target_task_id: targetTask.id,
      link_type: selectedLinkType,
    });
    if (!result.success) {
      toast.error("Failed to link task", { description: result.error });
    } else {
      toast.success("Task linked");
      setShowLinkDialog(false);
    }
  };

  const handleRemoveLink = async (linkId: string) => {
    const result = await deleteTaskLink(linkId);
    if (!result.success) {
      toast.error("Failed to remove link", { description: result.error });
    } else {
      toast.success("Link removed");
    }
  };

  const handleAddReference = async () => {
    if (!newRefUrl.trim()) {
      toast.error("URL is required");
      return;
    }
    const result = await createTaskReference({
      task_id: task.id,
      type: newRefType,
      url: newRefUrl.trim(),
      title: newRefTitle.trim() || null,
    });
    if (!result.success) {
      toast.error("Failed to add reference", { description: result.error });
    } else {
      toast.success("Reference added");
      setShowReferenceDialog(false);
      setNewRefUrl("");
      setNewRefTitle("");
      setNewRefType("other");
    }
  };

  const handleRemoveReference = async (refId: string) => {
    const result = await deleteTaskReference(refId);
    if (!result.success) {
      toast.error("Failed to remove reference", { description: result.error });
    } else {
      toast.success("Reference removed");
    }
  };

  useEffect(() => {
    if (showSubtaskInput && subtaskInputRef.current) {
      subtaskInputRef.current.focus();
    }
  }, [showSubtaskInput]);

  const getDueDateDisplay = () => {
    if (!task.due_date) return null;
    const dueDate = new Date(task.due_date);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const diffDays = Math.ceil(
      (dueDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24),
    );

    const formatted = dueDate.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year:
        dueDate.getFullYear() !== today.getFullYear() ? "numeric" : undefined,
    });

    if (diffDays < 0) {
      return { text: formatted, color: "text-destructive" };
    } else if (diffDays <= 2) {
      return { text: formatted, color: "text-warning" };
    }
    return { text: formatted, color: "" };
  };

  const dueDateDisplay = getDueDateDisplay();

  return (
    <div className="flex flex-col lg:flex-row gap-6 lg:gap-8">
      {/* Details Sidebar - Shows first on mobile */}
      <div className="w-full lg:w-80 lg:order-2 lg:flex-shrink-0">
        <Card className="overflow-hidden">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm font-medium">Details</CardTitle>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-destructive hover:text-destructive"
                onClick={() => setShowDeleteDialog(true)}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {/* Status */}
            <div className="grid grid-cols-[100px_1fr] items-center gap-2">
              <span className="text-sm text-muted-foreground">
                {field("Tasks", "Status", ft)}
              </span>
              {hasPipeline ? (
                <EditableSelect
                  value={currentStage?.id ?? ""}
                  displayValue={
                    <Badge
                      variant="secondary"
                      className={cn(
                        "text-xs",
                        (currentStage?.maps_to_status &&
                          TASK_STATUS_CONFIG[
                            currentStage.maps_to_status as TaskStatus
                          ]?.color) ||
                          statusConfig.color,
                      )}
                    >
                      {currentStage?.name ?? "No stage"}
                    </Badge>
                  }
                  onSave={handleStageChange}
                >
                  {pipelineStages.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </EditableSelect>
              ) : (
                <EditableSelect
                  value={task.status}
                  displayValue={
                    <Badge
                      variant="secondary"
                      className={cn("text-xs", statusConfig.color)}
                    >
                      {statusConfig.label}
                    </Badge>
                  }
                  onSave={handleStatusChange}
                >
                  {Object.entries(TASK_STATUS_CONFIG).map(([key, config]) => (
                    <SelectItem
                      key={key}
                      value={key}
                      disabled={task.status === "done" && key === "in_progress"}
                    >
                      {config.label}
                    </SelectItem>
                  ))}
                </EditableSelect>
              )}
            </div>

            {/* Priority */}
            <div className="grid grid-cols-[100px_1fr] items-center gap-2">
              <span className="text-sm text-muted-foreground">
                {field("Tasks", "Priority", ft)}
              </span>
              <EditableSelect
                value={task.priority}
                displayValue={
                  <Badge
                    variant="outline"
                    className={cn("text-xs", priorityConfig.color)}
                  >
                    {priorityConfig.label}
                  </Badge>
                }
                onSave={(v) => saveField("priority", v)}
              >
                {Object.entries(TASK_PRIORITY_CONFIG).map(([key, config]) => (
                  <SelectItem key={key} value={key}>
                    {config.label}
                  </SelectItem>
                ))}
              </EditableSelect>
            </div>

            {/* Team */}
            <div className="grid grid-cols-[100px_1fr] items-center gap-2">
              <span className="text-sm text-muted-foreground">Team</span>
              <EditableSelect
                value={task.team_id || NO_TEAM}
                displayValue={
                  task.team ? (
                    <span className="text-sm">{task.team.name}</span>
                  ) : null
                }
                placeholder="None"
                onSave={(v) => saveField("team_id", v === NO_TEAM ? null : v)}
              >
                <SelectItem value={NO_TEAM} disabled>
                  Select a team...
                </SelectItem>
                {teams.map((team) => (
                  <SelectItem key={team.id} value={team.id}>
                    {team.name}
                  </SelectItem>
                ))}
              </EditableSelect>
            </div>

            {/* Assignee */}
            <div className="grid grid-cols-[100px_1fr] items-center gap-2">
              <span className="text-sm text-muted-foreground">
                {field("Tasks", "Assignee", ft)}
              </span>
              {task.status === "done" ? (
                <div className="flex items-center gap-2 px-1">
                  {task.assignee ? (
                    <>
                      <Avatar className="h-5 w-5">
                        <AvatarFallback className="text-[10px]">
                          {task.assignee.name.slice(0, 2).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      <span className="text-sm truncate">
                        {task.assignee.name}
                      </span>
                    </>
                  ) : (
                    <span className="text-sm text-muted-foreground italic">
                      None
                    </span>
                  )}
                </div>
              ) : (
                <EditableSelect
                  value={task.assignee_id || UNASSIGNED}
                  displayValue={
                    task.assignee ? (
                      <div className="flex items-center gap-2">
                        <Avatar className="h-5 w-5">
                          <AvatarFallback className="text-[10px]">
                            {task.assignee.name.slice(0, 2).toUpperCase()}
                          </AvatarFallback>
                        </Avatar>
                        <span className="text-sm truncate">
                          {task.assignee.name}
                        </span>
                      </div>
                    ) : null
                  }
                  placeholder="None"
                  onSave={(v) =>
                    saveField("assignee_id", v === UNASSIGNED ? null : v)
                  }
                >
                  <SelectItem value={UNASSIGNED}>Unassigned</SelectItem>
                  {people.map((person) => (
                    <SelectItem key={person.id} value={person.id}>
                      {person.name}
                    </SelectItem>
                  ))}
                </EditableSelect>
              )}
            </div>

            {/* Sprint */}
            <div className="grid grid-cols-[100px_1fr] items-center gap-2">
              <span className="text-sm text-muted-foreground">
                {singular("Sprints")}
              </span>
              <SearchableSprintSelect
                value={task.sprint_id || NO_SPRINT}
                currentName={task.sprint?.name}
                sprints={sprints}
                onSave={(v) =>
                  saveField("sprint_id", v === NO_SPRINT ? null : v)
                }
              />
            </div>

            {/* Start Date */}
            <div className="grid grid-cols-[100px_1fr] items-center gap-2">
              <span className="text-sm text-muted-foreground">Start date</span>
              <Input
                type="date"
                value={task.start_date || ""}
                onChange={(e) =>
                  saveField("start_date", e.target.value || null)
                }
                className={cn(
                  "border-0 shadow-none h-8 px-1 text-sm bg-transparent hover:bg-muted rounded w-full",
                  !task.start_date && "text-muted-foreground",
                )}
              />
            </div>

            {/* Due Date */}
            <div className="grid grid-cols-[100px_1fr] items-center gap-2">
              <span className="text-sm text-muted-foreground">Due date</span>
              {task.status === "done" ? (
                <span
                  className={cn(
                    "text-sm px-1",
                    dueDateDisplay?.color,
                    !task.due_date && "text-muted-foreground italic",
                  )}
                >
                  {dueDateDisplay?.text || "None"}
                </span>
              ) : (
                <Input
                  type="date"
                  value={task.due_date || ""}
                  onChange={(e) =>
                    saveField("due_date", e.target.value || null)
                  }
                  className={cn(
                    "border-0 shadow-none h-8 px-1 text-sm bg-transparent hover:bg-muted rounded w-full",
                    dueDateDisplay?.color,
                    !task.due_date && "text-muted-foreground",
                  )}
                />
              )}
            </div>

            {/* Estimated Hours */}
            <div className="grid grid-cols-[100px_1fr] items-center gap-2">
              <span className="text-sm text-muted-foreground">Estimate</span>
              <div className="flex items-center gap-1">
                <EditableText
                  value={task.estimated_hours?.toString() || ""}
                  onSave={async (v) => {
                    const num = v ? parseFloat(v) : null;
                    await saveField("estimated_hours", num);
                  }}
                  placeholder="None"
                  className="text-sm"
                  inputClassName="w-20 h-7 text-sm"
                />
                {task.estimated_hours && (
                  <span className="text-sm text-muted-foreground">hours</span>
                )}
              </div>
            </div>

            {/* Story Points */}
            <div className="grid grid-cols-[100px_1fr] items-center gap-2">
              <span className="text-sm text-muted-foreground inline-flex items-center gap-1">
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
              </span>
              <EditableText
                value={task.story_points?.toString() || ""}
                onSave={async (v) => {
                  const num = v ? parseFloat(v) : null;
                  await saveField("story_points", num);
                }}
                placeholder="None"
                className="text-sm"
                inputClassName="w-20 h-7 text-sm"
              />
            </div>

            {/* Actual Hours */}
            <div className="grid grid-cols-[100px_1fr] items-center gap-2">
              <span className="text-sm text-muted-foreground flex items-center gap-1">
                <Clock className="h-3 w-3" />
                Actual
              </span>
              <div className="flex items-center gap-1">
                <EditableText
                  value={task.actual_hours?.toString() || ""}
                  onSave={async (v) => {
                    const num = v ? parseFloat(v) : null;
                    await saveField("actual_hours", num);
                  }}
                  placeholder="None"
                  className="text-sm"
                  inputClassName="w-20 h-7 text-sm"
                />
                {task.actual_hours && (
                  <span className="text-sm text-muted-foreground">hours</span>
                )}
              </div>
            </div>

            {/* Tags */}
            <div className="grid grid-cols-[100px_1fr] items-start gap-2">
              <span className="text-sm text-muted-foreground flex items-center gap-1 pt-1">
                <Tag className="h-3 w-3" />
                Tags
              </span>
              <EditableTags
                tags={task.tags || []}
                onSave={async (tags) => {
                  await saveField("tags", tags.length > 0 ? tags : null);
                }}
              />
            </div>

            {/* Key Result */}
            <div className="grid grid-cols-[100px_1fr] items-start gap-2 overflow-hidden">
              <span className="text-sm text-muted-foreground pt-2">
                Key Result
              </span>
              <KeyResultCombobox
                value={task.team_kr_id || task.company_kr_id || null}
                keyResults={keyResults}
                placeholder="None"
                onChange={async (v) => {
                  const kr = v ? keyResults.find((k) => k.id === v) : null;
                  if (!v || !kr) {
                    const result = await updateTask(task.id, {
                      team_kr_id: null,
                      company_kr_id: null,
                    });
                    if (result.success) toast.success("Updated");
                    else
                      toast.error("Failed to update", {
                        description: result.error,
                      });
                  } else if (kr.type === "team") {
                    const result = await updateTask(task.id, {
                      team_kr_id: v,
                      company_kr_id: null,
                    });
                    if (result.success) toast.success("Updated");
                    else
                      toast.error("Failed to update", {
                        description: result.error,
                      });
                  } else {
                    const result = await updateTask(task.id, {
                      team_kr_id: null,
                      company_kr_id: v,
                    });
                    if (result.success) toast.success("Updated");
                    else
                      toast.error("Failed to update", {
                        description: result.error,
                      });
                  }
                }}
              />
            </div>

            {/* Separator for metadata */}
            <div className="pt-3 border-t space-y-3">
              {/* Created by */}
              {task.created_by_person && (
                <div className="grid grid-cols-[100px_1fr] items-center gap-2">
                  <span className="text-sm text-muted-foreground">
                    {field("Tasks", "Reporter", ft)}
                  </span>
                  <div className="flex items-center gap-2">
                    <Avatar className="h-5 w-5">
                      <AvatarFallback className="text-[10px]">
                        {task.created_by_person.name.slice(0, 2).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <span className="text-sm truncate">
                      {task.created_by_person.name}
                    </span>
                  </div>
                </div>
              )}

              {/* Completed At (read-only) */}
              {task.completed_at && (
                <div className="grid grid-cols-[100px_1fr] items-center gap-2">
                  <span className="text-sm text-muted-foreground">
                    Completed
                  </span>
                  <span className="text-sm text-success">
                    {formatDate(task.completed_at, true)}
                  </span>
                </div>
              )}

              {/* Created At */}
              <div className="grid grid-cols-[100px_1fr] items-center gap-2">
                <span className="text-sm text-muted-foreground">Created</span>
                <span className="text-sm text-muted-foreground">
                  {formatDate(task.created_at, true)}
                </span>
              </div>

              {/* Updated At */}
              <div className="grid grid-cols-[100px_1fr] items-center gap-2">
                <span className="text-sm text-muted-foreground">Updated</span>
                <span className="text-sm text-muted-foreground">
                  {formatDate(task.updated_at, true)}
                </span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Main Content - Shows second on mobile */}
      <div className="flex-1 min-w-0 space-y-6 lg:order-1">
        {/* Title */}
        <EditableText
          value={task.title}
          onSave={async (v) => {
            if (v && v.trim()) await saveField("title", v.trim());
          }}
          placeholder="Task title..."
          className="text-2xl font-bold"
        />

        {/* Description */}
        <div>
          <h3 className="text-sm font-medium text-muted-foreground mb-2">
            Description
          </h3>
          <EditableText
            value={task.description || ""}
            onSave={(v) => saveField("description", v || null)}
            placeholder="Add a description..."
            className="text-sm whitespace-pre-wrap"
            multiline
          />
        </div>

        {/* Document — the artifact body (BRD / requirements / feature spec).
            Lives natively on the OKR ticket, not in a Workspace page. */}
        <TaskDocument taskId={task.id} initial={task.document_md} />

        {/* Grooming — latest AI readiness verdict (written by the agent). */}
        <TaskGroomingCard grooming={task.grooming} />

        {/* Attachments — uploaded files (.md / PDF / images). Each shows as a
            file you can open; PDFs also preview inline. */}
        <TaskAttachments taskId={task.id} initial={task.attachments ?? []} />

        {/* Custom Fields — the team's pipeline fields, filled in per item.
            Renders nothing when the team has no custom fields defined. */}
        <TaskCustomFields
          taskId={task.id}
          defs={customFieldDefs}
          initialValues={customFieldValues}
        />

        {/* Subtasks Section */}
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                Subtasks ({task.subtasks?.length || 0})
              </CardTitle>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowSubtaskInput(true)}
                className="h-7 px-2"
              >
                <Plus className="h-4 w-4 mr-1" />
                Add
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            {showSubtaskInput && (
              <div className="flex items-center gap-2">
                <Input
                  ref={subtaskInputRef}
                  value={newSubtaskTitle}
                  onChange={(e) => setNewSubtaskTitle(e.target.value)}
                  placeholder="Subtask title..."
                  className="flex-1"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddSubtask();
                    }
                    if (e.key === "Escape") {
                      setShowSubtaskInput(false);
                      setNewSubtaskTitle("");
                    }
                  }}
                />
                <Button size="sm" onClick={handleAddSubtask}>
                  Add
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setShowSubtaskInput(false);
                    setNewSubtaskTitle("");
                  }}
                >
                  Cancel
                </Button>
              </div>
            )}
            {(task.subtasks || []).length === 0 && !showSubtaskInput ? (
              <p className="text-sm text-muted-foreground italic">
                No subtasks yet
              </p>
            ) : (
              (task.subtasks || []).map((subtask) => (
                <Link
                  key={subtask.id}
                  href={`/org/${orgSlug}/tasks/${subtask.id}`}
                  className="flex items-center gap-2 p-2 hover:bg-muted rounded-md group"
                >
                  {subtask.status === "done" ? (
                    <CheckCircle2 className="h-4 w-4 text-success flex-shrink-0" />
                  ) : (
                    <Circle className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                  )}
                  <span
                    className={cn(
                      "text-sm truncate flex-1",
                      subtask.status === "done" &&
                        "line-through text-muted-foreground",
                    )}
                  >
                    {subtask.title}
                  </span>
                  <Badge
                    variant="secondary"
                    className={cn(
                      "text-xs",
                      TASK_STATUS_CONFIG[subtask.status]?.color,
                    )}
                  >
                    {TASK_STATUS_CONFIG[subtask.status]?.label}
                  </Badge>
                </Link>
              ))
            )}
          </CardContent>
        </Card>

        {/* Task Links Section */}
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                Task Links ({task.task_links?.length || 0})
              </CardTitle>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowLinkDialog(true)}
                className="h-7 px-2"
              >
                <LinkIcon className="h-4 w-4 mr-1" />
                Link
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            {(task.task_links || []).length === 0 ? (
              <p className="text-sm text-muted-foreground italic">
                No linked tasks
              </p>
            ) : (
              (task.task_links || []).map((link) => {
                const config =
                  TASK_LINK_TYPE_CONFIG[link.link_type as TaskLinkType];
                const isSource = link.source_task_id === task.id;
                return (
                  <div
                    key={link.id}
                    className="flex items-center gap-2 p-2 hover:bg-muted rounded-md group"
                  >
                    <span className={cn("text-xs font-medium", config?.color)}>
                      {isSource ? config?.label : config?.inverseLabel}
                    </span>
                    <Link
                      href={`/org/${orgSlug}/tasks/${link.linked_task?.id}`}
                      className="text-sm text-primary hover:underline truncate flex-1"
                    >
                      {link.linked_task?.title}
                    </Link>
                    {link.linked_task && (
                      <Badge
                        variant="secondary"
                        className={cn(
                          "text-xs",
                          TASK_STATUS_CONFIG[
                            link.linked_task.status as TaskStatus
                          ]?.color,
                        )}
                      >
                        {
                          TASK_STATUS_CONFIG[
                            link.linked_task.status as TaskStatus
                          ]?.label
                        }
                      </Badge>
                    )}
                    <button
                      onClick={() => handleRemoveLink(link.id)}
                      className="opacity-0 group-hover:opacity-100 transition-opacity text-muted-foreground hover:text-destructive"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>

        {/* External References Section */}
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                External References ({task.task_references?.length || 0})
              </CardTitle>
              <div className="flex items-center gap-1">
                <WorkspaceDocLink
                  taskId={task.id}
                  orgSlug={orgSlug}
                  defaultTitle={task.title}
                />
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowReferenceDialog(true)}
                  className="h-7 px-2"
                >
                  <ExternalLink className="h-4 w-4 mr-1" />
                  Add
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            {(task.task_references || []).length === 0 ? (
              <p className="text-sm text-muted-foreground italic">
                No external references
              </p>
            ) : (
              (task.task_references || []).map((ref) => {
                const typeConfig =
                  REFERENCE_TYPE_CONFIG[ref.type] ||
                  REFERENCE_TYPE_CONFIG.other;
                return (
                  <div
                    key={ref.id}
                    className="flex items-center gap-2 p-2 hover:bg-muted rounded-md group"
                  >
                    <Badge variant="outline" className="text-xs">
                      {typeConfig.label}
                    </Badge>
                    <a
                      href={ref.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm text-primary hover:underline truncate flex-1"
                    >
                      {ref.title || ref.url}
                    </a>
                    <ExternalLink className="h-3 w-3 text-muted-foreground" />
                    <button
                      onClick={() => handleRemoveReference(ref.id)}
                      className="opacity-0 group-hover:opacity-100 transition-opacity text-muted-foreground hover:text-destructive"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>

        {/* Linked Key Result Card */}
        {linkedKR && (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                Linked Key Result
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex items-start gap-3">
                <div
                  className={cn(
                    "flex-shrink-0 w-8 h-8 rounded-lg flex items-center justify-center",
                    linkedKRType === "company"
                      ? "bg-primary/10 text-primary"
                      : "bg-info/10 text-info",
                  )}
                >
                  {linkedKRType === "company" ? (
                    <Building2 className="h-4 w-4" />
                  ) : (
                    <Target className="h-4 w-4" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-sm">{linkedKR.title}</p>
                  {linkedKR.okr && (
                    <p className="text-xs text-muted-foreground mt-1">
                      OKR: {linkedKR.okr.objective}
                    </p>
                  )}
                  {linkedKR.period && (
                    <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
                      <Calendar className="h-3 w-3" />
                      {linkedKR.period.name}
                    </p>
                  )}
                  <Link
                    href={`/org/${orgSlug}/okrs/${linkedKR.okr_id}`}
                    className="inline-flex items-center gap-1 text-xs text-primary hover:underline mt-2"
                  >
                    <ExternalLink className="h-3 w-3" />
                    View OKR
                  </Link>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Delivery context — Product / Client / BRD … (workspace records).
            Opt-in per team (Settings → Modules → Delivery). */}
        {showDelivery && (
          <DeliveryLinks
            taskId={task.id}
            refs={deliveryRefs}
            orgSlug={orgSlug}
          />
        )}

        {/* Hats / Roles — opt-in per team; hat list resolves per team too. */}
        {showHats && (
          <TaskHats taskId={task.id} teamId={ft} people={people} />
        )}

        {/* Sprint History Card */}
        <SprintHistoryCard history={sprintHistory} />
      </div>

      {/* Delete Dialog */}
      <Dialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Task</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete this task? This action cannot be
              undone.
            </DialogDescription>
          </DialogHeader>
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

      {/* Link Task Dialog */}
      <Dialog open={showLinkDialog} onOpenChange={setShowLinkDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Link Task</DialogTitle>
            <DialogDescription>
              Create a relationship between this task and another task.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Link Type</label>
              <Select
                value={selectedLinkType}
                onValueChange={(v) => setSelectedLinkType(v as TaskLinkType)}
              >
                <SelectTrigger>
                  <span>{TASK_LINK_TYPE_CONFIG[selectedLinkType]?.label}</span>
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(TASK_LINK_TYPE_CONFIG).map(
                    ([key, config]) => (
                      <SelectItem key={key} value={key}>
                        {config.label}
                      </SelectItem>
                    ),
                  )}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Target Task</label>
              <TaskSearch
                excludeTaskId={task.id}
                onSelect={handleAddLink}
                onClose={() => setShowLinkDialog(false)}
              />
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Add Reference Dialog */}
      <Dialog open={showReferenceDialog} onOpenChange={setShowReferenceDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add External Reference</DialogTitle>
            <DialogDescription>
              Link to an external resource like Notion, Jira, Figma, or any URL.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Type</label>
              <Select value={newRefType} onValueChange={setNewRefType}>
                <SelectTrigger>
                  <span>
                    {REFERENCE_TYPE_CONFIG[newRefType]?.label || "Link"}
                  </span>
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(REFERENCE_TYPE_CONFIG).map(
                    ([key, config]) => (
                      <SelectItem key={key} value={key}>
                        {config.label}
                      </SelectItem>
                    ),
                  )}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">URL</label>
              <Input
                value={newRefUrl}
                onChange={(e) => setNewRefUrl(e.target.value)}
                placeholder="https://..."
                type="url"
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">
                Title{" "}
                <span className="text-muted-foreground font-normal">
                  (optional)
                </span>
              </label>
              <Input
                value={newRefTitle}
                onChange={(e) => setNewRefTitle(e.target.value)}
                placeholder="Display title"
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setShowReferenceDialog(false);
                setNewRefUrl("");
                setNewRefTitle("");
              }}
            >
              Cancel
            </Button>
            <Button onClick={handleAddReference}>Add Reference</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Blocker Dialog - shown when changing task status to blocked */}
      <ReportBlockerDialog
        open={blockerDialogOpen}
        onOpenChange={setBlockerDialogOpen}
        teams={teams}
        preSelectedTask={{
          id: task.id,
          title: task.title,
          status: task.status,
        }}
        onCancel={() => setBlockerDialogOpen(false)}
        onSuccess={() => setBlockerDialogOpen(false)}
      />
    </div>
  );
}
