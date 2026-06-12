"use client";

import { useState } from "react";
import { ChevronsUpDown, TrendingUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Badge } from "@/components/ui/badge";
import { KPI_FREQUENCY_CONFIG, KPI_DIRECTION_CONFIG } from "@/lib/types/kpis";
import type { KpiOption } from "@/lib/types/standup-tasks";
import { useOrgConfig } from "@/contexts/org-config-context";

interface KpiPickerProps {
  kpis: KpiOption[];
  selectedKpiIds: string[];
  onSelect: (kpi: KpiOption) => void;
  disabled?: boolean;
}

export function KpiPicker({
  kpis,
  selectedKpiIds,
  onSelect,
  disabled = false,
}: KpiPickerProps) {
  const { singular, plural } = useOrgConfig();
  const K = plural("KPIs");
  const Ks = singular("KPIs");
  const [open, setOpen] = useState(false);

  // Filter out already selected KPIs
  const availableKpis = kpis.filter(
    (kpi) => !selectedKpiIds.includes(kpi.id)
  );

  // Group by team
  const kpisByTeam: Record<string, KpiOption[]> = {};
  const personalKpis: KpiOption[] = [];

  availableKpis.forEach((kpi) => {
    if (kpi.team_name) {
      if (!kpisByTeam[kpi.team_name]) {
        kpisByTeam[kpi.team_name] = [];
      }
      kpisByTeam[kpi.team_name].push(kpi);
    } else {
      personalKpis.push(kpi);
    }
  });

  const handleSelect = (kpi: KpiOption) => {
    onSelect(kpi);
    setOpen(false);
  };

  const formatTarget = (kpi: KpiOption) => {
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
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          role="combobox"
          aria-expanded={open}
          disabled={disabled || availableKpis.length === 0}
          className="gap-2"
        >
          <TrendingUp className="h-4 w-4" />
          Add {Ks}
          <ChevronsUpDown className="h-3 w-3 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[400px] p-0" align="start">
        <Command>
          <CommandInput placeholder={`Search ${K}...`} />
          <CommandList className="max-h-[300px] overflow-y-auto">
            <CommandEmpty>No {K} found.</CommandEmpty>

            {/* Personal/Owned KPIs */}
            {personalKpis.length > 0 && (
              <CommandGroup heading={`Your ${K}`}>
                {personalKpis.map((kpi) => (
                  <CommandItem
                    key={kpi.id}
                    value={`${kpi.id}-${kpi.name}`}
                    onSelect={() => handleSelect(kpi)}
                    className="flex items-center gap-2"
                  >
                    <TrendingUp className="h-4 w-4 text-muted-foreground shrink-0" />
                    <div className="flex flex-col flex-1 overflow-hidden">
                      <span className="truncate font-medium">{kpi.name}</span>
                      <div className="flex items-center gap-2 mt-1">
                        <span className="text-xs text-muted-foreground">
                          Target: {formatTarget(kpi)}
                        </span>
                        <Badge variant="outline" className="text-xs px-1.5 py-0">
                          {KPI_FREQUENCY_CONFIG[kpi.frequency as keyof typeof KPI_FREQUENCY_CONFIG]?.shortLabel || kpi.frequency}
                        </Badge>
                        <span className="text-xs">
                          {KPI_DIRECTION_CONFIG[kpi.direction as keyof typeof KPI_DIRECTION_CONFIG]?.icon || ""}
                        </span>
                      </div>
                    </div>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}

            {/* Team KPIs */}
            {Object.entries(kpisByTeam).map(([teamName, teamKpis]) => (
              <CommandGroup key={teamName} heading={teamName}>
                {teamKpis.map((kpi) => (
                  <CommandItem
                    key={kpi.id}
                    value={`${kpi.id}-${kpi.name}-${teamName}`}
                    onSelect={() => handleSelect(kpi)}
                    className="flex items-center gap-2"
                  >
                    <TrendingUp className="h-4 w-4 text-muted-foreground shrink-0" />
                    <div className="flex flex-col flex-1 overflow-hidden">
                      <span className="truncate font-medium">{kpi.name}</span>
                      <div className="flex items-center gap-2 mt-1">
                        <span className="text-xs text-muted-foreground">
                          Target: {formatTarget(kpi)}
                        </span>
                        <Badge variant="outline" className="text-xs px-1.5 py-0">
                          {KPI_FREQUENCY_CONFIG[kpi.frequency as keyof typeof KPI_FREQUENCY_CONFIG]?.shortLabel || kpi.frequency}
                        </Badge>
                        <span className="text-xs">
                          {KPI_DIRECTION_CONFIG[kpi.direction as keyof typeof KPI_DIRECTION_CONFIG]?.icon || ""}
                        </span>
                      </div>
                    </div>
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
