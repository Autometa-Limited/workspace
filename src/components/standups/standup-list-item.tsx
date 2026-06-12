"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  MoreHorizontal,
  Pencil,
  Trash2,
  Smile,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  Clock,
  AlertTriangle,
  ArrowRight,
  ExternalLink,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { Standup, StandupWithTasks } from "@/lib/types/standups";
import type { StandupTaskWithRelations } from "@/lib/types/standup-tasks";
import { TASK_STATUS_CONFIG } from "@/lib/types/tasks";
import { deleteStandup, updateStandup } from "@/lib/actions/standups";

interface StandupListItemProps {
  standup: Standup | StandupWithTasks;
  isOwner?: boolean;
}

// Helper component to display a linked task
function LinkedTaskDisplay({
  standupTask,
  orgSlug,
}: {
  standupTask: StandupTaskWithRelations;
  orgSlug: string;
}) {
  const { task, blocker, status_before, status_after, comment } = standupTask;
  const statusChanged = status_after && status_before !== status_after;
  const displayStatus = status_after || task.status;

  return (
    <div className="flex items-start gap-2 text-sm p-2 rounded-md bg-muted/50 group/task">
      {displayStatus === "done" ? (
        <CheckCircle2 className="h-4 w-4 text-success shrink-0 mt-0.5" />
      ) : displayStatus === "blocked" ? (
        <AlertTriangle className="h-4 w-4 text-warning shrink-0 mt-0.5" />
      ) : (
        <Clock className="h-4 w-4 text-info shrink-0 mt-0.5" />
      )}

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <Link
            href={`/org/${orgSlug}/tasks/${task.id}`}
            className="font-medium truncate hover:underline hover:text-primary flex items-center gap-1"
          >
            {task.title}
            <ExternalLink className="h-3 w-3 opacity-0 group-hover/task:opacity-50" />
          </Link>
          <Badge
            variant="outline"
            className={cn("text-xs", TASK_STATUS_CONFIG[displayStatus]?.color)}
          >
            {(TASK_STATUS_CONFIG[(displayStatus) as keyof typeof TASK_STATUS_CONFIG]?.label ?? displayStatus)}
          </Badge>
          {statusChanged && status_before && (
            <span className="text-xs text-muted-foreground flex items-center gap-1">
              <span className="opacity-60">
                {(TASK_STATUS_CONFIG[(status_before) as keyof typeof TASK_STATUS_CONFIG]?.label ?? status_before)}
              </span>
              <ArrowRight className="h-3 w-3" />
            </span>
          )}
        </div>
        {comment && (
          <p className="text-muted-foreground text-xs mt-0.5">{comment}</p>
        )}
        {blocker && (
          <Link
            href={`/org/${orgSlug}/blockers/${blocker.id}`}
            className="text-warning dark:text-warning text-xs mt-0.5 flex items-center gap-1 hover:underline"
          >
            <AlertTriangle className="h-3 w-3" />
            {blocker.title}
          </Link>
        )}
      </div>
    </div>
  );
}

const moodEmojis = ["😫", "😕", "😐", "🙂", "😄"];
const moodLabels = ["Struggling", "Low", "Okay", "Good", "Great"];
const moodColors = [
  "bg-destructive",
  "bg-brand",
  "bg-yellow-500",
  "bg-lime-500",
  "bg-success",
];

