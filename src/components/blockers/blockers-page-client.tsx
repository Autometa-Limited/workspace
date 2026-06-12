"use client";

import { useState, useMemo } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BlockerCard } from "./blocker-card";
import { BlockerListView } from "./blocker-list-view";
import { ReportBlockerDialog } from "./report-blocker-dialog";
import {
  BlockerWithRelations,
  BlockerPriority,
  BLOCKER_PRIORITY_CONFIG,
} from "@/lib/types/blockers";
import {
  Plus,
  X,
  AlertTriangle,
  CheckCircle2,
  LayoutGrid,
  List,
} from "lucide-react";
import { useOrgConfig } from "@/contexts/org-config-context";

interface Person {
  id: string;
  name: string;
}

interface Team {
  id: string;
  name: string;
}

interface Task {
  id: string;
  title: string;
  status: string;
}

interface BlockersPageClientProps {
  initialBlockers: BlockerWithRelations[];
  people: Person[];
  teams: Team[];
  tasks?: Task[];
  orgSlug: string;
}

export function BlockersPageClient({
  initialBlockers,
  people,
  teams,
  tasks = [],
  orgSlug,
}: BlockersPageClientProps) {
  const { singular } = useOrgConfig();
  const B = singular("Blockers");
  const bLow = B.toLowerCase();
  const [view, setView] = useState<"list" | "cards">("list");
  const [viewTab, setViewTab] = useState<"active" | "resolved">("active");
  const [selectedPriority, setSelectedPriority] =
    useState<BlockerPriority | null>(null);
  const [selectedOwner, setSelectedOwner] = useState<string | null>(null);
  const [selectedTeam, setSelectedTeam] = useState<string | null>(null);
  const [reportDialogOpen, setReportDialogOpen] = useState(false);

  const filteredBlockers = useMemo(() => {
    return initialBlockers.filter((blocker) => {
      // View tab filter
      if (viewTab === "active") {
        if (blocker.status === "resolved" || blocker.status === "cancelled") {
          return false;
        }
      } else {
        if (blocker.status !== "resolved" && blocker.status !== "cancelled") {
          return false;
        }
      }

      // Priority filter
      if (selectedPriority && blocker.priority !== selectedPriority) {
        return false;
      }

      // Owner filter
      if (selectedOwner) {
        if (selectedOwner === "unassigned") {
          if (blocker.owner_id) return false;
        } else {
          if (blocker.owner_id !== selectedOwner) return false;
        }
      }

      // Team filter (blocked team)
      if (selectedTeam && blocker.blocked_team_id !== selectedTeam) {
        return false;
      }

      return true;
    });
  }, [initialBlockers, viewTab, selectedPriority, selectedOwner, selectedTeam]);

  const handleClearFilters = () => {
    setSelectedPriority(null);
    setSelectedOwner(null);
    setSelectedTeam(null);
  };

  const hasFilters = selectedPriority || selectedOwner || selectedTeam;

  // Stats for tabs
  const activeCount = initialBlockers.filter(
    (b) => b.status !== "resolved" && b.status !== "cancelled",
  ).length;
  const resolvedCount = initialBlockers.filter(
    (b) => b.status === "resolved" || b.status === "cancelled",
  ).length;
  const criticalCount = initialBlockers.filter(
    (b) =>
      b.priority === "critical" &&
      b.status !== "resolved" &&
      b.status !== "cancelled",
  ).length;

  // Sort blockers: critical first, then by created date
  const sortedBlockers = [...filteredBlockers].sort((a, b) => {
    const priorityOrder = { critical: 0, high: 1, medium: 2, low: 3 };
    const priorityDiff = priorityOrder[a.priority] - priorityOrder[b.priority];
    if (priorityDiff !== 0) return priorityDiff;
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });

  return (
    <div className="space-y-6">
      {/* Critical Alert Banner */}
      {criticalCount > 0 && viewTab === "active" && (
        <div className="flex items-center gap-3 p-4 rounded-lg bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-800">
          <AlertTriangle className="h-5 w-5 text-destructive" />
          <span className="text-sm font-medium text-red-700 dark:text-red-300">
            {criticalCount} critical {bLow}{criticalCount !== 1 ? "s" : ""}{" "}
            requiring immediate attention
          </span>
        </div>
      )}

      {/* Toolbar */}
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div className="flex items-center gap-3 flex-wrap">
          {/* View Tabs */}
          <Tabs
            value={viewTab}
            onValueChange={(v) => setViewTab(v as "active" | "resolved")}
          >
            <TabsList>
              <TabsTrigger value="active" className="gap-2">
                <AlertTriangle className="h-4 w-4" />
                Active
                <span className="ml-1 rounded-full bg-muted px-2 py-0.5 text-xs">
                  {activeCount}
                </span>
              </TabsTrigger>
              <TabsTrigger value="resolved" className="gap-2">
                <CheckCircle2 className="h-4 w-4" />
                Resolved
                <span className="ml-1 rounded-full bg-muted px-2 py-0.5 text-xs">
                  {resolvedCount}
                </span>
              </TabsTrigger>
            </TabsList>
          </Tabs>

          {/* Priority Filter */}
          <Select
            value={selectedPriority || "all"}
            onValueChange={(v) =>
              setSelectedPriority(v === "all" ? null : (v as BlockerPriority))
            }
          >
            <SelectTrigger className="w-[130px]">
              <SelectValue placeholder="Priority" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Priority</SelectItem>
              {Object.entries(BLOCKER_PRIORITY_CONFIG).map(
                ([priority, config]) => (
                  <SelectItem key={priority} value={priority}>
                    {config.label}
                  </SelectItem>
                ),
              )}
            </SelectContent>
          </Select>

          {/* Owner Filter */}
          <Select
            value={selectedOwner || "all"}
            onValueChange={(v) => setSelectedOwner(v === "all" ? null : v)}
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

          {/* Team Filter */}
          <Select
            value={selectedTeam || "all"}
            onValueChange={(v) => setSelectedTeam(v === "all" ? null : v)}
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
          <Button onClick={() => setReportDialogOpen(true)}>
            <Plus className="h-4 w-4 mr-2" />
            Report {B}
          </Button>
        </div>
      </div>

      {/* Blocker Count */}
      <div className="text-sm text-muted-foreground">
        {filteredBlockers.length} {bLow}
        {filteredBlockers.length !== 1 ? "s" : ""}
        {hasFilters && <span> (filtered)</span>}
      </div>

      {/* Blockers Display */}
      {sortedBlockers.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-48 border rounded-lg bg-muted/30">
          {viewTab === "active" ? (
            <>
              <CheckCircle2 className="h-12 w-12 text-success mb-3" />
              <p className="text-muted-foreground font-medium">
                No active {bLow}s
              </p>
              <p className="text-sm text-muted-foreground">All clear!</p>
            </>
          ) : (
            <p className="text-muted-foreground">No resolved {bLow}s</p>
          )}
        </div>
      ) : (
        <BlockerListView blockers={sortedBlockers} orgSlug={orgSlug} />
      )}

      {/* Report Blocker Dialog */}
      <ReportBlockerDialog
        open={reportDialogOpen}
        onOpenChange={setReportDialogOpen}
        teams={teams}
        tasks={tasks}
      />
    </div>
  );
}
