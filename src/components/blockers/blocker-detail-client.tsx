"use client";

import { useState, useTransition, useRef, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useOrgConfig } from "@/contexts/org-config-context";
import {
  Trash2,
  FileText,
  Users,
  User,
  Calendar,
  Clock,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
} from "lucide-react";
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
import { toast } from "sonner";
import {
  updateBlocker,
  deleteBlocker,
  resolveBlockerAndRestoreTask,
} from "@/lib/actions/blockers";
import {
  BlockerWithRelations,
  BLOCKER_STATUS_CONFIG,
  BLOCKER_PRIORITY_CONFIG,
  BlockerStatus,
  BlockerPriority,
  getBlockerAge,
  getResolutionDeadline,
} from "@/lib/types/blockers";

interface BlockerDetailClientProps {
  blocker: BlockerWithRelations;
  people: { id: string; name: string }[];
  teams: { id: string; name: string }[];
  orgSlug: string;
}

const UNASSIGNED = "__unassigned__";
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

export function BlockerDetailClient({
  blocker,
  people,
  teams,
  orgSlug,
}: BlockerDetailClientProps) {
  const router = useRouter();
  const { singular } = useOrgConfig();
  const T = singular("Tasks");
  const tLow = T.toLowerCase();
  const [isPending, startTransition] = useTransition();
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [showResolveDialog, setShowResolveDialog] = useState(false);
  const [resolutionNotes, setResolutionNotes] = useState(
    blocker.resolution_notes || "",
  );

  const statusConfig = BLOCKER_STATUS_CONFIG[blocker.status];
  const priorityConfig = BLOCKER_PRIORITY_CONFIG[blocker.priority];
  const age = getBlockerAge(blocker.created_at);
  const deadline = getResolutionDeadline(blocker.target_resolution_date);

  const isResolved =
    blocker.status === "resolved" || blocker.status === "cancelled";

  const saveField = async (field: string, value: unknown) => {
    const result = await updateBlocker(blocker.id, { [field]: value });
    if (!result.success) {
      toast.error("Failed to update", { description: result.error });
      throw new Error(result.error);
    }
    toast.success("Updated");
  };

  const handleDelete = async () => {
    startTransition(async () => {
      const result = await deleteBlocker(blocker.id);
      if (!result.success) {
        toast.error("Failed to delete blocker", { description: result.error });
      } else {
        toast.success("Blocker deleted");
        router.push(`/org/${orgSlug}/blockers`);
      }
    });
  };

  const handleResolve = async () => {
    startTransition(async () => {
      const result = await resolveBlockerAndRestoreTask(
        blocker.id,
        resolutionNotes || undefined,
        true, // Restore task status
      );
      if (!result.success) {
        toast.error("Failed to resolve blocker", { description: result.error });
      } else {
        toast.success("Blocker resolved", {
          description: blocker.task
            ? `${T} status has been restored`
            : undefined,
        });
        setShowResolveDialog(false);
      }
    });
  };

  return (
    <div className="flex gap-8">
      {/* Main Content - Left Side */}
      <div className="flex-1 min-w-0 space-y-6">
        {/* Title */}
        <div>
          <h2 className="text-2xl font-semibold">
            <EditableText
              value={blocker.title}
              onSave={(v) => saveField("title", v)}
              placeholder="Blocker title..."
              className="text-2xl font-semibold"
            />
          </h2>
        </div>

        {/* Description */}
        <div>
          <h3 className="text-sm font-medium text-muted-foreground mb-2">
            Description
          </h3>
          <EditableText
            value={blocker.description || ""}
            onSave={(v) => saveField("description", v || null)}
            placeholder="Add a description..."
            className="text-sm whitespace-pre-wrap"
            multiline
          />
        </div>

        {/* Linked Task */}
        {blocker.task && (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                Linked {T}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <Link
                href={`/org/${orgSlug}/tasks/${blocker.task.id}`}
                className="flex items-center gap-3 p-3 rounded-lg border hover:bg-muted transition-colors"
              >
                <FileText className="h-5 w-5 text-muted-foreground" />
                <div className="flex-1 min-w-0">
                  <p className="font-medium truncate">{blocker.task.title}</p>
                  <p className="text-xs text-muted-foreground">
                    Previous status: {blocker.previous_task_status || "Unknown"}
                  </p>
                </div>
                <ArrowRight className="h-4 w-4 text-muted-foreground" />
              </Link>
            </CardContent>
          </Card>
        )}

        {/* Team Blocking Info */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Blocking Relationship
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Blocked Team */}
            <div className="grid grid-cols-[120px_1fr] items-center gap-2">
              <span className="text-sm text-muted-foreground flex items-center gap-1">
                <Users className="h-3.5 w-3.5" />
                Blocked Team
              </span>
              <EditableSelect
                value={blocker.blocked_team_id || NO_TEAM}
                displayValue={
                  blocker.blocked_team ? (
                    <span className="text-sm">{blocker.blocked_team.name}</span>
                  ) : null
                }
                placeholder="None"
                onSave={(v) =>
                  saveField("blocked_team_id", v === NO_TEAM ? null : v)
                }
              >
                <SelectItem value={NO_TEAM}>None</SelectItem>
                {teams.map((team) => (
                  <SelectItem key={team.id} value={team.id}>
                    {team.name}
                  </SelectItem>
                ))}
              </EditableSelect>
            </div>

            {/* Blocking Team */}
            <div className="grid grid-cols-[120px_1fr] items-center gap-2">
              <span className="text-sm text-muted-foreground flex items-center gap-1">
                <Users className="h-3.5 w-3.5" />
                Blocking Team
              </span>
              <EditableSelect
                value={blocker.blocking_team_id || NO_TEAM}
                displayValue={
                  blocker.blocking_team ? (
                    <span className="text-sm">
                      {blocker.blocking_team.name}
                    </span>
                  ) : null
                }
                placeholder="None"
                onSave={(v) =>
                  saveField("blocking_team_id", v === NO_TEAM ? null : v)
                }
              >
                <SelectItem value={NO_TEAM}>None</SelectItem>
                {teams.map((team) => (
                  <SelectItem key={team.id} value={team.id}>
                    {team.name}
                  </SelectItem>
                ))}
              </EditableSelect>
            </div>

            {/* Blocking Person */}
            <div className="grid grid-cols-[120px_1fr] items-center gap-2">
              <span className="text-sm text-muted-foreground flex items-center gap-1">
                <User className="h-3.5 w-3.5" />
                Blocking Person
              </span>
              <EditableSelect
                value={blocker.blocking_person_id || UNASSIGNED}
                displayValue={
                  blocker.blocking_person ? (
                    <div className="flex items-center gap-2">
                      <Avatar className="h-5 w-5">
                        <AvatarFallback className="text-[10px]">
                          {blocker.blocking_person.name
                            .slice(0, 2)
                            .toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      <span className="text-sm">
                        {blocker.blocking_person.name}
                      </span>
                    </div>
                  ) : null
                }
                placeholder="None"
                onSave={(v) =>
                  saveField("blocking_person_id", v === UNASSIGNED ? null : v)
                }
              >
                <SelectItem value={UNASSIGNED}>None</SelectItem>
                {people.map((person) => (
                  <SelectItem key={person.id} value={person.id}>
                    {person.name}
                  </SelectItem>
                ))}
              </EditableSelect>
            </div>
          </CardContent>
        </Card>

        {/* Resolution Notes (for resolved blockers) */}
        {isResolved && (
          <Card className="border-green-200 bg-green-50 dark:border-green-900 dark:bg-green-950 dark:text-green-100">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-green-700 dark:text-green-300 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4" />
                Resolution Notes
              </CardTitle>
            </CardHeader>
            <CardContent>
              <EditableText
                value={blocker.resolution_notes || ""}
                onSave={(v) => saveField("resolution_notes", v || null)}
                placeholder="Add resolution notes..."
                className="text-sm whitespace-pre-wrap"
                multiline
              />
            </CardContent>
          </Card>
        )}
      </div>

      {/* Details Sidebar - Right Side */}
      <div className="w-80 flex-shrink-0 overflow-hidden">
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
              <span className="text-sm text-muted-foreground">Status</span>
              <EditableSelect
                value={blocker.status}
                displayValue={
                  <Badge
                    variant="secondary"
                    className={cn("text-xs", statusConfig.color)}
                  >
                    {statusConfig.label}
                  </Badge>
                }
                onSave={(v) => saveField("status", v)}
              >
                {Object.entries(BLOCKER_STATUS_CONFIG).map(([key, config]) => (
                  <SelectItem key={key} value={key}>
                    {config.label}
                  </SelectItem>
                ))}
              </EditableSelect>
            </div>

            {/* Priority */}
            <div className="grid grid-cols-[100px_1fr] items-center gap-2">
              <span className="text-sm text-muted-foreground">Priority</span>
              <EditableSelect
                value={blocker.priority}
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
                {Object.entries(BLOCKER_PRIORITY_CONFIG).map(
                  ([key, config]) => (
                    <SelectItem key={key} value={key}>
                      {config.label}
                    </SelectItem>
                  ),
                )}
              </EditableSelect>
            </div>

            {/* Owner */}
            <div className="grid grid-cols-[100px_1fr] items-center gap-2">
              <span className="text-sm text-muted-foreground">Owner</span>
              <EditableSelect
                value={blocker.owner_id || UNASSIGNED}
                displayValue={
                  blocker.owner ? (
                    <div className="flex items-center gap-2">
                      <Avatar className="h-5 w-5">
                        <AvatarFallback className="text-[10px]">
                          {blocker.owner.name.slice(0, 2).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      <span className="text-sm">{blocker.owner.name}</span>
                    </div>
                  ) : (
                    <span className="text-warning flex items-center gap-1 text-sm">
                      <AlertTriangle className="h-3 w-3" />
                      Unassigned
                    </span>
                  )
                }
                placeholder="Unassigned"
                onSave={(v) =>
                  saveField("owner_id", v === UNASSIGNED ? null : v)
                }
              >
                <SelectItem value={UNASSIGNED}>Unassigned</SelectItem>
                {people.map((person) => (
                  <SelectItem key={person.id} value={person.id}>
                    {person.name}
                  </SelectItem>
                ))}
              </EditableSelect>
            </div>

            {/* Target Resolution Date */}
            <div className="grid grid-cols-[100px_1fr] items-center gap-2">
              <span className="text-sm text-muted-foreground">Target Date</span>
              <Input
                type="date"
                value={blocker.target_resolution_date || ""}
                onChange={(e) =>
                  saveField("target_resolution_date", e.target.value || null)
                }
                className={cn(
                  "border-0 shadow-none h-8 px-1 text-sm bg-transparent hover:bg-muted rounded w-full",
                  deadline?.isOverdue && "text-destructive",
                  !blocker.target_resolution_date && "text-muted-foreground",
                )}
              />
            </div>

            {/* Age */}
            <div className="grid grid-cols-[100px_1fr] items-center gap-2">
              <span className="text-sm text-muted-foreground flex items-center gap-1">
                <Clock className="h-3 w-3" />
                Age
              </span>
              <span className="text-sm">{age.label}</span>
            </div>

            {/* Deadline Status */}
            {deadline && (
              <div className="grid grid-cols-[100px_1fr] items-center gap-2">
                <span className="text-sm text-muted-foreground flex items-center gap-1">
                  <Calendar className="h-3 w-3" />
                  Deadline
                </span>
                <span
                  className={cn(
                    "text-sm",
                    deadline.isOverdue && "text-destructive font-medium",
                  )}
                >
                  {deadline.label}
                </span>
              </div>
            )}

            {/* Separator for metadata */}
            <div className="pt-3 border-t space-y-3">
              {/* Reporter */}
              {blocker.reporter && (
                <div className="grid grid-cols-[100px_1fr] items-center gap-2">
                  <span className="text-sm text-muted-foreground">
                    Reporter
                  </span>
                  <div className="flex items-center gap-2">
                    <Avatar className="h-5 w-5">
                      <AvatarFallback className="text-[10px]">
                        {blocker.reporter.name.slice(0, 2).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <span className="text-sm">{blocker.reporter.name}</span>
                  </div>
                </div>
              )}

              {/* Resolved At */}
              {blocker.resolved_at && (
                <div className="grid grid-cols-[100px_1fr] items-center gap-2">
                  <span className="text-sm text-muted-foreground">
                    Resolved
                  </span>
                  <span className="text-sm text-success">
                    {formatDate(blocker.resolved_at, true)}
                  </span>
                </div>
              )}

              {/* Created At */}
              <div className="grid grid-cols-[100px_1fr] items-center gap-2">
                <span className="text-sm text-muted-foreground">Created</span>
                <span className="text-sm text-muted-foreground">
                  {formatDate(blocker.created_at, true)}
                </span>
              </div>

              {/* Updated At */}
              <div className="grid grid-cols-[100px_1fr] items-center gap-2">
                <span className="text-sm text-muted-foreground">Updated</span>
                <span className="text-sm text-muted-foreground">
                  {formatDate(blocker.updated_at, true)}
                </span>
              </div>
            </div>

            {/* Resolve Button */}
            {!isResolved && (
              <div className="pt-3 border-t">
                <Button
                  className="w-full"
                  variant="default"
                  onClick={() => setShowResolveDialog(true)}
                >
                  <CheckCircle2 className="h-4 w-4 mr-2" />
                  Resolve Blocker
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Delete Dialog */}
      <Dialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Blocker</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete this blocker? This action cannot
              be undone.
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

      {/* Resolve Dialog */}
      <Dialog open={showResolveDialog} onOpenChange={setShowResolveDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-success" />
              Resolve Blocker
            </DialogTitle>
            <DialogDescription>
              Mark this blocker as resolved.
              {blocker.task &&
                ` The linked ${tLow} will be restored to its previous status.`}
            </DialogDescription>
          </DialogHeader>
          <div className="py-4">
            <label className="text-sm font-medium">
              Resolution Notes (optional)
            </label>
            <Textarea
              value={resolutionNotes}
              onChange={(e) => setResolutionNotes(e.target.value)}
              placeholder="How was this blocker resolved?"
              className="mt-2"
              rows={3}
            />
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setShowResolveDialog(false)}
            >
              Cancel
            </Button>
            <Button onClick={handleResolve} disabled={isPending}>
              {isPending ? "Resolving..." : "Resolve Blocker"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
