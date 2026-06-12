"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { CurrentUser } from "@/lib/actions/user";
import type { UserRole } from "@/lib/types/roles";

interface UserContextValue {
  user: CurrentUser | null;
  isOrgOwner: boolean;
  canManageTeam: (teamId: string) => boolean;
  canManageOrgResources: boolean;
}

const UserContext = createContext<UserContextValue | null>(null);

interface UserProviderProps {
  user: CurrentUser | null;
  children: ReactNode;
}

export function UserProvider({ user, children }: UserProviderProps) {
  const isOrgOwner = user?.role === "org_owner";

  const canManageTeam = (teamId: string): boolean => {
    if (!user) return false;
    return isOrgOwner || user.team_ids.includes(teamId);
  };

  const value: UserContextValue = {
    user,
    isOrgOwner,
    canManageTeam,
    canManageOrgResources: isOrgOwner,
  };

  return (
    <UserContext.Provider value={value}>
      {children}
    </UserContext.Provider>
  );
}

export function useUser() {
  const context = useContext(UserContext);
  if (!context) {
    throw new Error("useUser must be used within a UserProvider");
  }
  return context;
}

/**
 * Safe version that returns null if outside provider
 */
export function useUserSafe() {
  return useContext(UserContext);
}
