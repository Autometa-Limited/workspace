"use client";

import { useState, useCallback, useRef } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Plus, Smile, ChevronDown, ChevronUp } from "lucide-react";
import { createStandupWithTasks } from "@/lib/actions/standup-tasks";
import { cn } from "@/lib/utils";
import { LinkedTasksSection } from "./linked-tasks-section";
import type { AssignedTaskOption } from "@/lib/types/standup-tasks";
import type { StandupTaskInputType } from "@/lib/validations/standup-tasks";

interface LinkedTask {
  task: AssignedTaskOption;
  input: StandupTaskInputType;
}

interface CreateStandupDialogProps {
  hasToday?: boolean;
  availableTasks?: AssignedTaskOption[];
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

export function CreateStandupDialog({
  hasToday = false,
  availableTasks = [],
}: CreateStandupDialogProps) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showDiscardAlert, setShowDiscardAlert] = useState(false);

  // Linked tasks
  const [linkedTasks, setLinkedTasks] = useState<LinkedTask[]>([]);

  // Check if form has any data
  const hasUnsavedData = () => {
    return linkedTasks.length > 0 || yesterday.trim() || today.trim() || notes.trim();
  };

  // Optional text fields
  const [showTextFields, setShowTextFields] = useState(false);
  const [yesterday, setYesterday] = useState("");
  const [today, setToday] = useState("");
  const [notes, setNotes] = useState("");
  const [mood, setMood] = useState(3);

  const resetForm = () => {
    setLinkedTasks([]);
    setYesterday("");
    setToday("");
    setNotes("");
    setMood(3);
    setShowTextFields(false);
    setError(null);
  };

  const handleAddTask = useCallback((task: AssignedTaskOption) => {
    setLinkedTasks((prev) => [
      ...prev,
      {
        task,
        input: {
          task_id: task.id,
          worked_yesterday: false,
          working_today: true,
        },
      },
    ]);
  }, []);

  const handleUpdateTask = useCallback(
    (taskId: string, updates: Partial<StandupTaskInputType>) => {
      setLinkedTasks((prev) =>
        prev.map((lt) =>
          lt.task.id === taskId
            ? { ...lt, input: { ...lt.input, ...updates } }
            : lt
        )
      );
    },
    []
  );

  const handleRemoveTask = useCallback((taskId: string) => {
    setLinkedTasks((prev) => prev.filter((lt) => lt.task.id !== taskId));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Validate: need at least one task or some text
    const hasLinkedTasks = linkedTasks.length > 0;
    const hasText = yesterday.trim() || today.trim();

    if (!hasLinkedTasks && !hasText) {
      setError("Please link at least one task or add notes about your work");
      return;
    }

    // Validate: if any task is marked as blocked, it needs a blocker title
    const blockedWithoutTitle = linkedTasks.find(
      (lt) => lt.input.new_status === "blocked" && !lt.input.blocker_title?.trim()
    );
    if (blockedWithoutTitle) {
      setError(
        `Please provide a blocker description for "${blockedWithoutTitle.task.title}"`
      );
      return;
    }

    setLoading(true);
    setError(null);

    const result = await createStandupWithTasks({
      yesterday: yesterday.trim() || undefined,
      today: today.trim() || undefined,
      notes: notes.trim() || undefined,
      mood,
      tasks: linkedTasks.map((lt) => lt.input),
    });

    setLoading(false);

    if (!result.success) {
      setError(result.error);
      return;
    }

    resetForm();
    setOpen(false);
  };

  if (hasToday) {
    return null;
  }

  const handleOpenChange = (newOpen: boolean) => {
    if (!newOpen && hasUnsavedData()) {
      // User trying to close with unsaved data - show confirmation
      setShowDiscardAlert(true);
      return;
    }
    setOpen(newOpen);
    if (!newOpen) resetForm();
  };

  const handleConfirmDiscard = () => {
    setShowDiscardAlert(false);
    resetForm();
    setOpen(false);
  };

  return (
    <>
    <Dialog
      open={open}
      onOpenChange={handleOpenChange}
    >
      <DialogTrigger asChild>
        <Button>
          <Plus className="h-4 w-4 mr-2" />
          Today's Standup
        </Button>
      </DialogTrigger>
      <DialogContent
        className="max-w-lg max-h-[90vh] overflow-y-auto"
        onInteractOutside={(e) => {
          if (hasUnsavedData()) {
            e.preventDefault();
            setShowDiscardAlert(true);
          }
        }}
        onEscapeKeyDown={(e) => {
          if (hasUnsavedData()) {
            e.preventDefault();
            setShowDiscardAlert(true);
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>Daily Standup</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Linked Tasks Section */}
          <LinkedTasksSection
            availableTasks={availableTasks}
            linkedTasks={linkedTasks}
            onAddTask={handleAddTask}
            onUpdateTask={handleUpdateTask}
            onRemoveTask={handleRemoveTask}
          />

          {/* Optional Text Fields Toggle */}
          <button
            type="button"
            onClick={() => setShowTextFields(!showTextFields)}
            className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors w-full"
          >
            {showTextFields ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
            {showTextFields ? "Hide" : "Add"} additional notes
          </button>

          {/* Optional Text Fields */}
          {showTextFields && (
            <div className="space-y-4 border-t pt-4">
              <div>
                <label className="text-sm font-medium">
                  What did you do yesterday? (optional)
                </label>
                <textarea
                  value={yesterday}
                  onChange={(e) => setYesterday(e.target.value)}
                  placeholder="Additional notes about yesterday's work..."
                  rows={2}
                  className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm mt-1 resize-none"
                />
              </div>

              <div>
                <label className="text-sm font-medium">
                  What will you do today? (optional)
                </label>
                <textarea
                  value={today}
                  onChange={(e) => setToday(e.target.value)}
                  placeholder="Additional notes about today's plans..."
                  rows={2}
                  className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm mt-1 resize-none"
                />
              </div>

              <div>
                <label className="text-sm font-medium">Other Notes</label>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Anything else to mention..."
                  rows={2}
                  className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm mt-1 resize-none"
                />
              </div>
            </div>
          )}

          {/* Mood Picker */}
          <div className="border-t pt-4">
            <label className="text-sm font-medium flex items-center gap-2">
              <Smile className="h-4 w-4" />
              How are you feeling today?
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
                      : "hover:bg-muted"
                  )}
                  title={moodLabels[i]}
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => handleOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={loading}>
              {loading ? "Submitting..." : "Submit Standup"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>

    {/* Discard confirmation dialog */}
    <AlertDialog open={showDiscardAlert} onOpenChange={setShowDiscardAlert}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Discard standup?</AlertDialogTitle>
          <AlertDialogDescription>
            You have unsaved changes. Are you sure you want to discard your standup entry?
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep Editing</AlertDialogCancel>
          <AlertDialogAction onClick={handleConfirmDiscard}>
            Discard
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    </>
  );
}
