"use client";

import { useState, useMemo, useTransition } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { SprintCard } from "./sprint-card";
import { SprintListView } from "./sprint-list-view";
import { CreateSprintDialog } from "./create-sprint-dialog";
import { CloseSprintDialog } from "./close-sprint-dialog";
import { EditSprintDialog } from "./edit-sprint-dialog";
import {
  SprintWithRelations,
  SprintStatus,
  SPRINT_STATUS_CONFIG,
} from "@/lib/types/sprints";
import { TaskWithSprintCount } from "@/lib/types/sprint-history";
import { startSprint, cancelSprint, deleteSprint } from "@/lib/actions/sprints";
import {
  getIncompleteTasksWithHistory,
  getAvailableTargetSprints,
} from "@/lib/actions/sprint-history";
import { toast } from "sonner";
import { X, AlertTriangle, LayoutGrid, List } from "lucide-react";
import { useOrgConfig } from "@/contexts/org-config-context";

interface SprintsPageClientProps {
  initialSprints: SprintWithRelations[];
  teams: { id: string; name: string }[];
  suggestedSprintNumber: number;
  teamId: string;
  orgSlug: string;
}

export function SprintsPageClient({
  initialSprints,
  teams,
  suggestedSprintNumber,
  teamId,
  orgSlug,
}: SprintsPageClientProps) {
  const { plural, singular } = useOrgConfig();
  const S = singular("Sprints"); // "Sprint" or the org's alias, e.g. "Epic"
  const P = plural("Sprints"); // "Sprints" or "Epics"

  const [view, setView] = useState<"grid" | "list">("grid");
  const [selectedStatus, setSelectedStatus] = useState<SprintStatus | null>(
    null,
  );
  const [isPending, startTransition] = useTransition();

  // Dialog states
  const [sprintToComplete, setSprintToComplete] =
    useState<SprintWithRelations | null>(null);
  const [sprintToCancel, setSprintToCancel] =
    useState<SprintWithRelations | null>(null);
  const [sprintToEdit, setSprintToEdit] = useState<SprintWithRelations | null>(
    null,
  );
  const [sprintToDelete, setSprintToDelete] =
    useState<SprintWithRelations | null>(null);

  // Close sprint dialog data
  const [incompleteTasksForClose, setIncompleteTasksForClose] = useState<
    TaskWithSprintCount[]
  >([]);
  const [availableSprintsForClose, setAvailableSprintsForClose] = useState<
    { id: string; name: string; status: string }[]
  >([]);

  const filteredSprints = useMemo(() => {
    return initialSprints.filter((sprint) => {
      if (selectedStatus && sprint.status !== selectedStatus) {
        return false;
      }
      return true;
    });
  }, [initialSprints, selectedStatus]);

  const handleClearFilters = () => {
    setSelectedStatus(null);
  };

  const hasFilters = selectedStatus;

  // Group sprints by status for better organization
  const activeSprints = filteredSprints.filter((s) => s.status === "active");
  const planningSprints = filteredSprints.filter(
    (s) => s.status === "planning",
  );
  const completedSprints = filteredSprints.filter(
    (s) => s.status === "completed",
  );
  const cancelledSprints = filteredSprints.filter(
    (s) => s.status === "cancelled",
  );

  // Track which teams have active sprints (prevents starting another sprint for same team)
  const teamsWithActiveSprints = useMemo(() => {
    return new Set(
      initialSprints.filter((s) => s.status === "active").map((s) => s.team_id),
    );
  }, [initialSprints]);

  const handleStartSprint = async (sprint: SprintWithRelations) => {
    startTransition(async () => {
      const result = await startSprint(sprint.id);
      if (!result.success) {
        toast.error(`Failed to start ${S.toLowerCase()}`, {
          description: result.error,
        });
      } else {
        toast.success(
          `${S} "${sprint.name || `${S} ${sprint.number}`}" is now active`,
        );
      }
    });
  };

  const handleCancelSprint = async () => {
    if (!sprintToCancel) return;

    startTransition(async () => {
      const result = await cancelSprint(sprintToCancel.id);
      if (!result.success) {
        toast.error(`Failed to cancel ${S.toLowerCase()}`, {
          description: result.error,
        });
      } else {
        toast.success(`${S} cancelled`);
      }
      setSprintToCancel(null);
    });
  };

  const handleDeleteSprint = async () => {
    if (!sprintToDelete) return;

    startTransition(async () => {
      const result = await deleteSprint(sprintToDelete.id);
      if (!result.success) {
        toast.error(`Failed to delete ${S.toLowerCase()}`, {
          description: result.error,
        });
      } else {
        toast.success(`${S} deleted`);
      }
      setSprintToDelete(null);
    });
  };

  // Open close sprint dialog with fetched data
  const handleOpenCloseDialog = async (sprint: SprintWithRelations) => {
    // Fetch incomplete tasks and available sprints in parallel
    const [tasks, sprints] = await Promise.all([
      getIncompleteTasksWithHistory(sprint.id),
      sprint.team_id
        ? getAvailableTargetSprints(sprint.team_id, sprint.id)
        : Promise.resolve([]),
    ]);
    setIncompleteTasksForClose(tasks);
    setAvailableSprintsForClose(sprints);
    setSprintToComplete(sprint);
  };

  const handleEdit = (sprint: SprintWithRelations) => {
    setSprintToEdit(sprint);
  };

  const renderSprintGrid = (sprints: SprintWithRelations[]) => (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
      {sprints.map((sprint) => (
        <SprintCard
          key={sprint.id}
          sprint={sprint}
          orgSlug={orgSlug}
          hasActiveSprintForTeam={teamsWithActiveSprints.has(sprint.team_id)}
          onEdit={handleEdit}
          onStart={handleStartSprint}
          onComplete={handleOpenCloseDialog}
          onCancel={setSprintToCancel}
          onDelete={setSprintToDelete}
        />
      ))}
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 sm:gap-3">
          {/* Status Filter */}
          <Select
            value={selectedStatus || "all"}
            onValueChange={(v) =>
              setSelectedStatus(v === "all" ? null : (v as SprintStatus))
            }
          >
            <SelectTrigger
              className={cn(
                "w-[120px] sm:w-[140px] shrink-0",
                selectedStatus &&
                  SPRINT_STATUS_CONFIG[selectedStatus]?.borderColor,
              )}
            >
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Status</SelectItem>
              {Object.entries(SPRINT_STATUS_CONFIG).map(([status, config]) => (
                <SelectItem key={status} value={status}>
                  {config.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Tabs
            value={view}
            onValueChange={(v) => setView(v as "grid" | "list")}
          >
            <TabsList className="h-9">
              <TabsTrigger value="grid" className="px-2 sm:px-3">
                <LayoutGrid className="h-4 w-4" />
              </TabsTrigger>
              <TabsTrigger value="list" className="px-2 sm:px-3">
                <List className="h-4 w-4" />
              </TabsTrigger>
            </TabsList>
          </Tabs>

          {hasFilters && (
            <Button
              variant="ghost"
              size="sm"
              onClick={handleClearFilters}
              className="h-9 px-2 text-muted-foreground"
            >
              <X className="h-4 w-4" />
              <span className="hidden sm:inline ml-1">Clear</span>
            </Button>
          )}
        </div>

        <CreateSprintDialog
          suggestedNumber={suggestedSprintNumber}
          teamId={teamId}
          teamName={teams.find((t) => t.id === teamId)?.name ?? ""}
        />
      </div>

      {/* Sprint Count */}
      <div className="text-sm text-muted-foreground">
        {filteredSprints.length}{" "}
        {(filteredSprints.length === 1 ? S : P).toLowerCase()}
        {hasFilters && <span> (filtered from {initialSprints.length})</span>}
      </div>

      {/* Sprints View */}
      {filteredSprints.length === 0 ? (
        <div className="flex items-center justify-center h-48 border rounded-lg bg-muted/30">
          <p className="text-muted-foreground">No {P.toLowerCase()} found</p>
        </div>
      ) : view === "list" ? (
        <SprintListView
          sprints={filteredSprints}
          orgSlug={orgSlug}
          teamsWithActiveSprints={teamsWithActiveSprints}
          onEdit={handleEdit}
          onStart={handleStartSprint}
          onComplete={handleOpenCloseDialog}
          onCancel={setSprintToCancel}
          onDelete={setSprintToDelete}
        />
      ) : (
        <div className="space-y-8">
          {activeSprints.length > 0 && (
            <section>
              <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-info" />
                Active {P}
              </h2>
              {renderSprintGrid(activeSprints)}
            </section>
          )}

          {planningSprints.length > 0 && (
            <section>
              <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-warning" />
                Planning
              </h2>
              {renderSprintGrid(planningSprints)}
            </section>
          )}

          {completedSprints.length > 0 && (
            <section>
              <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-success" />
                Completed
              </h2>
              {renderSprintGrid(completedSprints)}
            </section>
          )}

          {cancelledSprints.length > 0 && (
            <section>
              <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-gray-400" />
                Cancelled
              </h2>
              {renderSprintGrid(cancelledSprints)}
            </section>
          )}
        </div>
      )}

      {/* Close Sprint Dialog */}
      {sprintToComplete && (
        <CloseSprintDialog
          sprint={sprintToComplete}
          open={!!sprintToComplete}
          onOpenChange={(open) => {
            if (!open) {
              setSprintToComplete(null);
              setIncompleteTasksForClose([]);
              setAvailableSprintsForClose([]);
            }
          }}
          incompleteTasks={incompleteTasksForClose}
          availableSprints={availableSprintsForClose}
        />
      )}

      {/* Cancel Sprint Confirmation Dialog */}
      <Dialog
        open={!!sprintToCancel}
        onOpenChange={(open) => !open && setSprintToCancel(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-destructive" />
              Cancel {S}
            </DialogTitle>
            <DialogDescription>
              Are you sure you want to cancel &quot;
              {sprintToCancel?.name || `Sprint ${sprintToCancel?.number}`}
              &quot;? This action cannot be undone. Tasks will remain linked to
              this sprint.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSprintToCancel(null)}>
              Keep {S}
            </Button>
            <Button
              variant="destructive"
              onClick={handleCancelSprint}
              disabled={isPending}
            >
              {isPending ? "Cancelling..." : `Cancel ${S}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Sprint Confirmation Dialog */}
      <Dialog
        open={!!sprintToDelete}
        onOpenChange={(open) => !open && setSprintToDelete(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-destructive" />
              Delete {S}
            </DialogTitle>
            <DialogDescription>
              Are you sure you want to delete &quot;
              {sprintToDelete?.name || `Sprint ${sprintToDelete?.number}`}
              &quot;? This action cannot be undone. All tasks in this sprint
              will be unassigned.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSprintToDelete(null)}>
              Keep {S}
            </Button>
            <Button
              variant="destructive"
              onClick={handleDeleteSprint}
              disabled={isPending}
            >
              {isPending ? "Deleting..." : `Delete ${S}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Sprint Dialog */}
      <EditSprintDialog
        sprint={sprintToEdit}
        open={!!sprintToEdit}
        onOpenChange={(open) => !open && setSprintToEdit(null)}
      />
    </div>
  );
}
