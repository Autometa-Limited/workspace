"use client";

import { useState } from "react";
import Link from "next/link";
import { Pencil, Trash2, Target, Building2, Calendar } from "lucide-react";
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
import {
  calculatePeriodProgress,
  getPeriodStatusLabel,
} from "@/lib/utils/period-helpers";
import { useOrgConfig } from "@/contexts/org-config-context";

interface PeriodListProps {
  periods: Period[];
  parentPeriods: { id: string; name: string }[];
  orgSlug: string;
}

function getTypeColor(type: string) {
  switch (type) {
    case "annual":
      return "bg-purple-100 text-purple-700 dark:bg-purple-900 dark:text-purple-300";
    case "quarter":
      return "bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-300";
    case "month":
      return "bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-300";
    case "custom":
      return "bg-amber-100 text-amber-700 dark:bg-amber-900 dark:text-amber-300";
    case "ongoing":
      return "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300";
    default:
      return "bg-gray-100 text-gray-700";
  }
}

function getStatusColor(status: string) {
  switch (status) {
    case "Active":
      return "bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-300";
    case "Upcoming":
      return "bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-300";
    case "Completed":
      return "bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400";
    default:
      return "bg-gray-100 text-gray-500";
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

export function PeriodList({
  periods,
  parentPeriods,
  orgSlug,
}: PeriodListProps) {
  const { singular, plural } = useOrgConfig();
  const P = singular("Periods");
  const pLow = P.toLowerCase();
  const OP = plural("OKRs");
  const [editingPeriod, setEditingPeriod] = useState<Period | null>(null);
  const [deletingPeriod, setDeletingPeriod] = useState<Period | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Edit form states
  const [name, setName] = useState("");
  const [type, setType] = useState<Period["type"]>("quarter");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [goals, setGoals] = useState("");
  const [parentPeriodId, setParentPeriodId] = useState("");

  const openEditDialog = (period: Period) => {
    setName(period.name);
    setType(period.type);
    setStartDate(period.start_date || "");
    setEndDate(period.end_date || "");
    setGoals(period.goals || "");
    setParentPeriodId(period.parent_period_id || "");
    setError(null);
    setEditingPeriod(period);
  };

  const handleDelete = async () => {
    if (!deletingPeriod) return;
    setLoading(true);
    const result = await deletePeriod(deletingPeriod.id);
    if (!result.success) {
      setError(result.error);
    }
    setDeletingPeriod(null);
    setLoading(false);
  };

  const handleUpdate = async () => {
    if (!editingPeriod || !name.trim()) {
      setError("Name is required");
      return;
    }

    setLoading(true);
    setError(null);

    const result = await updatePeriod(editingPeriod.id, {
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

    setEditingPeriod(null);
  };

  if (periods.length === 0) {
    return (
      <Card>
        <CardContent>
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="rounded-full bg-muted p-4 mb-4">
              <Calendar className="h-8 w-8 text-muted-foreground" />
            </div>
            <h3 className="text-lg font-medium mb-1">No {pLow}s found</h3>
            <p className="text-sm text-muted-foreground max-w-sm">
              Create a {pLow} to start tracking {OP} and key results over time.
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      {/* Mobile: stacked cards */}
      <div className="space-y-2 lg:hidden">
        {periods.map((period) => {
          const progress = calculatePeriodProgress(
            period.start_date,
            period.end_date,
          );
          const statusLabel = getPeriodStatusLabel(
            period.status,
            period.start_date,
            period.end_date,
          );
          const krCount =
            (period.company_kr_count || 0) + (period.team_kr_count || 0);

          return (
            <Card key={period.id} className="p-3">
              <div className="flex items-start justify-between gap-3 mb-2">
                <Link
                  href={`/org/${orgSlug}/periods/${period.id}`}
                  className="font-medium hover:text-primary hover:underline flex-1 min-w-0 break-words"
                >
                  {period.name}
                </Link>
                <div className="flex items-center -mr-1.5 -mt-1 flex-shrink-0">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    onClick={() => openEditDialog(period)}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-destructive hover:text-destructive"
                    onClick={() => setDeletingPeriod(period)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 mb-2">
                <Badge
                  variant="secondary"
                  className={cn(
                    "text-xs capitalize",
                    getTypeColor(period.type),
                  )}
                >
                  {period.type}
                </Badge>
                <Badge
                  variant="secondary"
                  className={cn("text-xs", getStatusColor(statusLabel))}
                >
                  {statusLabel}
                </Badge>
                {period.parent_period && (
                  <span className="text-xs text-muted-foreground truncate">
                    {period.parent_period.name}
                  </span>
                )}
              </div>

              <div className="text-sm text-muted-foreground mb-2">
                {formatDate(period.start_date)} —{" "}
                {formatDate(period.end_date)}
              </div>

              {period.start_date && period.end_date && (
                <div className="flex items-center gap-2 mb-2">
                  <Progress value={progress} className="h-2 flex-1" />
                  <span className="text-xs text-muted-foreground w-9 text-right">
                    {progress}%
                  </span>
                </div>
              )}

              {krCount > 0 && (
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  {(period.company_kr_count || 0) > 0 && (
                    <span className="flex items-center gap-1 text-primary">
                      <Building2 className="h-3 w-3" />
                      {period.company_kr_count} company
                    </span>
                  )}
                  {(period.team_kr_count || 0) > 0 && (
                    <span className="flex items-center gap-1 text-info">
                      <Target className="h-3 w-3" />
                      {period.team_kr_count} team
                    </span>
                  )}
                </div>
              )}
            </Card>
          );
        })}
      </div>

      {/* Desktop: table */}
      <Card className="hidden lg:block">
        <CardHeader className="py-3 px-4 border-b">
          <div className="flex items-center gap-4 text-xs font-medium text-muted-foreground uppercase tracking-wide">
            <span className="w-48">Name</span>
            <span className="w-20">Type</span>
            <span className="w-20">Status</span>
            <span className="w-32">Parent</span>
            <span className="w-24">Key Results</span>
            <span className="flex-1">Date Range</span>
            <span className="w-20">Progress</span>
            <span className="w-16"></span>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {periods.map((period) => {
            const progress = calculatePeriodProgress(
              period.start_date,
              period.end_date,
            );
            const statusLabel = getPeriodStatusLabel(
              period.status,
              period.start_date,
              period.end_date,
            );

            return (
              <div
                key={period.id}
                className="flex items-center gap-4 px-4 py-3 border-b last:border-b-0 hover:bg-muted/50 transition-colors group"
              >
                {/* Name */}
                <div className="w-48 min-w-0">
                  <Link
                    href={`/org/${orgSlug}/periods/${period.id}`}
                    className="font-medium truncate hover:text-primary hover:underline block"
                  >
                    {period.name}
                  </Link>
                </div>

                {/* Type */}
                <div className="w-20">
                  <Badge
                    variant="secondary"
                    className={cn(
                      "text-xs capitalize",
                      getTypeColor(period.type),
                    )}
                  >
                    {period.type}
                  </Badge>
                </div>

                {/* Status */}
                <div className="w-20">
                  <Badge
                    variant="secondary"
                    className={cn("text-xs", getStatusColor(statusLabel))}
                  >
                    {statusLabel}
                  </Badge>
                </div>

                {/* Parent */}
                <div className="w-32">
                  {period.parent_period ? (
                    <span className="text-sm text-muted-foreground truncate block">
                      {period.parent_period.name}
                    </span>
                  ) : (
                    <span className="text-sm text-muted-foreground">—</span>
                  )}
                </div>

                {/* Key Results */}
                <div className="w-24">
                  {(period.company_kr_count || 0) +
                    (period.team_kr_count || 0) >
                  0 ? (
                    <div className="flex items-center gap-2 text-xs">
                      {(period.company_kr_count || 0) > 0 && (
                        <span className="flex items-center gap-1 text-primary">
                          <Building2 className="h-3 w-3" />
                          {period.company_kr_count}
                        </span>
                      )}
                      {(period.team_kr_count || 0) > 0 && (
                        <span className="flex items-center gap-1 text-info">
                          <Target className="h-3 w-3" />
                          {period.team_kr_count}
                        </span>
                      )}
                    </div>
                  ) : (
                    <span className="text-xs text-muted-foreground">—</span>
                  )}
                </div>

                {/* Date Range */}
                <div className="flex-1">
                  <span className="text-sm text-muted-foreground">
                    {formatDate(period.start_date)} —{" "}
                    {formatDate(period.end_date)}
                  </span>
                </div>

                {/* Progress */}
                <div className="w-20">
                  {period.start_date && period.end_date ? (
                    <div className="flex items-center gap-2">
                      <Progress value={progress} className="h-2 flex-1" />
                      <span className="text-xs text-muted-foreground w-8">
                        {progress}%
                      </span>
                    </div>
                  ) : (
                    <span className="text-xs text-muted-foreground">—</span>
                  )}
                </div>

                {/* Actions */}
                <div className="w-16 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    onClick={() => openEditDialog(period)}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-destructive hover:text-destructive"
                    onClick={() => setDeletingPeriod(period)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      {/* Delete Confirmation Dialog */}
      <Dialog
        open={!!deletingPeriod}
        onOpenChange={() => setDeletingPeriod(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete {P}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Are you sure you want to delete "{deletingPeriod?.name}"? This may
            affect {OP} and other items linked to this {pLow}. This action
            cannot be undone.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeletingPeriod(null)}>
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
      <Dialog
        open={!!editingPeriod}
        onOpenChange={() => setEditingPeriod(null)}
      >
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
                    .filter((p) => p.id !== editingPeriod?.id)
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
            <Button variant="outline" onClick={() => setEditingPeriod(null)}>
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
