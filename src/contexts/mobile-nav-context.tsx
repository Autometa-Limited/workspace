"use client";

import { createContext, useContext, useMemo, ReactNode } from "react";
import type { CurrentUser } from "@/lib/actions/user";
import type { Organization } from "@/lib/actions/organizations";
import type { Team } from "@/lib/types/teams";
import type {
  WorkspacePage,
  WorkspaceTeamspace,
} from "@/lib/actions/workspace";

export interface MobileNavContextType {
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
  user,
  organizations,
  currentOrg,
  orgSlug,
  teams,
  workspacePages,
  teamspaces,
  favoritePages,
  hasWorkspace,
}: MobileNavContextType & { children: ReactNode }) {
  // Memoise the context value so the provider doesn't hand every consumer a
  // brand-new object on each render (a rest-spread `value={props}` did exactly
  // that, re-rendering all consumers even when nothing changed).
  const value = useMemo<MobileNavContextType>(
    () => ({
      user,
      organizations,
      currentOrg,
      orgSlug,
      teams,
      workspacePages,
      teamspaces,
      favoritePages,
      hasWorkspace,
    }),
    [
      user,
      organizations,
      currentOrg,
      orgSlug,
      teams,
      workspacePages,
      teamspaces,
      favoritePages,
      hasWorkspace,
    ],
  );
  return (
    <MobileNavContext.Provider value={value}>
      {children}
    </MobileNavContext.Provider>
  );
}

export function useMobileNav() {
  return useContext(MobileNavContext);
}
