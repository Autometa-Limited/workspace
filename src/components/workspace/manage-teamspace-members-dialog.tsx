"use client";

import { UserPlus } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { TeamspaceMembersPanel } from "./teamspace-members-panel";

// Dialog wrapper around the shared TeamspaceMembersPanel — opened from the
// sidebar teamspace menu. The settings page renders the same panel inline.
interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  teamspaceId: string;
  teamspaceName: string;
}

export function ManageTeamspaceMembersDialog({
  open,
  onOpenChange,
  teamspaceId,
  teamspaceName,
}: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <UserPlus className="h-4 w-4" />
            Members of "{teamspaceName}"
          </DialogTitle>
          <DialogDescription>
            Control who can see this teamspace. Add or remove people below.
          </DialogDescription>
        </DialogHeader>

        {/* Mount the panel (and its data load) only while open. */}
        {open && <TeamspaceMembersPanel teamspaceId={teamspaceId} />}

        <div className="flex justify-end pt-1">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Done
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
