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

interface KpiListViewProps {
  kpis: KpiWithRelations[];
  onEdit: (kpi: KpiWithRelations) => void;
  onRecordMeasurement: (kpi: KpiWithRelations) => void;
}

export function KpiListView({ kpis, onEdit, onRecordMeasurement }: KpiListViewProps) {
  const { singular } = useOrgConfig();
  const K = singular("KPIs");
  const [deletingKpi, setDeletingKpi] = useState<KpiWithRelations | null>(null);
  const [deleting, setDeleting] = useState(false);

  const handleDelete = async () => {
    if (!deletingKpi) return;
    setDeleting(true);
    const result = await deleteKpi(deletingKpi.id);
    if (!result.success) {
      console.error("Error deleting KPI:", result.error);
    }
    setDeleting(false);
    setDeletingKpi(null);
  };

  if (kpis.length === 0) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center h-48">
          <p className="text-muted-foreground">No {K}s found</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      {/* Mobile: stacked cards */}
      <div className="space-y-2 lg:hidden">
        {kpis.map((kpi) => (
          <KpiMobileCard
            key={kpi.id}
            kpi={kpi}
            onEdit={onEdit}
            onRecordMeasurement={onRecordMeasurement}
            onDelete={setDeletingKpi}
          />
        ))}
      </div>

      {/* Desktop: table */}
      <Card className="hidden lg:block">
        <CardHeader className="py-3 px-4 border-b">
          <div className="flex items-center gap-4 text-xs font-medium text-muted-foreground uppercase tracking-wide">
            <span className="w-[280px]">{K}</span>
            <span className="w-24">Frequency</span>
            <span className="w-32">Current</span>
            <span className="w-32">Target</span>
            <span className="w-32">Progress</span>
            <span className="w-24">Owner</span>
            <span className="w-24">Updated</span>
            <span className="w-8"></span>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {kpis.map((kpi) => (
            <KpiListRow
              key={kpi.id}
              kpi={kpi}
              onEdit={onEdit}
              onRecordMeasurement={onRecordMeasurement}
              onDelete={setDeletingKpi}
            />
          ))}
        </CardContent>
      </Card>

      {/* Delete Confirmation Dialog */}
      <Dialog open={!!deletingKpi} onOpenChange={(open) => !open && setDeletingKpi(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete {K}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Are you sure you want to delete &ldquo;{deletingKpi?.name}&rdquo;? This will also delete all
            measurements. This action cannot be undone.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeletingKpi(null)}>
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

interface KpiListRowProps {
  kpi: KpiWithRelations;
  onEdit: (kpi: KpiWithRelations) => void;
  onRecordMeasurement: (kpi: KpiWithRelations) => void;
  onDelete: (kpi: KpiWithRelations) => void;
}

function KpiListRow({ kpi, onEdit, onRecordMeasurement, onDelete }: KpiListRowProps) {
  const currentValue = kpi.latest_measurement?.value ?? null;
  const progress = calculateKpiProgress(currentValue, kpi.target_value, kpi.direction);
  const status = getKpiStatus(currentValue, kpi.target_value, kpi.direction);
  const frequencyConfig = KPI_FREQUENCY_CONFIG[kpi.frequency];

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

  const getStatusBadge = () => {
    switch (status) {
      case "on_track":
        return <Badge variant="secondary" className="bg-green-100 text-green-700 text-xs">On Track</Badge>;
      case "at_risk":
        return <Badge variant="secondary" className="bg-amber-100 text-amber-700 text-xs">At Risk</Badge>;
      case "behind":
        return <Badge variant="secondary" className="bg-red-100 text-red-700 text-xs">Behind</Badge>;
      default:
        return <Badge variant="secondary" className="text-xs">No Data</Badge>;
    }
  };

  const DirectionIcon =
    kpi.direction === "higher_is_better"
      ? TrendingUp
      : kpi.direction === "lower_is_better"
      ? TrendingDown
      : Target;

  return (
    <div className={cn(
      "flex items-center gap-4 px-4 py-3 border-b last:border-b-0 hover:bg-muted/50 transition-colors",
      !kpi.is_active && "opacity-60"
    )}>
      {/* KPI Name */}
      <div className="w-[280px] min-w-0">
        <div className="flex items-center gap-2">
          <p className="font-medium truncate">{kpi.name}</p>
          {!kpi.is_active && (
            <Badge variant="secondary" className="text-[10px] bg-gray-100 text-gray-500">
              Inactive
            </Badge>
          )}
        </div>
        {kpi.team && (
          <p className="text-xs text-muted-foreground truncate">{kpi.team.name}</p>
        )}
      </div>

      {/* Frequency */}
      <div className="w-24">
        <Badge variant="outline" className="text-xs">
          {frequencyConfig.label}
        </Badge>
      </div>

      {/* Current Value */}
      <div className="w-32">
        <span className={cn("font-semibold", getStatusColor())}>
          {formatKpiValue(currentValue, kpi.unit)}
        </span>
      </div>

      {/* Target Value */}
      <div className="w-32 flex items-center gap-1 text-muted-foreground">
        <DirectionIcon className="h-3 w-3" />
        <span>{formatKpiValue(kpi.target_value, kpi.unit)}</span>
      </div>

      {/* Progress */}
      <div className="w-32 flex items-center gap-2">
        <Progress
          value={progress}
          className="h-2 flex-1"
          indicatorClassName={getProgressColor()}
        />
        <span className="text-xs text-muted-foreground w-8">{progress}%</span>
      </div>

      {/* Owner */}
      <div className="w-24">
        {kpi.owner ? (
          <div className="flex items-center gap-1.5">
            <Avatar className="h-6 w-6">
              <AvatarFallback className="text-[10px]">
                {kpi.owner.name.slice(0, 2).toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <span className="text-xs truncate">{kpi.owner.name.split(" ")[0]}</span>
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        )}
      </div>

      {/* Updated */}
      <div className="w-24">
        {kpi.latest_measurement ? (
          <span className="text-xs text-muted-foreground">
            {new Date(kpi.latest_measurement.date).toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
            })}
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        )}
      </div>

      {/* Actions */}
      <div className="w-8 flex justify-center">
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
              onClick={() => onDelete(kpi)}
            >
              <Trash2 className="h-4 w-4 mr-2" />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}

function KpiMobileCard({ kpi, onEdit, onRecordMeasurement, onDelete }: KpiListRowProps) {
  const currentValue = kpi.latest_measurement?.value ?? null;
  const progress = calculateKpiProgress(currentValue, kpi.target_value, kpi.direction);
  const status = getKpiStatus(currentValue, kpi.target_value, kpi.direction);
  const frequencyConfig = KPI_FREQUENCY_CONFIG[kpi.frequency];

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

  const DirectionIcon =
    kpi.direction === "higher_is_better"
      ? TrendingUp
      : kpi.direction === "lower_is_better"
      ? TrendingDown
      : Target;

  return (
    <Card className={cn("p-3", !kpi.is_active && "opacity-60")}>
      <div className="flex items-start justify-between gap-2 mb-2">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="font-medium break-words">{kpi.name}</p>
            {!kpi.is_active && (
              <Badge variant="secondary" className="text-[10px] bg-gray-100 text-gray-500">
                Inactive
              </Badge>
            )}
          </div>
          {kpi.team && (
            <p className="text-xs text-muted-foreground truncate">{kpi.team.name}</p>
          )}
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm" className="h-8 w-8 p-0 -mr-1.5 -mt-1 flex-shrink-0">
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
            <DropdownMenuItem className="text-destructive" onClick={() => onDelete(kpi)}>
              <Trash2 className="h-4 w-4 mr-2" />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="flex items-center gap-2 text-sm mb-2">
        <span className={cn("font-semibold", getStatusColor())}>
          {formatKpiValue(currentValue, kpi.unit)}
        </span>
        <span className="text-muted-foreground">/</span>
        <span className="flex items-center gap-1 text-muted-foreground">
          <DirectionIcon className="h-3 w-3" />
          {formatKpiValue(kpi.target_value, kpi.unit)}
        </span>
        <Badge variant="outline" className="text-[10px] ml-auto">
          {frequencyConfig.label}
        </Badge>
      </div>

      <div className="flex items-center gap-2 mb-2">
        <Progress
          value={progress}
          className="h-2 flex-1"
          indicatorClassName={getProgressColor()}
        />
        <span className="text-xs text-muted-foreground w-9 text-right">
          {progress}%
        </span>
      </div>

      <div className="flex items-center justify-between text-xs text-muted-foreground">
        {kpi.owner ? (
          <div className="flex items-center gap-1.5">
            <Avatar className="h-5 w-5">
              <AvatarFallback className="text-[10px]">
                {kpi.owner.name.slice(0, 2).toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <span>{kpi.owner.name}</span>
          </div>
        ) : (
          <span>No owner</span>
        )}
        {kpi.latest_measurement && (
          <span>
            {new Date(kpi.latest_measurement.date).toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
            })}
          </span>
        )}
      </div>
    </Card>
  );
}
