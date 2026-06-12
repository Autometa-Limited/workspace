/**
 * Request-scoped memoized data accessors.
 *
 * Call these from server components, layouts, and server actions that read
 * user/org/team metadata. Within a single render pass, repeat calls hit the
 * in-memory cache instead of Supabase. Cache is discarded after the request.
 */

import { cache } from "react";
import {
  getCurrentUser as _getCurrentUser,
  getCurrentUserForOrg as _getCurrentUserForOrg,
} from "@/lib/actions/user";
import {
  getOrgIdBySlug as _getOrgIdBySlug,
  getOrganizationBySlug as _getOrganizationBySlug,
  getEffectiveOrgId as _getEffectiveOrgId,
  getOrganizations as _getOrganizations,
} from "@/lib/actions/organizations";
import { getUserVisibleTeams as _getUserVisibleTeams } from "@/lib/actions/teams";

export const getCurrentUser = cache(_getCurrentUser);
export const getCurrentUserForOrg = cache(_getCurrentUserForOrg);
export const getOrgIdBySlug = cache(_getOrgIdBySlug);
export const getOrganizationBySlug = cache(_getOrganizationBySlug);
export const getEffectiveOrgId = cache(_getEffectiveOrgId);
export const getUserVisibleTeams = cache(_getUserVisibleTeams);
export const getOrganizations = cache(_getOrganizations);
