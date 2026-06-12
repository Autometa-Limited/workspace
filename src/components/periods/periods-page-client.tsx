"use client";

import { useState, useMemo } from "react";
import { PeriodList } from "./period-list";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Period } from "@/lib/types/periods";
import { useOrgConfig } from "@/contexts/org-config-context";

interface PeriodsPageClientProps {
  periods: Period[];
  parentPeriods: { id: string; name: string }[];
  orgSlug: string;
}

type PeriodTypeFilter = "all" | "annual" | "quarter" | "month" | "custom" | "ongoing";

export function PeriodsPageClient({ periods, parentPeriods, orgSlug }: PeriodsPageClientProps) {
  const { singular } = useOrgConfig();
  const pLow = singular("Periods").toLowerCase();
  const [typeFilter, setTypeFilter] = useState<PeriodTypeFilter>("all");

  const filteredPeriods = useMemo(() => {
    if (typeFilter === "all") return periods;
    return periods.filter((p) => p.type === typeFilter);
  }, [periods, typeFilter]);

  const typeCounts = useMemo(() => {
    return {
      all: periods.length,
      annual: periods.filter((p) => p.type === "annual").length,
      quarter: periods.filter((p) => p.type === "quarter").length,
      month: periods.filter((p) => p.type === "month").length,
      custom: periods.filter((p) => p.type === "custom").length,
      ongoing: periods.filter((p) => p.type === "ongoing").length,
    };
  }, [periods]);

  return (
    <div className="space-y-4">
      {/* Filter */}
      <div className="flex items-center gap-4">
        <Select value={typeFilter} onValueChange={(v) => setTypeFilter(v as PeriodTypeFilter)}>
          <SelectTrigger className="w-full sm:w-48">
            <SelectValue placeholder="Filter by type" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Types ({typeCounts.all})</SelectItem>
            <SelectItem value="annual">Annual ({typeCounts.annual})</SelectItem>
            <SelectItem value="quarter">Quarter ({typeCounts.quarter})</SelectItem>
            <SelectItem value="month">Month ({typeCounts.month})</SelectItem>
            <SelectItem value="custom">Custom ({typeCounts.custom})</SelectItem>
            <SelectItem value="ongoing">Ongoing ({typeCounts.ongoing})</SelectItem>
          </SelectContent>
        </Select>

        <span className="text-sm text-muted-foreground">
          {filteredPeriods.length} {pLow}{filteredPeriods.length !== 1 ? "s" : ""}
        </span>
      </div>

      {/* List */}
      <PeriodList periods={filteredPeriods} parentPeriods={parentPeriods} orgSlug={orgSlug} />
    </div>
  );
}
