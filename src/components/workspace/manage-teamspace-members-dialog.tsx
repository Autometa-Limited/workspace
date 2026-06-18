"use client";

import { Users } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { TeamspaceSettingsPanel } from "./teamspace-settings-panel";

// Dialog wrapper around the Notion-style TeamspaceSettingsPanel (General /
// Members / Security), opened from the sidebar teamspace menu. The settings
// page renders the same panel inline.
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
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Users className="h-4 w-4" />
            {teamspaceName}
          </DialogTitle>
        </DialogHeader>
        {open && (
          <TeamspaceSettingsPanel
            teamspaceId={teamspaceId}
            teamspaceName={teamspaceName}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
