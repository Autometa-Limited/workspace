"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Plus } from "lucide-react";
import { createPeriod } from "@/lib/actions/periods";
import type { Period } from "@/lib/types/periods";
import { useOrgConfig } from "@/contexts/org-config-context";

interface CreatePeriodDialogProps {
  parentPeriods: { id: string; name: string }[];
}

export function CreatePeriodDialog({ parentPeriods }: CreatePeriodDialogProps) {
  const { singular } = useOrgConfig();
  const P = singular("Periods");
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [type, setType] = useState<Period["type"]>("quarter");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [goals, setGoals] = useState("");
  const [parentPeriodId, setParentPeriodId] = useState("");

  const resetForm = () => {
    setName("");
    setType("quarter");
    setStartDate("");
    setEndDate("");
    setGoals("");
    setParentPeriodId("");
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!name.trim()) {
      setError("Name is required");
      return;
    }

    // Validate dates if both are provided
    if (startDate && endDate) {
      if (new Date(endDate) <= new Date(startDate)) {
        setError("End date must be after start date");
        return;
      }
    }

    setLoading(true);
    setError(null);

    const result = await createPeriod({
      name: name.trim(),
      type,
      start_date: startDate || undefined,
      end_date: endDate || undefined,
      goals: goals.trim() || undefined,
      parent_period_id: parentPeriodId || undefined,
    });

    setLoading(false);

    if (!result.success) {
      setError(result.error);
      return;
    }

    resetForm();
    setOpen(false);
  };

  // Auto-fill dates based on type selection
  const handleTypeChange = (newType: Period["type"]) => {
    setType(newType);

    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();
    const quarter = Math.floor(month / 3);

    switch (newType) {
      case "annual":
        setStartDate(`${year}-01-01`);
        setEndDate(`${year}-12-31`);
        if (!name) setName(`${year}`);
        break;
      case "quarter":
        const qStart = new Date(year, quarter * 3, 1);
        const qEnd = new Date(year, (quarter + 1) * 3, 0);
        setStartDate(qStart.toISOString().split("T")[0]);
        setEndDate(qEnd.toISOString().split("T")[0]);
        if (!name) setName(`Q${quarter + 1} ${year}`);
        break;
      case "month":
        const mStart = new Date(year, month, 1);
        const mEnd = new Date(year, month + 1, 0);
        setStartDate(mStart.toISOString().split("T")[0]);
        setEndDate(mEnd.toISOString().split("T")[0]);
        if (!name) {
          const monthName = mStart.toLocaleDateString("en-US", { month: "long" });
          setName(`${monthName} ${year}`);
        }
        break;
      case "ongoing":
        setStartDate("");
        setEndDate("");
        break;
      case "custom":
        // Keep current dates for custom
        break;
    }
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
        <Button>
          <Plus className="h-4 w-4 mr-2" />
          New {P}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Create {P}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="text-sm font-medium">Name *</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Q1 2026"
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm mt-1"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-sm font-medium">Type</label>
              <select
                value={type}
                onChange={(e) => handleTypeChange(e.target.value as Period["type"])}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm mt-1"
              >
                <option value="annual">Annual</option>
                <option value="quarter">Quarter</option>
                <option value="month">Month</option>
                <option value="custom">Custom</option>
                <option value="ongoing">Ongoing</option>
              </select>
            </div>

            <div>
              <label className="text-sm font-medium">Parent {P}</label>
              <select
                value={parentPeriodId}
                onChange={(e) => setParentPeriodId(e.target.value)}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm mt-1"
              >
                <option value="">None</option>
                {parentPeriods.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {type !== "ongoing" && (
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-sm font-medium">Start Date</label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm mt-1"
                />
              </div>
              <div>
                <label className="text-sm font-medium">End Date</label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm mt-1"
                />
              </div>
            </div>
          )}

          <div>
            <label className="text-sm font-medium">Goals</label>
            <textarea
              value={goals}
              onChange={(e) => setGoals(e.target.value)}
              placeholder="What do you want to achieve in this period?"
              rows={3}
              className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm mt-1 resize-none"
            />
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={loading}>
              {loading ? "Creating..." : `Create ${P}`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
