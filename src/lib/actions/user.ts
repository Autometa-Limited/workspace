"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSelectedOrgId } from "@/lib/stores/org-store";
import type { UserRole } from "@/lib/types/roles";

export interface CurrentUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  job_title: string | null;
  avatar_url: string | null;
  is_on_leave: boolean;
  org_id: string;
  org_name: string;
  team_ids: string[]; // Teams the user belongs to
}

// Embed the person's team memberships in the SAME row fetch. getCurrentUser runs
// on every request across a cross-region hop (~130ms each), so folding the
// person_teams lookup into the people query saves a whole sequential round-trip
// per request. We pull all membership rows and filter left teams in JS (a person
// has only a handful), preserving the old `.is("left_team_at", null)` behaviour.
const PERSON_SELECT = `
  id,
  name,
  email,
  role,
  job_title,
  avatar_url,
  is_on_leave,
  auth_user_id,
  org_id,
  organizations(name),
  person_teams(team_id, left_team_at)
` as const;

interface PersonRow {
  id: string;
  name: string;
  email: string;
  role: string;
  job_title: string | null;
  avatar_url: string | null;
  is_on_leave: boolean | null;
  auth_user_id: string | null;
  org_id: string;
  organizations: { name: string } | null;
  person_teams: { team_id: string; left_team_at: string | null }[] | null;
}

// Active (not-yet-left) team ids from the embedded person_teams rows.
function activeTeamIds(person: PersonRow): string[] {
  return (person.person_teams ?? [])
    .filter((pt) => pt.left_team_at === null)
    .map((pt) => pt.team_id);
}

/**
 * Auto-heal: when the primary auth_user_id → people lookup misses, try the
 * email path. Mazhar's 2026-05-07 incident showed how a stale or wrongly-
 * stamped `auth_user_id` (sometimes another deactivated user's UUID) leaves
 * an active member stuck on the "Access Not Configured" page even though
 * they're authenticated and have a perfectly valid `people` row. The bug
 * chain went: people row created with the wrong auth_user_id → Mazhar's
 * real auth user created later → never re-linked.
 *
 * If the email matches a single active people row whose auth_user_id is
 * wrong or null, repair it in place and return the row. The repair is
 * deliberately gated on a single match to avoid accidentally re-pointing
 * a row when two people share an email (shouldn't happen, but defensive).
 *
 * Email comparison: Supabase Auth lowercases the email it stores. We
 * lowercase the people-side filter too so case mismatches don't defeat
 * the fallback.
 */
async function findPersonByEmailFallback(
  admin: ReturnType<typeof createAdminClient>,
  authUserId: string,
  authEmail: string | null | undefined,
  filterOrgId?: string,
): Promise<PersonRow | null> {
  if (!authEmail) return null;
  const email = authEmail.toLowerCase();

  let query = admin
    .from("people")
    .select(PERSON_SELECT)
    .ilike("email", email)
    .eq("is_active", true);
  if (filterOrgId) query = query.eq("org_id", filterOrgId);
  const { data: matches } = await query;

  if (!matches || matches.length === 0) return null;
  if (matches.length > 1 && !filterOrgId) {
    // Multiple orgs share this email — pick the first one but DO NOT
    // repair (we'd risk binding the auth user to the wrong org). Caller
    // can still proceed with the row's data.
    const first = matches[0] as unknown as PersonRow;
    return first;
  }

  const person = matches[0] as unknown as PersonRow;

  // Repair the auth_user_id linkage so subsequent calls take the fast
  // path (and so any other code paths that key off auth_user_id —
  // including RLS, MCP, audit log — see a coherent state). Fire-and-
  // forget; if the update errors we still serve the request.
  if (person.auth_user_id !== authUserId) {
    console.warn(
      `[getCurrentUser] auto-heal auth_user_id mismatch on people.id=${person.id} (email=${email}): was ${person.auth_user_id ?? "null"}, repairing to ${authUserId}`,
    );
    await admin
      .from("people")
      .update({ auth_user_id: authUserId, updated_at: new Date().toISOString() })
      .eq("id", person.id);
  }

  return person;
}

