"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { cookies } from "next/headers";
import {
  createClient,
  createAdminClient,
} from "@/lib/supabase/server";
import { setSelectedOrgId, setSelectedOrgSlug } from "@/lib/stores/org-store";
import {
  parseAllowedDomains,
  isAllowedEmail,
} from "@/lib/auth/email-domain";

/**
 * Self-onboarding flow.
 *
 * Lives outside the existing org-scoped CRUD because the user
 * onboarding themselves has no org context yet. They authenticate
 * with Google (or password), land on /onboarding, pick the org +
 * team they belong to, and we create the people + person_teams rows
 * on their behalf with role=member.
 *
 * Guardrails (same spirit as the OAuth callback):
 *   - session must be authenticated
 *   - email domain must still be in AUTH_ALLOWED_EMAIL_DOMAINS
 *   - target org + team must exist and belong together
 *   - no duplicate people row in the target org for the same auth user
 *
 * Org owners of the target org receive an in-app notification on
 * success so a human stays in the loop even though no manual invite
 * happened.
 */

export interface OnboardingOrgOption {
  id: string;
  name: string;
  slug: string;
}

export interface OnboardingTeamOption {
  id: string;
  name: string;
}

const COOKIE_SELF_ONBOARD_LOCK = "self_onboard_lock";
const SELF_ONBOARD_LOCK_TTL_SECONDS = 60 * 60 * 24; // 24h

/**
 * Active orgs the new user can pick from. We deliberately return all
 * active orgs, not just those the user already belongs to (the whole
 * point of onboarding is to join an org for the first time).
 */
export async function getAvailableOrgsForOnboarding(): Promise<
  OnboardingOrgOption[]
> {
  // Require an authenticated session to even see the list — keeps
  // this endpoint from being a public org enumeration.
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const admin = await createAdminClient();
  const { data, error } = await admin
    .from("organizations")
    .select("id, name, slug")
    .eq("is_active", true)
    .order("name");

  if (error) {
    console.error("Error fetching available orgs:", error);
    return [];
  }

  return (data || []).map((o) => ({
    id: o.id,
    name: o.name,
    slug: o.slug,
  }));
}

/**
 * Teams in the selected org. Returned to the client when the user
 * changes the org dropdown so the team dropdown can populate.
 */
export async function getTeamsForOnboarding(
  orgId: string,
): Promise<OnboardingTeamOption[]> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const admin = await createAdminClient();
  const { data, error } = await admin
    .from("teams")
    .select("id, name")
    .eq("org_id", orgId)
    .eq("is_active", true)
    .order("name");

  if (error) {
    console.error("Error fetching teams for onboarding:", error);
    return [];
  }

  return data || [];
}

const SelfOnboardSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  orgId: z.string().uuid("Invalid organisation"),
  teamId: z.string().uuid("Invalid team"),
  jobTitle: z.string().trim().max(100).optional().nullable(),
});

export type SelfOnboardInput = z.infer<typeof SelfOnboardSchema>;

export interface SelfOnboardResult {
  ok: boolean;
  error?: string;
  redirectTo?: string;
}

