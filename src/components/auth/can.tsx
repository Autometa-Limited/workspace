"use client";

import { type ReactNode } from "react";
import { useUser } from "@/contexts/user-context";

interface CanProps {
  children: ReactNode;
  fallback?: ReactNode;
}

/**
 * Only render children if user is org owner
 */
export function CanManageOrg({ children, fallback = null }: CanProps) {
  const { isOrgOwner } = useUser();
  return isOrgOwner ? <>{children}</> : <>{fallback}</>;
}

/**
 * Only render children if user can manage the specified team
 */
export function CanManageTeam({
  teamId,
  children,
  fallback = null
}: CanProps & { teamId: string }) {
  const { canManageTeam } = useUser();
  return canManageTeam(teamId) ? <>{children}</> : <>{fallback}</>;
}

/**
 * Only render children if user is authenticated
 */
export function CanAuth({ children, fallback = null }: CanProps) {
  const { user } = useUser();
  return user ? <>{children}</> : <>{fallback}</>;
}

/**
 * Generic permission check component
 */
export function Can({
  orgOwner,
  teamId,
  children,
  fallback = null,
}: CanProps & {
  orgOwner?: boolean;
  teamId?: string;
}) {
  const { isOrgOwner, canManageTeam } = useUser();

  // If orgOwner required, check that
  if (orgOwner && !isOrgOwner) {
    return <>{fallback}</>;
  }

  // If teamId specified, check team membership (or org owner)
  if (teamId && !canManageTeam(teamId)) {
    return <>{fallback}</>;
  }

  return <>{children}</>;
}
