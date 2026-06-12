/**
 * Role-Based Access Control Types
 *
 * Two simple roles:
 * - org_owner: Full organization access
 * - member: Team-scoped access (can manage resources within their teams)
 */

export type UserRole = "org_owner" | "member";

export const ROLE_CONFIG = {
  org_owner: {
    label: "Owner",
    description: "Full organization access",
    color: "bg-purple-500",
    textColor: "text-purple-700",
  },
  member: {
    label: "Member",
    description: "Team contributor",
    color: "bg-blue-500",
    textColor: "text-blue-700",
  },
} as const;

/**
 * Get display label for a role
 */
export function getRoleLabel(role: UserRole): string {
  return ROLE_CONFIG[role]?.label || role;
}

/**
 * Get role badge color class
 */
export function getRoleColor(role: UserRole): string {
  return ROLE_CONFIG[role]?.color || "bg-gray-500";
}