export async function selfOnboard(
  input: SelfOnboardInput,
): Promise<SelfOnboardResult> {
  const parsed = SelfOnboardSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid input",
    };
  }
  const { name, orgId, teamId, jobTitle } = parsed.data;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !user.email) {
    return { ok: false, error: "Not signed in" };
  }

  // Re-check the domain allowlist server-side — the OAuth callback
  // already enforced it, but a stale session shouldn't be enough to
  // bypass it if the env var changed mid-session.
  const allowedDomains = parseAllowedDomains(
    process.env.AUTH_ALLOWED_EMAIL_DOMAINS,
  );
  if (!isAllowedEmail(user.email, allowedDomains)) {
    return { ok: false, error: "Your email domain is not authorized" };
  }

  // Lightweight rate limit: one onboarding attempt per browser per
  // 24h. The lock is a signed Supabase auth cookie isn't appropriate
  // here because we want to debounce form submissions, not session
  // requests. A separate short-TTL cookie is enough — anyone trying
  // to bypass it can just clear it, but they'd still hit the
  // duplicate-person check below.
  const jar = await cookies();
  if (jar.get(COOKIE_SELF_ONBOARD_LOCK)?.value) {
    return {
      ok: false,
      error: "Please wait before trying again",
    };
  }

  const admin = await createAdminClient();

  // Validate target org exists and is active.
  const { data: org } = await admin
    .from("organizations")
    .select("id, slug, name")
    .eq("id", orgId)
    .eq("is_active", true)
    .single();
  if (!org) {
    return { ok: false, error: "Organisation not found" };
  }

  // Validate team belongs to that org and is active.
  const { data: team } = await admin
    .from("teams")
    .select("id, name, org_id")
    .eq("id", teamId)
    .eq("org_id", orgId)
    .eq("is_active", true)
    .single();
  if (!team) {
    return { ok: false, error: "Team not found in this organisation" };
  }

  // Defense in depth — block self-rejoin if any deactivated row exists
  // for this email. The /onboarding page guards this too, but a stale
  // client cache or a direct POST shouldn't be enough to bypass an
  // admin's explicit deactivation decision.
  const { data: deactivatedRow } = await admin
    .from("people")
    .select("id")
    .ilike("email", user.email)
    .eq("is_active", false)
    .limit(1)
    .maybeSingle();
  if (deactivatedRow) {
    return {
      ok: false,
      error:
        "Your account was previously deactivated. Please contact an organisation owner to be reactivated.",
    };
  }

  // Prevent duplicate people row in the same org for this auth user.
  // (Joining additional orgs is allowed — the check is per-org.)
  const { data: existingByAuth } = await admin
    .from("people")
    .select("id")
    .eq("org_id", orgId)
    .eq("auth_user_id", user.id)
    .maybeSingle();
  if (existingByAuth) {
    return {
      ok: false,
      error: "You are already a member of this organisation",
    };
  }

  // Same check by email — covers the case where an org owner added
  // them by email but the auth link hasn't been healed yet.
  const { data: existingByEmail } = await admin
    .from("people")
    .select("id, auth_user_id")
    .eq("org_id", orgId)
    .ilike("email", user.email)
    .maybeSingle();
  if (existingByEmail) {
    // Heal the auth link instead of creating a duplicate row.
    if (existingByEmail.auth_user_id !== user.id) {
      await admin
        .from("people")
        .update({
          auth_user_id: user.id,
          updated_at: new Date().toISOString(),
        })
        .eq("id", existingByEmail.id);
    }
    await setSelectedOrgId(org.id);
    await setSelectedOrgSlug(org.slug);
    return { ok: true, redirectTo: `/org/${org.slug}` };
  }

  // Create the people row + team membership in one logical step. We
  // don't have a stored proc for this, so do them sequentially and
  // roll back people-row creation if person_teams fails.
  const { data: person, error: personErr } = await admin
    .from("people")
    .insert({
      org_id: orgId,
      name,
      email: user.email,
      role: "member",
      job_title: jobTitle?.trim() || null,
      is_active: true,
      auth_user_id: user.id,
    })
    .select("id")
    .single();

  if (personErr || !person) {
    console.error("selfOnboard people insert failed:", personErr);
    return {
      ok: false,
      error: "Failed to create your profile — please try again",
    };
  }

  const { error: teamErr } = await admin.from("person_teams").insert({
    person_id: person.id,
    team_id: teamId,
    allocation_percent: 100,
    is_primary: true,
    joined_team_at: new Date().toISOString().slice(0, 10),
  });

  if (teamErr) {
    console.error("selfOnboard person_teams insert failed:", teamErr);
    // Rollback the people row so the user can retry cleanly.
    await admin.from("people").delete().eq("id", person.id);
    return {
      ok: false,
      error: "Failed to join the team — please try again",
    };
  }

  // Notify the org owners of the new self-signup. Fire-and-forget;
  // a notification failure shouldn't block the user.
  try {
    await notifyOrgOwnersOfSelfSignup(admin, {
      orgId,
      orgSlug: org.slug,
      newPersonId: person.id,
      newPersonName: name,
      teamName: team.name,
    });
  } catch (notifyErr) {
    console.error("Failed to notify org owners of self-signup:", notifyErr);
  }

  // Set the rate-limit cookie so a buggy client can't loop.
  jar.set(COOKIE_SELF_ONBOARD_LOCK, "1", {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    maxAge: SELF_ONBOARD_LOCK_TTL_SECONDS,
  });

  await setSelectedOrgId(org.id);
  await setSelectedOrgSlug(org.slug);
  revalidatePath("/", "layout");

  return { ok: true, redirectTo: `/org/${org.slug}` };
}

/**
 * Drop one in-app notification row per active org_owner of the
 * target org so they see "New member joined" in the bell menu.
 */
async function notifyOrgOwnersOfSelfSignup(
  admin: Awaited<ReturnType<typeof createAdminClient>>,
  args: {
    orgId: string;
    orgSlug: string;
    newPersonId: string;
    newPersonName: string;
    teamName: string;
  },
): Promise<void> {
  const { data: owners } = await admin
    .from("people")
    .select("id")
    .eq("org_id", args.orgId)
    .eq("role", "org_owner")
    .eq("is_active", true);

  if (!owners || owners.length === 0) return;

  const rows = owners
    .filter((o) => o.id !== args.newPersonId)
    .map((o) => ({
      org_id: args.orgId,
      person_id: o.id,
      type: "self_signup",
      title: "New member joined",
      body: `${args.newPersonName} joined ${args.teamName} via self-signup`,
      link: `/org/${args.orgSlug}/settings/people/${args.newPersonId}`,
      is_read: false,
    }));

  if (rows.length === 0) return;

  const { error: notifyErr } = await admin.from("notifications").insert(rows);
  if (notifyErr) {
    console.error("self-signup notification insert failed:", notifyErr);
  }
}