function personRowToCurrentUser(
  person: PersonRow,
  teamIds: string[],
): CurrentUser {
  return {
    id: person.id,
    name: person.name,
    email: person.email,
    role: person.role as UserRole,
    job_title: person.job_title,
    avatar_url: person.avatar_url,
    is_on_leave: person.is_on_leave ?? false,
    org_id: person.org_id,
    org_name: person.organizations?.name || "Unknown",
    team_ids: teamIds,
  };
}

// No-login test mode: when there's no Supabase session, fall back to a fixed
// staging person (QA Tester) so the workspace renders without auth. Remove this
// when real login is added.
const TEST_PERSON_ID = "0a60e74f-5663-4203-b182-d5ed510606c0";
async function getTestStagingUser(): Promise<CurrentUser | null> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("people")
    .select(PERSON_SELECT)
    .eq("id", TEST_PERSON_ID)
    .single();
  const person = (data as unknown as PersonRow) ?? null;
  if (!person) return null;
  return personRowToCurrentUser(person, activeTeamIds(person));
}

export async function getCurrentUser(): Promise<CurrentUser | null> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return getTestStagingUser();

  // Use admin client to bypass RLS for lookups
  const admin = createAdminClient();

  // Check if there's a selected org in the cookie
  const selectedOrgId = await getSelectedOrgId();

  let person: PersonRow | null = null;

  if (selectedOrgId) {
    // Try to get person record in the selected org
    const { data } = await admin
      .from("people")
      .select(PERSON_SELECT)
      .eq("auth_user_id", user.id)
      .eq("org_id", selectedOrgId)
      .eq("is_active", true)
      .single();
    person = (data as unknown as PersonRow) ?? null;
  }

  // If no selected org or person not found in that org, get any active person record
  if (!person) {
    const { data } = await admin
      .from("people")
      .select(PERSON_SELECT)
      .eq("auth_user_id", user.id)
      .eq("is_active", true)
      .order("created_at", { ascending: true })
      .limit(1)
      .single();
    person = (data as unknown as PersonRow) ?? null;
  }

  // Auto-heal fallback: auth_user_id lookup missed entirely. Try email
  // and repair the linkage. Mazhar's case lived here.
  if (!person) {
    person = await findPersonByEmailFallback(
      admin,
      user.id,
      user.email,
      selectedOrgId ?? undefined,
    );
  }

  if (!person) {
    // No person record - user needs to be set up by an org owner
    console.log("No person record found for user:", user.id);
    return null;
  }

  // Team memberships came embedded with the person row (one round-trip).
  return personRowToCurrentUser(person, activeTeamIds(person));
}

// Get current user for a specific org (used when accessing a specific org URL)
export async function getCurrentUserForOrg(
  orgId: string,
): Promise<CurrentUser | null> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return getTestStagingUser();

  // Use admin client to bypass RLS for lookups
  const admin = createAdminClient();

  // Get person record specifically for this org
  const { data } = await admin
    .from("people")
    .select(PERSON_SELECT)
    .eq("auth_user_id", user.id)
    .eq("org_id", orgId)
    .eq("is_active", true)
    .single();
  let person: PersonRow | null = (data as unknown as PersonRow) ?? null;

  // Auto-heal: same email-fallback as getCurrentUser, but scoped to the
  // requested org so we never hand back a row from a different org.
  if (!person) {
    person = await findPersonByEmailFallback(admin, user.id, user.email, orgId);
  }

  if (!person) return null;

  // Team memberships came embedded with the person row (one round-trip).
  return personRowToCurrentUser(person, activeTeamIds(person));
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();

  // Clear all org selection cookies so next login starts fresh
  const { clearSelectedOrgId } = await import("@/lib/stores/org-store");
  await clearSelectedOrgId();
}
