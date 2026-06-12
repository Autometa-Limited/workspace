"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  MoreHorizontal,
  Pencil,
  Trash2,
  Smile,
  CheckCircle2,
  Clock,
  AlertTriangle,
  ArrowRight,
  ExternalLink,
  TrendingUp,
} from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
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
import type {
  Standup,
  StandupWithTasks,
  StandupWithTasksAndKpis,
} from "@/lib/types/standups";
import type {
  StandupTaskWithRelations,
  StandupKpiWithRelations,
} from "@/lib/types/standup-tasks";
import { TASK_STATUS_CONFIG } from "@/lib/types/tasks";
import { deleteStandup, updateStandup } from "@/lib/actions/standups";

interface StandupCardProps {
  standup: Standup | StandupWithTasks | StandupWithTasksAndKpis;
  isOwner?: boolean;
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

function formatDate(dateStr: string): string {
  const date = new Date(dateStr + "T00:00:00");
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);

  if (date.getTime() === today.getTime()) {
    return "Today";
  }
  if (date.getTime() === yesterday.getTime()) {
    return "Yesterday";
  }

  return date.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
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
  // Use status_after if available (changed during standup), otherwise use task's current status
  const displayStatus = status_after || task.status;

  return (
    <div className="flex items-start gap-2 text-sm p-2 rounded-md bg-muted/50 group/task">
      {/* Status icon */}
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
          {/* Always show current status badge */}
          <Badge
            variant="outline"
            className={cn("text-xs", TASK_STATUS_CONFIG[displayStatus]?.color)}
          >
            {(TASK_STATUS_CONFIG[(displayStatus) as keyof typeof TASK_STATUS_CONFIG]?.label ?? displayStatus)}
          </Badge>
          {/* Show status transition if changed */}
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

// Helper component to display a KPI contribution
function LinkedKpiDisplay({
  kpiMeasurement,
  orgSlug,
}: {
  kpiMeasurement: StandupKpiWithRelations;
  orgSlug: string;
}) {
  const { kpi, measurement } = kpiMeasurement;

  // Format the value with unit
  const formatValue = (value: number, unit: string | null) => {
    const formatted = value.toLocaleString();
    if (unit) {
      if (unit === "%" || unit === "$") {
        return unit === "$" ? `$${formatted}` : `${formatted}%`;
      }
      return `${formatted} ${unit}`;
    }
    return formatted;
  };

  return (
    <div className="flex items-start gap-2 text-sm p-2 rounded-md bg-muted/50 group/kpi">
      <TrendingUp className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <Link
            href={`/org/${orgSlug}/kpis`}
            className="font-medium truncate hover:underline hover:text-primary flex items-center gap-1"
          >
            {kpi.name}
            <ExternalLink className="h-3 w-3 opacity-0 group-hover/kpi:opacity-50" />
          </Link>
          <Badge
            variant="outline"
            className="text-xs bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800"
          >
            +{formatValue(measurement.value, kpi.unit)}
          </Badge>
        </div>
        {measurement.notes && (
          <p className="text-muted-foreground text-xs mt-0.5">
            {measurement.notes}
          </p>
        )}
      </div>
    </div>
  );
}

export function StandupCard({ standup, isOwner = false }: StandupCardProps) {
  const params = useParams();
  const orgSlug = params.orgSlug as string;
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

  // Get KPI measurements if available
  const kpiMeasurements: StandupKpiWithRelations[] =
    "kpi_measurements" in standup && standup.kpi_measurements
      ? standup.kpi_measurements
      : [];
  const hasKpiMeasurements = kpiMeasurements.length > 0;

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

  return (
    <>
      <Card className="group">
        <CardHeader className="pb-3">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center text-lg font-medium">
                {standup.person?.name?.charAt(0) || "?"}
              </div>
              <div>
                <h3 className="font-semibold">
                  {standup.person?.name || "Unknown"}
                </h3>
                <p className="text-sm text-muted-foreground">
                  {formatDate(standup.date)}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {standup.mood && (
                <Badge
                  className={cn(
                    "text-white text-lg px-2",
                    moodColors[standup.mood - 1],
                  )}
                  title={moodLabels[standup.mood - 1]}
                >
                  {moodEmojis[standup.mood - 1]}
                </Badge>
              )}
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
        </CardHeader>
        <CardContent className="pt-0 space-y-4">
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

          {/* KPI Contributions */}
          {hasKpiMeasurements && (
            <div>
              <h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">
                KPI Contributions
              </h4>
              <div className="space-y-1.5">
                {kpiMeasurements.map((km) => (
                  <LinkedKpiDisplay
                    key={km.id}
                    kpiMeasurement={km}
                    orgSlug={orgSlug}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Legacy text fields */}
          {standup.yesterday && (
            <div>
              <h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-1">
                {hasLinkedTasks ? "Notes (Yesterday)" : "Yesterday"}
              </h4>
              <p className="text-sm whitespace-pre-wrap">{standup.yesterday}</p>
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
        </CardContent>
      </Card>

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
