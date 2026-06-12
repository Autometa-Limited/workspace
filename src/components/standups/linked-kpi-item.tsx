"use client";

import { X, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { KPI_FREQUENCY_CONFIG, KPI_DIRECTION_CONFIG } from "@/lib/types/kpis";
import type { StandupKpiInputType } from "@/lib/validations/standup-tasks";
import type { KpiOption } from "@/lib/types/standup-tasks";

interface LinkedKpiItemProps {
  kpi: KpiOption;
  kpiInput: StandupKpiInputType;
  onChange: (updates: Partial<StandupKpiInputType>) => void;
  onRemove: () => void;
}

export function LinkedKpiItem({
  kpi,
  kpiInput,
  onChange,
  onRemove,
}: LinkedKpiItemProps) {
  const formatTarget = () => {
    const formatted = kpi.target_value.toLocaleString();
    if (kpi.unit) {
      if (kpi.unit === "%" || kpi.unit === "$") {
        return kpi.unit === "$" ? `$${formatted}` : `${formatted}%`;
      }
      return `${formatted} ${kpi.unit}`;
    }
    return formatted;
  };

  return (
    <div className="border rounded-lg p-3 space-y-3 bg-muted/30">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <TrendingUp className="h-4 w-4 text-muted-foreground shrink-0" />
          <div className="flex-1 min-w-0">
            <div className="font-medium truncate">{kpi.name}</div>
            <div className="flex items-center gap-2 mt-1">
              <span className="text-xs text-muted-foreground">
                Target: {formatTarget()}
              </span>
              {kpi.team_name && (
                <Badge variant="outline" className="text-xs px-1.5 py-0">
                  {kpi.team_name}
                </Badge>
              )}
              <Badge variant="outline" className="text-xs px-1.5 py-0">
                {KPI_FREQUENCY_CONFIG[kpi.frequency as keyof typeof KPI_FREQUENCY_CONFIG]?.shortLabel || kpi.frequency}
              </Badge>
              <span className="text-xs">
                {KPI_DIRECTION_CONFIG[kpi.direction as keyof typeof KPI_DIRECTION_CONFIG]?.icon || ""}
              </span>
            </div>
          </div>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-6 w-6 shrink-0"
          onClick={onRemove}
        >
          <X className="h-4 w-4" />
        </Button>
      </div>

      {/* Value Input */}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor={`kpi-value-${kpi.id}`} className="text-xs text-muted-foreground">
            Your contribution{kpi.unit && ` (${kpi.unit})`}
          </Label>
          <Input
            id={`kpi-value-${kpi.id}`}
            type="number"
            step="any"
            placeholder="Enter value"
            value={kpiInput.value || ""}
            onChange={(e) => {
              const val = e.target.value;
              onChange({ value: val === "" ? 0 : parseFloat(val) });
            }}
            className="mt-1 h-8"
          />
        </div>
        <div>
          <Label htmlFor={`kpi-notes-${kpi.id}`} className="text-xs text-muted-foreground">
            Notes (optional)
          </Label>
          <Input
            id={`kpi-notes-${kpi.id}`}
            placeholder="Context..."
            value={kpiInput.notes || ""}
            onChange={(e) => onChange({ notes: e.target.value || null })}
            className="mt-1 h-8"
          />
        </div>
      </div>
    </div>
  );
}
