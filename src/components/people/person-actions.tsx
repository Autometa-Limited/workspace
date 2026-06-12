"use client";

import { useState } from "react";
import { MoreHorizontal, UserMinus, UserCheck, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import {
  deactivatePerson,
  reactivatePerson,
  addPersonToTeam,
  removePersonFromTeam,
  togglePersonLeave,
} from "@/lib/actions/people";
import { toast } from "sonner";
import { Palmtree } from "lucide-react";

interface PersonActionsProps {
  personId: string;
  personName: string;
  isActive: boolean;
  isOnLeave: boolean;
  currentTeams: { id: string; name: string }[];
  allTeams: { id: string; name: string }[];
  isSelf: boolean;
}

export function PersonActions({
  personId,
  personName,
  isActive,
  isOnLeave,
  currentTeams,
  allTeams,
  isSelf,
}: PersonActionsProps) {
  const [loading, setLoading] = useState(false);
  const [showDeactivateDialog, setShowDeactivateDialog] = useState(false);
  const [teamToRemove, setTeamToRemove] = useState<{
    id: string;
    name: string;
  } | null>(null);

  const availableTeams = allTeams.filter(
    (t) => !currentTeams.find((ct) => ct.id === t.id),
  );

  const handleDeactivate = async () => {
    setLoading(true);
    await deactivatePerson(personId);
    setLoading(false);
    setShowDeactivateDialog(false);
  };

  const handleReactivate = async () => {
    setLoading(true);
    await reactivatePerson(personId);
    setLoading(false);
  };

  const handleAddToTeam = async (teamId: string) => {
    setLoading(true);
    await addPersonToTeam(personId, teamId);
    setLoading(false);
  };

  const handleRemoveFromTeam = async () => {
    if (!teamToRemove) return;
    setLoading(true);
    await removePersonFromTeam(personId, teamToRemove.id);
    setLoading(false);
    setTeamToRemove(null);
  };

  const handleToggleLeave = async () => {
    setLoading(true);
    const result = await togglePersonLeave(personId, !isOnLeave);
    if (result.success) {
      toast.success(
        isOnLeave
          ? `${personName} marked as back from leave`
          : `${personName} marked as on leave`,
      );
    } else {
      toast.error("Failed to update leave status", {
        description: result.error,
      });
    }
    setLoading(false);
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
            <MoreHorizontal className="h-4 w-4" />
            <span className="sr-only">Open menu</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          {isActive && (
            <>
              {/* Add to Team */}
              {availableTeams.length > 0 && (
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger>
                    <Users className="mr-2 h-4 w-4" />
                    Add to Team
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent>
                    {availableTeams.map((team) => (
                      <DropdownMenuItem
                        key={team.id}
                        onClick={() => handleAddToTeam(team.id)}
                        disabled={loading}
                      >
                        {team.name}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              )}

              {/* Remove from Team */}
              {currentTeams.length > 0 && (
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger>
                    <X className="mr-2 h-4 w-4" />
                    Remove from Team
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent>
                    {currentTeams.map((team) => (
                      <DropdownMenuItem
                        key={team.id}
                        onClick={() => setTeamToRemove(team)}
                        className="text-destructive focus:text-destructive"
                      >
                        {team.name}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              )}

              {/* Toggle Leave */}
              <DropdownMenuItem onClick={handleToggleLeave} disabled={loading}>
                <Palmtree className="mr-2 h-4 w-4" />
                {isOnLeave ? "Mark as Back" : "Mark as On Leave"}
              </DropdownMenuItem>

              {!isSelf && <DropdownMenuSeparator />}

              {/* Deactivate */}
              {!isSelf && (
                <DropdownMenuItem
                  onClick={() => setShowDeactivateDialog(true)}
                  className="text-destructive focus:text-destructive"
                >
                  <UserMinus className="mr-2 h-4 w-4" />
                  Deactivate Person
                </DropdownMenuItem>
              )}
            </>
          )}

          {!isActive && (
            <DropdownMenuItem onClick={handleReactivate} disabled={loading}>
              <UserCheck className="mr-2 h-4 w-4" />
              Reactivate Person
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Deactivate Dialog */}
      <AlertDialog
        open={showDeactivateDialog}
        onOpenChange={setShowDeactivateDialog}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Deactivate Person</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to deactivate <strong>{personName}</strong>?
              They will no longer be able to access the system but can be
              reactivated later.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={loading}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeactivate}
              disabled={loading}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {loading ? "Deactivating..." : "Deactivate"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Remove from Team Dialog */}
      <AlertDialog
        open={!!teamToRemove}
        onOpenChange={() => setTeamToRemove(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove from Team</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to remove <strong>{personName}</strong> from{" "}
              <Badge variant="outline" className="mx-1">
                {teamToRemove?.name}
              </Badge>
              ?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={loading}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleRemoveFromTeam}
              disabled={loading}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {loading ? "Removing..." : "Remove"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
