"use client";

import { useState } from "react";
import { MoreHorizontal, Pencil, Trash2, Calendar, Target } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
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
import type { Period } from "@/lib/types/periods";
import { deletePeriod, updatePeriod } from "@/lib/actions/periods";
import { calculatePeriodProgress, getPeriodStatusLabel } from "@/lib/utils/period-helpers";
import { useOrgConfig } from "@/contexts/org-config-context";

interface PeriodCardProps {
  period: Period;
  parentPeriods: { id: string; name: string }[];
}

function getTypeColor(type: string) {
  switch (type) {
    case "annual":
      return "bg-purple-500";
    case "quarter":
      return "bg-info";
    case "month":
      return "bg-success";
    case "custom":
      return "bg-warning";
    case "ongoing":
      return "bg-gray-500";
    default:
      return "bg-gray-500";
  }
}

function getStatusColor(status: string) {
  switch (status) {
    case "Active":
      return "bg-success";
    case "Upcoming":
      return "bg-info";
    case "Completed":
      return "bg-gray-500";
    default:
      return "bg-gray-400";
  }
}

function formatDate(dateStr: string | null): string {
  if (!dateStr) return "—";
  return new Date(dateStr).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function PeriodCard({ period, parentPeriods }: PeriodCardProps) {
  const { singular, plural } = useOrgConfig();
  const P = singular("Periods");
  const OP = plural("OKRs");
  const [showMenu, setShowMenu] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [showEditDialog, setShowEditDialog] = useState(false);
  const [loading, setLoading] = useState(false);

  // Edit form states
  const [name, setName] = useState(period.name);
  const [type, setType] = useState(period.type);
  const [startDate, setStartDate] = useState(period.start_date || "");
  const [endDate, setEndDate] = useState(period.end_date || "");
  const [goals, setGoals] = useState(period.goals || "");
  const [parentPeriodId, setParentPeriodId] = useState(
    period.parent_period_id || ""
  );
  const [error, setError] = useState<string | null>(null);

  const progress = calculatePeriodProgress(period.start_date, period.end_date);
  const statusLabel = getPeriodStatusLabel(
    period.status,
    period.start_date,
    period.end_date
  );

  const handleDelete = async () => {
    setLoading(true);
    const result = await deletePeriod(period.id);
    if (!result.success) {
      setError(result.error);
    }
    setShowDeleteDialog(false);
    setLoading(false);
  };

  const handleUpdate = async () => {
    if (!name.trim()) {
      setError("Name is required");
      return;
    }

    setLoading(true);
    setError(null);

    const result = await updatePeriod(period.id, {
      name: name.trim(),
      type,
      start_date: startDate || null,
      end_date: endDate || null,
      goals: goals.trim() || null,
      parent_period_id: parentPeriodId || null,
    });

    setLoading(false);

    if (!result.success) {
      setError(result.error);
      return;
    }

    setShowEditDialog(false);
  };

  const openEditDialog = () => {
    setName(period.name);
    setType(period.type);
    setStartDate(period.start_date || "");
    setEndDate(period.end_date || "");
    setGoals(period.goals || "");
    setParentPeriodId(period.parent_period_id || "");
    setError(null);
    setShowEditDialog(true);
  };

  return (
    <>
      <Card className="group">
        <CardHeader className="pb-3">
          <div className="flex items-start justify-between">
            <div className="flex items-start gap-3 flex-1">
              <div className="mt-1">
                <Calendar className="h-5 w-5 text-primary" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <h3 className="font-semibold text-base leading-tight">
                    {period.name}
                  </h3>
                </div>
                <div className="flex items-center gap-2 text-sm text-muted-foreground flex-wrap">
                  <Badge
                    className={cn("text-xs text-white", getTypeColor(period.type))}
                  >
                    {period.type}
                  </Badge>
                  <Badge
                    className={cn("text-xs text-white", getStatusColor(statusLabel))}
                  >
                    {statusLabel}
                  </Badge>
                  {period.parent_period && (
                    <span className="text-xs">
                      Parent: {period.parent_period.name}
                    </span>
                  )}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {period.start_date && period.end_date && (
                <div className="text-right">
                  <span className="text-lg font-bold">{progress}%</span>
                </div>
              )}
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
            </div>
          </div>
          {period.start_date && period.end_date && (
            <Progress value={progress} className="h-2 mt-3" />
          )}
        </CardHeader>
        <CardContent className="pt-0">
          <div className="flex items-center gap-4 text-sm text-muted-foreground mb-2">
            <span>
              {formatDate(period.start_date)} — {formatDate(period.end_date)}
            </span>
          </div>
          {period.goals && (
            <div className="mt-3">
              <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground uppercase tracking-wider mb-1">
                <Target className="h-3 w-3" />
                Goals
              </div>
              <p className="text-sm text-muted-foreground">{period.goals}</p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Delete Confirmation Dialog */}
      <Dialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete {P}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Are you sure you want to delete "{period.name}"? This may affect {OP}
            and other items linked to this {P.toLowerCase()}. This action cannot be undone.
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

      {/* Edit Period Dialog */}
      <Dialog open={showEditDialog} onOpenChange={setShowEditDialog}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit {P}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="text-sm font-medium">Name *</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm mt-1"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-sm font-medium">Type</label>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as Period["type"])}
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
                  {parentPeriods
                    .filter((p) => p.id !== period.id)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                </select>
              </div>
            </div>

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
