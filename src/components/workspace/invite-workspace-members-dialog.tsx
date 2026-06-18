"use client";

import { Users } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { WorkspaceMembersPanel } from "./workspace-members-panel";

// Dialog wrapper around the shared WorkspaceMembersPanel — used from the
// sidebar's "Invite members" entry. The settings page renders the same panel
// inline.
interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaceName: string;
  canManage?: boolean;
}

export function InviteWorkspaceMembersDialog({
  open,
  onOpenChange,
  workspaceName,
  canManage = false,
}: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Users className="h-4 w-4" />
            Invite to "{workspaceName}"
          </DialogTitle>
          <DialogDescription>
            Invite people to the whole workspace. They join as members and can
            see all workspace pages (teamspace-restricted areas still apply).
          </DialogDescription>
        </DialogHeader>

        {/* Only mount the panel (and its data load) while the dialog is open. */}
        {open && <WorkspaceMembersPanel canManage={canManage} />}

        <div className="flex justify-end pt-1">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Done
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
