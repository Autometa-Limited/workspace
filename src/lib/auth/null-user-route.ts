/**
 * Decide where to send a user when `getCurrentUser` returns null.
 *
 * Two cases hide behind the same null:
 *   1. Truly new user — no people row anywhere → /onboarding.
 *   2. Stale cache (people row exists matching by email but the
 *      auth_user_id link is missing) → heal the link and route
 *      through /syncing for explicit "we're reconnecting" UX
 *      feedback instead of a silent URL flicker.
 *
 * Why heal here instead of relying on getCurrentUser's own auto-heal:
 *   - getCurrentUser's findPersonByEmailFallback refuses to heal when
 *     multiple matches exist (multi-org email collisions) — but
 *     /syncing → /select-org needs auth_user_id linked on at least
 *     one row or getOrganizations returns empty and we loop.
 *   - Doing the heal here, post-fallback, means we only run the
 *     extra admin query in the genuine edge case (null user) and
 *     bias toward repairing the user's access instead of leaving
 *     them stranded.
 */

import { createAdminClient, createClient } from "@/lib/supabase/server";

export async function resolveNullUserDestination(): Promise<
  "/onboarding" | "/syncing"
> {
  const supabase = await createClient();
  const {
    data: { user: authUser },
  } = await supabase.auth.getUser();
  if (!authUser?.email) {
    // No session or no email on the session — let /onboarding handle
    // it (its own auth check will route appropriately).
    return "/onboarding";
  }

  const admin = await createAdminClient();
  const { data: matches } = await admin
    .from("people")
    .select("id, auth_user_id")
    .ilike("email", authUser.email)
    .eq("is_active", true);

  if (!matches || matches.length === 0) {
    // No people row by email either — genuinely new user.
    return "/onboarding";
  }

  // Stale-cache case: heal every matching row so subsequent calls to
  // getOrganizations (which keys off auth_user_id) find them. Cheap
  // operation — at most a handful of rows per multi-org user.
  const nowIso = new Date().toISOString();
  for (const m of matches) {
    if (m.auth_user_id !== authUser.id) {
      await admin
        .from("people")
        .update({ auth_user_id: authUser.id, updated_at: nowIso })
        .eq("id", m.id);
    }
  }

  return "/syncing";
}