export function StandupListItem({
  standup,
  isOwner = false,
}: StandupListItemProps) {
  const params = useParams();
  const orgSlug = params.orgSlug as string;
  const [expanded, setExpanded] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [showEditDialog, setShowEditDialog] = useState(false);
  const [loading, setLoading] = useState(false);

  // Edit form states
  const [yesterday, setYesterday] = useState(standup.yesterday || "");
  const [today, setToday] = useState(standup.today || "");
  const [notes, setNotes] = useState(standup.notes || "");
  const [mood, setMood] = useState(standup.mood || 3);
  const [error, setError] = useState<string | null>(null);

  // Get linked tasks if available
  const standupTasks: StandupTaskWithRelations[] =
    "standup_tasks" in standup ? standup.standup_tasks : [];
  const hasLinkedTasks = standupTasks.length > 0;
  const yesterdayTasks = standupTasks.filter((st) => st.worked_yesterday);
  const todayTasks = standupTasks.filter((st) => st.working_today);

  const handleDelete = async () => {
    setLoading(true);
    const result = await deleteStandup(standup.id);
    if (!result.success) {
      setError(result.error);
    }
    setShowDeleteDialog(false);
    setLoading(false);
  };

  const handleUpdate = async () => {
    setLoading(true);
    setError(null);

    const result = await updateStandup(standup.id, {
      yesterday: yesterday.trim() || null,
      today: today.trim() || null,
      notes: notes.trim() || null,
      mood,
    });

    setLoading(false);

    if (!result.success) {
      setError(result.error);
      return;
    }

    setShowEditDialog(false);
  };

  const openEditDialog = () => {
    setYesterday(standup.yesterday || "");
    setToday(standup.today || "");
    setNotes(standup.notes || "");
    setMood(standup.mood || 3);
    setError(null);
    setShowEditDialog(true);
  };

  // Truncate text for collapsed view
  const truncate = (text: string | null, length: number = 80) => {
    if (!text) return "";
    return text.length > length ? text.substring(0, length) + "..." : text;
  };

  return (
    <>
      <div className="group rounded-lg border bg-card hover:bg-accent/50 transition-colors">
        {/* Main row */}
        <div className="flex items-center gap-4 p-4">
          {/* Avatar */}
          <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center text-lg font-medium shrink-0">
            {standup.person?.name?.charAt(0) || "?"}
          </div>

          {/* Name and preview */}
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-medium">
                {standup.person?.name || "Unknown"}
              </span>
              {standup.mood && (
                <span title={moodLabels[standup.mood - 1]}>
                  {moodEmojis[standup.mood - 1]}
                </span>
              )}
            </div>
            {!expanded && (
              <p className="text-sm text-muted-foreground truncate">
                {hasLinkedTasks ? (
                  <span>
                    {standupTasks.length} task
                    {standupTasks.length !== 1 ? "s" : ""}:{" "}
                    {standupTasks.map((st) => st.task.title).join(", ")}
                  </span>
                ) : (
                  truncate(standup.today || standup.yesterday)
                )}
              </p>
            )}
          </div>

          {/* Actions */}
          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="ghost"
              size="sm"
              className="h-8 w-8 p-0"
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </Button>

            {isOwner && (
              <div className="relative">
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8 w-8 p-0 opacity-0 group-hover:opacity-100"
                  onClick={() => setShowMenu(!showMenu)}
                >
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
                {showMenu && (
                  <div className="absolute right-0 top-8 z-10 w-32 rounded-md border bg-popover p-1 shadow-md">
                    <button
                      className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-accent"
                      onClick={() => {
                        openEditDialog();
                        setShowMenu(false);
                      }}
                    >
                      <Pencil className="h-4 w-4" />
                      Edit
                    </button>
                    <button
                      className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm text-destructive hover:bg-accent"
                      onClick={() => {
                        setShowDeleteDialog(true);
                        setShowMenu(false);
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                      Delete
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Expanded content */}
        {expanded && (
          <div className="px-4 pb-4 pt-0 border-t mt-0 pt-4 space-y-3">
            {/* Linked Tasks */}
            {hasLinkedTasks && (
              <>
                {yesterdayTasks.length > 0 && (
                  <div>
                    <h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">
                      Yesterday
                    </h4>
                    <div className="space-y-1.5">
                      {yesterdayTasks.map((st) => (
                        <LinkedTaskDisplay
                          key={st.id}
                          standupTask={st}
                          orgSlug={orgSlug}
                        />
                      ))}
                    </div>
                  </div>
                )}
                {todayTasks.length > 0 && (
                  <div>
                    <h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">
                      Today
                    </h4>
                    <div className="space-y-1.5">
                      {todayTasks.map((st) => (
                        <LinkedTaskDisplay
                          key={st.id}
                          standupTask={st}
                          orgSlug={orgSlug}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}

            {/* Legacy text fields */}
            {standup.yesterday && (
              <div>
                <h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-1">
                  {hasLinkedTasks ? "Notes (Yesterday)" : "Yesterday"}
                </h4>
                <p className="text-sm whitespace-pre-wrap">
                  {standup.yesterday}
                </p>
              </div>
            )}
            {standup.today && (
              <div>
                <h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-1">
                  {hasLinkedTasks ? "Notes (Today)" : "Today"}
                </h4>
                <p className="text-sm whitespace-pre-wrap">{standup.today}</p>
              </div>
            )}
            {standup.notes && (
              <div>
                <h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-1">
                  Notes
                </h4>
                <p className="text-sm text-muted-foreground whitespace-pre-wrap">
                  {standup.notes}
                </p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Delete Confirmation Dialog */}
      <Dialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Standup</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Are you sure you want to delete this standup? This action cannot be
            undone.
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
              disabled={loading}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Standup Dialog */}
      <Dialog open={showEditDialog} onOpenChange={setShowEditDialog}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit Standup</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="text-sm font-medium">
                What did you do yesterday?
              </label>
              <textarea
                value={yesterday}
                onChange={(e) => setYesterday(e.target.value)}
                placeholder="Completed the authentication flow..."
                rows={3}
                className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm mt-1 resize-none"
              />
            </div>

            <div>
              <label className="text-sm font-medium">
                What will you do today?
              </label>
              <textarea
                value={today}
                onChange={(e) => setToday(e.target.value)}
                placeholder="Working on the dashboard components..."
                rows={3}
                className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm mt-1 resize-none"
              />
            </div>

            <div>
              <label className="text-sm font-medium">Notes / Blockers</label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Any blockers or additional notes..."
                rows={2}
                className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm mt-1 resize-none"
              />
            </div>

            <div>
              <label className="text-sm font-medium flex items-center gap-2">
                <Smile className="h-4 w-4" />
                How are you feeling?
              </label>
              <div className="flex gap-2 mt-2">
                {moodEmojis.map((emoji, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setMood(i + 1)}
                    className={cn(
                      "h-10 w-10 rounded-full text-xl transition-all",
                      mood === i + 1
                        ? cn("ring-2 ring-offset-2", moodColors[i])
                        : "hover:bg-muted",
                    )}
                    title={moodLabels[i]}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </div>

            {error && <p className="text-sm text-destructive">{error}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowEditDialog(false)}>
              Cancel
            </Button>
            <Button onClick={handleUpdate} disabled={loading}>
              {loading ? "Saving..." : "Save Changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
