"use client";

import { useState } from "react";
import { Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Sidebar } from "./sidebar";
import type { CurrentUser } from "@/lib/actions/user";
import type { Organization } from "@/lib/actions/organizations";
import type { Team } from "@/lib/types/teams";
import type {
  WorkspacePage,
  WorkspaceTeamspace,
} from "@/lib/actions/workspace";

interface MobileSidebarProps {
  user?: CurrentUser | null;
  organizations?: Organization[];
  currentOrg?: Organization | null;
  orgSlug?: string;
  teams?: Team[];
  workspacePages?: WorkspacePage[];
  teamspaces?: WorkspaceTeamspace[];
  hasWorkspace?: boolean;
}

export function MobileSidebar(props: MobileSidebarProps) {
  const [open, setOpen] = useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="md:hidden shrink-0"
        >
          <Menu className="h-5 w-5" />
          <span className="sr-only">Toggle menu</span>
        </Button>
      </SheetTrigger>
      <SheetContent side="left" className="p-0 w-72">
        <div onClick={() => setOpen(false)}>
          <Sidebar {...props} />
        </div>
      </SheetContent>
    </Sheet>
  );
}

export function MobileSidebarTrigger() {
  return null; // Placeholder - actual trigger is in MobileSidebar
}
