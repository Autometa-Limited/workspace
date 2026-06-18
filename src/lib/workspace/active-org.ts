import "server-only";

import { getCurrentUser, type CurrentUser } from "@/lib/actions/user";
import {
  getOrganizationBySlug,
  type Organization,
} from "@/lib/actions/organizations";
import { createAdminClient } from "@/lib/supabase/admin";

// Staging fallback — only used when there is genuinely no resolvable user.
// In practice getCurrentUser() returns the fixed QA Tester (whose org_id IS
// this staging org) when there's no session, so the no-login demo flows
// through the signed-in branch below. This slug fallback is the last resort.
const STAGING_ORG_SLUG = "staging";

export interface ResolvedWorkspaceOrg {
  /** The org id every workspace data read must be scoped to. */
  id: string;
  /** The org slug (used for workspacePageHref / orgSlug props). */
  slug: string;
  /** Display name of the org. */
  name: string;
  /** Full org row (settings, logo, etc.) for OrgConfigProvider / sidebar. */
  org: Organization;
  /** The resolved identity, or null if no user could be resolved. */
  user: CurrentUser | null;
}

const ORG_SELECT = "id, name, slug, logo_url, is_active, settings" as const;

/**
 * Resolve the workspace's active org + user from the current session.
 *
 * - Signed in (or no-login QA Tester): getCurrentUser() yields a person whose
 *   org_id we load directly. This scopes the whole workspace to that user's
 *   own org — the core of per-user isolation.
 * - No resolvable user at all (rare): fall back to the staging org with a
 *   null user so the public demo still renders.
 *
 * Returning the user alongside the org lets callers avoid a second
 * getCurrentUser() round-trip.
 */
export async function resolveWorkspaceOrg(): Promise<ResolvedWorkspaceOrg> {
  const user = await getCurrentUser();

  if (user?.org_id) {
    const admin = createAdminClient();

    // Lazy auto-revoke for time-limited workspace members: deactivate anyone in
    // this org whose access_expires_at has passed. Cheap (partial index) and
    // workspace-scoped — keeps the expiry enforcement out of the shared
    // getCurrentUser path. Best-effort; never block the page load.
    try {
      await admin
        .from("people")
        .update({ is_active: false })
        .eq("org_id", user.org_id)
        .eq("is_active", true)
        .not("access_expires_at", "is", null)
        .lt("access_expires_at", new Date().toISOString());
    } catch {
      // ignore — sweep is best-effort
    }

    const { data } = await admin
      .from("organizations")
      .select(ORG_SELECT)
      .eq("id", user.org_id)
      .single();
    const org = (data as Organization | null) ?? null;
    if (org) {
      return { id: org.id, slug: org.slug, name: org.name, org, user };
    }
  }

  // Last-resort fallback: no resolvable user/org. Serve the public staging demo.
  const staging = await getOrganizationBySlug(STAGING_ORG_SLUG);
  if (!staging) {
    throw new Error(
      `resolveWorkspaceOrg: no user org and staging org ("${STAGING_ORG_SLUG}") not found`,
    );
  }
  return {
    id: staging.id,
    slug: staging.slug,
    name: staging.name,
    org: staging,
    user: user ?? null,
  };
}
