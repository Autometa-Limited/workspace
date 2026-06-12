"use client";

import { useState, useTransition, useEffect } from "react";
import { format } from "date-fns";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { DatePicker } from "@/components/ui/date-picker";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { createSprint } from "@/lib/actions/sprints";
import { useOrgConfig } from "@/contexts/org-config-context";

interface CreateSprintDialogProps {
  suggestedNumber?: number;
  teamId?: string;
  teamName?: string;
  trigger?: React.ReactNode;
}

export function CreateSprintDialog({
  suggestedNumber = 1,
  teamId,
  teamName,
  trigger,
}: CreateSprintDialogProps) {
  const { singular } = useOrgConfig();
  const S = singular("Sprints"); // "Sprint" or org alias e.g. "Epic"

  // Default the Name to the team's name (editable). Falls back to
  // "<entity> <n>" when no team name is available.
  const defaultName = teamName?.trim() || `${S} ${suggestedNumber}`;

  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  // Form state - name defaults to the team name (or "<entity> X")
  const [name, setName] = useState(defaultName);
  const [startDate, setStartDate] = useState<Date | undefined>(undefined);
  const [endDate, setEndDate] = useState<Date | undefined>(undefined);
  const [goals, setGoals] = useState("");

  // Keep the default name in sync if the team/number changes.
  useEffect(() => {
    setName(defaultName);
  }, [defaultName]);

  const resetForm = () => {
    setName(defaultName);
    setStartDate(undefined);
    setEndDate(undefined);
    setGoals("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!name.trim()) {
      toast.error("Name is required");
      return;
    }

    if (!startDate) {
      toast.error("Start date is required");
      return;
    }

    if (!endDate) {
      toast.error("End date is required");
      return;
    }

    if (!teamId) {
      toast.error("Team context is required");
      return;
    }

    startTransition(async () => {
      const result = await createSprint({
        team_id: teamId,
        name: name.trim(),
        number: suggestedNumber,
        start_date: format(startDate, "yyyy-MM-dd"),
        end_date: format(endDate, "yyyy-MM-dd"),
        goals: goals.trim() || null,
      });

      if (!result.success) {
        toast.error(`Failed to create ${S.toLowerCase()}`, {
          description: result.error,
        });
        return;
      }

      toast.success(`${S} created`);
      resetForm();
      setOpen(false);
    });
  };

  // Set default dates (2 weeks from today)
  const handleSetDefaultDates = () => {
    const today = new Date();
    const twoWeeksLater = new Date(today);
    twoWeeksLater.setDate(today.getDate() + 14);

    setStartDate(today);
    setEndDate(twoWeeksLater);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) resetForm();
      }}
    >
      <DialogTrigger asChild>
        {trigger || (
          <Button className="shrink-0" data-testid="create-sprint-trigger">
            <Plus className="h-4 w-4 sm:mr-2" />
            <span className="hidden sm:inline">New {S}</span>
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Create {S}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Sprint Name */}
          <div>
            <label className="text-sm font-medium">Name *</label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={defaultName}
              className="mt-1"
            />
            <p className="text-xs text-muted-foreground mt-1">
              This will be {S} #{suggestedNumber}
            </p>
          </div>

          {/* Dates */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-sm font-medium">Dates *</label>
              <Button
                type="button"
                variant="link"
                size="sm"
                className="h-auto p-0 text-xs"
                onClick={handleSetDefaultDates}
              >
                Set 2-week {S.toLowerCase()} from today
              </Button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-muted-foreground">Start</label>
                <div className="mt-1">
                  <DatePicker
                    value={startDate}
                    onChange={setStartDate}
                    placeholder="Select start date"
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
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Goals */}
          <div>
            <label className="text-sm font-medium">Goals</label>
            <Textarea
              value={goals}
              onChange={(e) => setGoals(e.target.value)}
              placeholder={`What do you want to achieve this ${S.toLowerCase()}?`}
              rows={3}
              className="mt-1 resize-none"
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isPending} data-testid="create-sprint-submit">
              {isPending ? "Creating..." : `Create ${S}`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
