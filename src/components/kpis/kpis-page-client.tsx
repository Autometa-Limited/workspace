"use client";

import { useState, useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { KpiCard } from "./kpi-card";
import { KpiListView } from "./kpi-list-view";
import { KpiFormDialog } from "./kpi-form-dialog";
import { RecordMeasurementDialog } from "./record-measurement-dialog";
import {
  KpiWithRelations,
  KpiFrequency,
  KPI_FREQUENCY_CONFIG,
  getKpiStatus,
} from "@/lib/types/kpis";
import {
  Plus,
  X,
  TrendingUp,
  AlertTriangle,
  CheckCircle2,
  LayoutGrid,
  List,
} from "lucide-react";
import { useOrgConfig } from "@/contexts/org-config-context";

interface Team {
  id: string;
  name: string;
}

interface Person {
  id: string;
  name: string;
}

interface KpisPageClientProps {
  initialKpis: KpiWithRelations[];
  teams: Team[];
  people: Person[];
}

export function KpisPageClient({
  initialKpis,
  teams,
  people,
}: KpisPageClientProps) {
  const { singular } = useOrgConfig();
  const K = singular("KPIs");
  const router = useRouter();
  const searchParams = useSearchParams();

  const setParam = (key: string, value: string | null) => {
    const params = new URLSearchParams(searchParams.toString());
    value ? params.set(key, value) : params.delete(key);
    router.replace(`?${params.toString()}`, { scroll: false });
  };

  const toOwnerParam = (id: string, name: string) => {
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    return `${slug}-${id.replace(/-/g, "").slice(0, 6)}`;
  };

  // All filters URL-driven
  const viewTab = (searchParams.get("tab") === "inactive" ? "inactive" : "active") as "active" | "inactive";
  const selectedFrequency = (searchParams.get("freq") as KpiFrequency | null) ?? null;
  const teamNameParam = searchParams.get("team");
  const selectedTeam = teamNameParam
    ? (teams.find((t) => t.name === teamNameParam)?.id ?? null)
    : null;
  const ownerParam = searchParams.get("owner");
  const selectedOwner: string | null = ownerParam === "unassigned"
    ? "unassigned"
    : ownerParam
      ? (people.find((p) => p.id.replace(/-/g, "").startsWith(ownerParam.slice(-6)))?.id ?? null)
      : null;

  // Dialog states
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [editingKpi, setEditingKpi] = useState<KpiWithRelations | null>(null);
  const [recordingKpi, setRecordingKpi] = useState<KpiWithRelations | null>(
    null,
  );

  const filteredKpis = useMemo(() => {
    return initialKpis.filter((kpi) => {
      // Active/Inactive filter
      if (viewTab === "active" && !kpi.is_active) return false;
      if (viewTab === "inactive" && kpi.is_active) return false;

      // Frequency filter
      if (selectedFrequency && kpi.frequency !== selectedFrequency)
        return false;

      // Team filter
      if (selectedTeam && kpi.team_id !== selectedTeam) return false;

      // Owner filter
      if (selectedOwner) {
        if (selectedOwner === "unassigned") {
          if (kpi.owner_id) return false;
        } else {
          if (kpi.owner_id !== selectedOwner) return false;
        }
      }

      return true;
    });
  }, [initialKpis, viewTab, selectedFrequency, selectedTeam, selectedOwner]);

  const handleClearFilters = () => {
    const params = new URLSearchParams(searchParams.toString());
    ["freq", "team", "owner"].forEach((k) => params.delete(k));
    router.replace(`?${params.toString()}`, { scroll: false });
  };

  const hasFilters = selectedFrequency || selectedTeam || selectedOwner;

  // Stats
  const activeKpis = initialKpis.filter((k) => k.is_active);
  const inactiveKpis = initialKpis.filter((k) => !k.is_active);

  const onTrackCount = activeKpis.filter((k) => {
    const status = getKpiStatus(
      k.latest_measurement?.value ?? null,
      k.target_value,
      k.direction,
    );
    return status === "on_track";
  }).length;

  const atRiskCount = activeKpis.filter((k) => {
    const status = getKpiStatus(
      k.latest_measurement?.value ?? null,
      k.target_value,
      k.direction,
    );
    return status === "at_risk";
  }).length;

  const behindCount = activeKpis.filter((k) => {
    const status = getKpiStatus(
      k.latest_measurement?.value ?? null,
      k.target_value,
      k.direction,
    );
    return status === "behind";
  }).length;

  return (
    <div className="space-y-6">
      {/* Summary Stats */}
      {viewTab === "active" && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
          <div className="flex items-center gap-3 p-4 rounded-lg bg-green-50 dark:bg-green-950 border border-green-200 dark:border-green-800">
            <CheckCircle2 className="h-8 w-8 text-success" />
            <div>
              <p className="text-2xl font-bold text-green-700 dark:text-green-300">
                {onTrackCount}
              </p>
              <p className="text-sm text-success dark:text-success">
                On Track
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 p-4 rounded-lg bg-amber-50 dark:bg-amber-950 border border-amber-200 dark:border-amber-800">
            <AlertTriangle className="h-8 w-8 text-warning" />
            <div>
              <p className="text-2xl font-bold text-amber-700 dark:text-amber-300">
                {atRiskCount}
              </p>
              <p className="text-sm text-warning dark:text-warning">
                At Risk
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 p-4 rounded-lg bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-800">
            <TrendingUp className="h-8 w-8 text-destructive rotate-180" />
            <div>
              <p className="text-2xl font-bold text-red-700 dark:text-red-300">
                {behindCount}
              </p>
              <p className="text-sm text-destructive dark:text-destructive">Behind</p>
            </div>
          </div>
        </div>
      )}

      {/* Toolbar */}
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div className="flex items-center gap-3 flex-wrap">
          {/* View Tabs */}
          <Tabs
            value={viewTab}
            onValueChange={(v) => setParam("tab", v === "active" ? null : v)}
          >
            <TabsList>
              <TabsTrigger value="active">
                Active
                <span className="ml-1.5 rounded-full bg-muted px-2 py-0.5 text-xs">
                  {activeKpis.length}
                </span>
              </TabsTrigger>
              <TabsTrigger value="inactive">
                Inactive
                <span className="ml-1.5 rounded-full bg-muted px-2 py-0.5 text-xs">
                  {inactiveKpis.length}
                </span>
              </TabsTrigger>
            </TabsList>
          </Tabs>

          {/* Frequency Filter */}
          <Select
            value={selectedFrequency || "all"}
            onValueChange={(v) => setParam("freq", v === "all" ? null : v)}
          >
            <SelectTrigger className="w-[130px]">
              <SelectValue placeholder="Frequency" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Frequency</SelectItem>
              {Object.entries(KPI_FREQUENCY_CONFIG).map(([key, config]) => (
                <SelectItem key={key} value={key}>
                  {config.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Team Filter */}
          <Select
            value={selectedTeam || "all"}
            onValueChange={(v) => {
              const team = teams.find((t) => t.id === v);
              setParam("team", v === "all" ? null : (team?.name ?? v));
            }}
          >
            <SelectTrigger className="w-[150px]">
              <SelectValue placeholder="Team" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Teams</SelectItem>
              {teams.map((team) => (
                <SelectItem key={team.id} value={team.id}>
                  {team.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Owner Filter */}
          <Select
            value={selectedOwner || "all"}
            onValueChange={(v) => {
              if (v === "all") { setParam("owner", null); return; }
              if (v === "unassigned") { setParam("owner", "unassigned"); return; }
              const person = people.find((p) => p.id === v);
              setParam("owner", person ? toOwnerParam(person.id, person.name) : null);
            }}
          >
            <SelectTrigger className="w-[150px]">
              <SelectValue placeholder="Owner" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Owners</SelectItem>
              <SelectItem value="unassigned">Unassigned</SelectItem>
              {people.map((person) => (
                <SelectItem key={person.id} value={person.id}>
                  {person.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {hasFilters && (
            <Button
              variant="ghost"
              size="sm"
              onClick={handleClearFilters}
              className="h-9 px-2 text-muted-foreground"
            >
              <X className="h-4 w-4 mr-1" />
              Clear
            </Button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Button onClick={() => setShowCreateDialog(true)}>
            <Plus className="h-4 w-4 mr-2" />
            New {K}
          </Button>
        </div>
      </div>

      {/* KPI Count */}
      <div className="text-sm text-muted-foreground">
        {filteredKpis.length} {K}{filteredKpis.length !== 1 ? "s" : ""}
        {hasFilters && <span> (filtered)</span>}
      </div>

      {/* KPIs Display */}
      {filteredKpis.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-48 border rounded-lg bg-muted/30">
          <TrendingUp className="h-12 w-12 text-muted-foreground mb-3" />
          <p className="text-muted-foreground font-medium">No {K}s found</p>
          <p className="text-sm text-muted-foreground">
            {viewTab === "active"
              ? `Create your first ${K} to start tracking`
              : `No inactive ${K}s`}
          </p>
        </div>
      ) : (
        <KpiListView
          kpis={filteredKpis}
          onEdit={setEditingKpi}
          onRecordMeasurement={setRecordingKpi}
        />
      )}

      {/* Create/Edit Dialog */}
      <KpiFormDialog
        open={showCreateDialog || !!editingKpi}
        onOpenChange={(open) => {
          if (!open) {
            setShowCreateDialog(false);
            setEditingKpi(null);
          }
        }}
        kpi={editingKpi}
        teams={teams}
        people={people}
      />

      {/* Record Measurement Dialog */}
      <RecordMeasurementDialog
        open={!!recordingKpi}
        onOpenChange={(open) => {
          if (!open) setRecordingKpi(null);
        }}
        kpi={recordingKpi}
      />
    </div>
  );
}
