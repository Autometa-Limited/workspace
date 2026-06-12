"use client";

import { useState } from "react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import {
  KpiWithRelations,
  KPI_FREQUENCY_CONFIG,
  KPI_DIRECTION_CONFIG,
  KPI_SOURCE_CONFIG,
  calculateKpiProgress,
  getKpiStatus,
  formatKpiValue,
} from "@/lib/types/kpis";
import { deleteKpi } from "@/lib/actions/kpis";
import { useOrgConfig } from "@/contexts/org-config-context";
import {
  MoreHorizontal,
  TrendingUp,
  TrendingDown,
  Target,
  Pencil,
  Trash2,
  Plus,
} from "lucide-react";

interface KpiCardProps {
  kpi: KpiWithRelations;
  onEdit: (kpi: KpiWithRelations) => void;
  onRecordMeasurement: (kpi: KpiWithRelations) => void;
}

export function KpiCard({ kpi, onEdit, onRecordMeasurement }: KpiCardProps) {
  const { singular } = useOrgConfig();
  const K = singular("KPIs");
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const currentValue = kpi.latest_measurement?.value ?? null;
  const progress = calculateKpiProgress(currentValue, kpi.target_value, kpi.direction);
  const status = getKpiStatus(currentValue, kpi.target_value, kpi.direction);

  const frequencyConfig = KPI_FREQUENCY_CONFIG[kpi.frequency];
  const directionConfig = KPI_DIRECTION_CONFIG[kpi.direction];
  const sourceConfig = KPI_SOURCE_CONFIG[kpi.source];

  const getStatusColor = () => {
    switch (status) {
      case "on_track":
        return "text-success";
      case "at_risk":
        return "text-warning";
      case "behind":
        return "text-destructive";
      default:
        return "text-muted-foreground";
    }
  };

  const getProgressColor = () => {
    switch (status) {
      case "on_track":
        return "bg-success";
      case "at_risk":
        return "bg-warning";
      case "behind":
        return "bg-destructive";
      default:
        return "bg-gray-300";
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    const result = await deleteKpi(kpi.id);
    if (!result.success) {
      console.error("Error deleting KPI:", result.error);
    }
    setDeleting(false);
    setShowDeleteDialog(false);
  };

  const DirectionIcon =
    kpi.direction === "higher_is_better"
      ? TrendingUp
      : kpi.direction === "lower_is_better"
      ? TrendingDown
      : Target;

  return (
    <>
      <Card className={cn("hover:shadow-md transition-shadow", !kpi.is_active && "opacity-60")}>
        <CardHeader className="pb-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1 flex-wrap">
                <Badge variant="secondary" className={cn("text-xs", sourceConfig.color)}>
                  {sourceConfig.label}
                </Badge>
                <Badge variant="outline" className="text-xs">
                  {frequencyConfig.label}
                </Badge>
                {!kpi.is_active && (
                  <Badge variant="secondary" className="text-xs bg-gray-100 text-gray-500">
                    Inactive
                  </Badge>
                )}
              </div>
              <h3 className="font-semibold text-base leading-tight">{kpi.name}</h3>
              {kpi.description && (
                <p className="text-sm text-muted-foreground line-clamp-1 mt-1">
                  {kpi.description}
                </p>
              )}
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => onRecordMeasurement(kpi)}>
                  <Plus className="h-4 w-4 mr-2" />
                  Record Value
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => onEdit(kpi)}>
                  <Pencil className="h-4 w-4 mr-2" />
                  Edit
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-destructive"
                  onClick={() => setShowDeleteDialog(true)}
                >
                  <Trash2 className="h-4 w-4 mr-2" />
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {/* Current vs Target */}
          <div className="flex items-end justify-between">
            <div>
              <p className="text-xs text-muted-foreground mb-1">Current</p>
              <p className={cn("text-2xl font-bold", getStatusColor())}>
                {formatKpiValue(currentValue, kpi.unit)}
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs text-muted-foreground mb-1 flex items-center justify-end gap-1">
                <DirectionIcon className="h-3 w-3" />
                Target
              </p>
              <p className="text-lg font-semibold text-muted-foreground">
                {formatKpiValue(kpi.target_value, kpi.unit)}
              </p>
            </div>
          </div>

          {/* Progress Bar */}
          <div className="space-y-1">
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>Progress</span>
              <span>{progress}%</span>
            </div>
            <Progress
              value={progress}
              className="h-2"
              indicatorClassName={getProgressColor()}
            />
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between pt-2 border-t">
            {/* Team/Owner */}
            <div className="flex items-center gap-2">
              {kpi.owner ? (
                <div className="flex items-center gap-1.5">
                  <Avatar className="h-6 w-6">
                    <AvatarFallback className="text-[10px]">
                      {kpi.owner.name.slice(0, 2).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <span className="text-xs text-muted-foreground">{kpi.owner.name}</span>
                </div>
              ) : kpi.team ? (
                <span className="text-xs text-muted-foreground">{kpi.team.name}</span>
              ) : (
                <span className="text-xs text-muted-foreground">Unassigned</span>
              )}
            </div>

            {/* Last updated */}
            {kpi.latest_measurement && (
              <span className="text-xs text-muted-foreground">
                {new Date(kpi.latest_measurement.date).toLocaleDateString("en-US", {
                  month: "short",
                  day: "numeric",
                })}
              </span>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Delete Confirmation Dialog */}
      <Dialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete {K}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Are you sure you want to delete &ldquo;{kpi.name}&rdquo;? This will also delete all
            measurements. This action cannot be undone.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowDeleteDialog(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleDelete} disabled={deleting}>
              {deleting ? "Deleting..." : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
