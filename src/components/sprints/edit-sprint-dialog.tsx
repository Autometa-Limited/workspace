"use client";

import { useState, useTransition, useEffect } from "react";
import { format, parseISO } from "date-fns";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { DatePicker } from "@/components/ui/date-picker";
import { toast } from "sonner";
import { updateSprint } from "@/lib/actions/sprints";
import { SprintWithRelations } from "@/lib/types/sprints";

interface EditSprintDialogProps {
  sprint: SprintWithRelations | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function EditSprintDialog({
  sprint,
  open,
  onOpenChange,
}: EditSprintDialogProps) {
  const [isPending, startTransition] = useTransition();

  // Form state
  const [name, setName] = useState("");
  const [startDate, setStartDate] = useState<Date | undefined>(undefined);
  const [endDate, setEndDate] = useState<Date | undefined>(undefined);
  const [goals, setGoals] = useState("");

  // Determine if dates can be edited (only in planning status)
  const canEditDates = sprint?.status === "planning";

  // Initialize form when sprint changes
  useEffect(() => {
    if (sprint) {
      setName(sprint.name || `Sprint ${sprint.number || ""}`);
      setStartDate(sprint.start_date ? parseISO(sprint.start_date) : undefined);
      setEndDate(sprint.end_date ? parseISO(sprint.end_date) : undefined);
      setGoals(sprint.goals || "");
    }
  }, [sprint]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!sprint) return;

    if (!name.trim()) {
      toast.error("Name is required");
      return;
    }

    if (canEditDates) {
      if (!startDate) {
        toast.error("Start date is required");
        return;
      }

      if (!endDate) {
        toast.error("End date is required");
        return;
      }
    }

    startTransition(async () => {
      const updateData: Record<string, unknown> = {
        name: name.trim(),
        goals: goals.trim() || null,
      };

      // Only include dates if editable
      if (canEditDates && startDate && endDate) {
        updateData.start_date = format(startDate, "yyyy-MM-dd");
        updateData.end_date = format(endDate, "yyyy-MM-dd");
      }

      const result = await updateSprint(sprint.id, updateData);

      if (!result.success) {
        toast.error("Failed to update sprint", { description: result.error });
        return;
      }

      toast.success("Sprint updated");
      onOpenChange(false);
    });
  };

  if (!sprint) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Edit Sprint</DialogTitle>
          {!canEditDates && (
            <DialogDescription>
              Dates cannot be changed for active sprints.
            </DialogDescription>
          )}
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Sprint Name */}
          <div>
            <label className="text-sm font-medium">Name *</label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Sprint name"
              className="mt-1"
            />
          </div>

          {/* Dates */}
          <div className="space-y-2">
            <label className="text-sm font-medium">
              Dates {canEditDates ? "*" : "(locked)"}
            </label>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-muted-foreground">Start</label>
                <div className="mt-1">
                  <DatePicker
                    value={startDate}
                    onChange={setStartDate}
                    placeholder="Select start date"
                    disabled={!canEditDates}
                  />
                </div>
              </div>
              <div>
                <label className="text-xs text-muted-foreground">End</label>
                <div className="mt-1">
                  <DatePicker
                    value={endDate}
                    onChange={setEndDate}
                    placeholder="Select end date"
                    minDate={startDate}
                    disabled={!canEditDates}
                  />
                </div>
              </div>
            </div>
            {!canEditDates && (
              <p className="text-xs text-muted-foreground">
                Active sprints have fixed dates.
              </p>
            )}
          </div>

          {/* Goals */}
          <div>
            <label className="text-sm font-medium">Goals</label>
            <Textarea
              value={goals}
              onChange={(e) => setGoals(e.target.value)}
              placeholder="What do you want to achieve this sprint?"
              rows={3}
              className="mt-1 resize-none"
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? "Saving..." : "Save Changes"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
