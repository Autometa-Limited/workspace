"use client";

import { createContext, useContext, ReactNode } from "react";
import type { CurrentUser } from "@/lib/actions/user";
import type { Organization } from "@/lib/actions/organizations";
import type { Team } from "@/lib/types/teams";
import type {
  WorkspacePage,
  WorkspaceTeamspace,
} from "@/lib/actions/workspace";

interface MobileNavContextType {
  user?: CurrentUser | null;
  organizations?: Organization[];
  currentOrg?: Organization | null;
  orgSlug?: string;
  teams?: Team[];
  workspacePages?: WorkspacePage[];
  teamspaces?: WorkspaceTeamspace[];
  favoritePages?: WorkspacePage[];
  hasWorkspace?: boolean;
}

const MobileNavContext = createContext<MobileNavContextType | null>(null);

export function MobileNavProvider({
  children,
  ...props
}: MobileNavContextType & { children: ReactNode }) {
  return (
    <MobileNavContext.Provider value={props}>
      {children}
    </MobileNavContext.Provider>
  );
}

export function useMobileNav() {
  return useContext(MobileNavContext);
}
