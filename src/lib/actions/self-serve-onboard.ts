"use server";

import { createClient, createAdminClient } from "@/lib/supabase/server";
import { setSelectedOrgId, setSelectedOrgSlug } from "@/lib/stores/org-store";

/**
 * Self-serve workspace provisioning.
 *
 * Distinct from `selfOnboard` in `onboarding.ts` (which joins an EXISTING
 * org as role=member). This path runs on first Google sign-in and gives the
 * user a brand-new organization + a person row (role=org_owner) in the
 * SHARED OKR schema, so the workspace becomes usable immediately and links
 * cleanly to OKR later.
 *
 * Idempotent: if a people row already exists for the auth user we just point
 * the active-org cookie at it and return created:false — we never
 * double-provision.
 *
 * This is purely additive. It does NOT touch the no-login staging fallback
 * in getCurrentUser, nor STAGING_ORG_ID. Those are de-hardcoded in a later
 * phase.
 */

export interface EnsureSelfServeResult {
  ok: boolean;
  orgId?: string;
  slug?: string;
  created?: boolean;
}

/**
 * Turn an arbitrary string into a slug-safe base: lowercase, kebab-case,
 * strip anything that isn't [a-z0-9-], collapse repeats, trim dashes.
 * Falls back to "workspace" if nothing usable remains.
 */
function slugifyBase(input: string): string {
  const slug = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "workspace";
}

/**
 * Find a slug not already present in `organizations`. Tries the base first,
 * then `-2`, `-3`, … until a free one is found. Bounded so a pathological
 * collision storm can't loop forever; falls back to a random suffix.
 */
async function findAvailableSlug(
  admin: Awaited<ReturnType<typeof createAdminClient>>,
  base: string,
): Promise<string> {
  for (let attempt = 0; attempt < 50; attempt++) {
    const candidate = attempt === 0 ? base : `${base}-${attempt + 1}`;
    const { data } = await admin
      .from("organizations")
      .select("id")
      .eq("slug", candidate)
      .maybeSingle();
    if (!data) return candidate;
  }
  // Highly unlikely fallback — keep it unique with a short random suffix.
  return `${base}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Consume any pending teamspace invites for the currently authenticated user.
 *
 * An invited user should join the inviter's org + teamspace rather than get a
 * fresh personal org. This runs in TWO places:
 *   1. ensureSelfServeWorkspace (first OAuth sign-in, before personal-org
 *      provisioning) — handles brand-new users.
 *   2. The /invite route — handles users who ALREADY have a session (and so
 *      never re-trigger the OAuth callback when they click "Sign in to join").
 *
 * Fully defensive: any error (most importantly 42P01 = table not created yet)
 * skips consumption and returns { consumed: false } so sign-in never breaks.
 * Idempotent: once an invite is marked accepted the pending query returns
 * nothing, so re-running is a cheap no-op.
 */
export async function consumePendingTeamspaceInvites(): Promise<{
  consumed: boolean;
  orgId?: string;
  slug?: string;
}> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !user.email) return { consumed: false };

  const admin = await createAdminClient();

  const metadata = user.user_metadata as Record<string, unknown> | null;
  const metaFullName =
    typeof metadata?.full_name === "string" ? metadata.full_name.trim() : "";
  const metaName =
    typeof metadata?.name === "string" ? metadata.name.trim() : "";
  const emailLocalPart = user.email.split("@")[0] ?? "";
  const displayName = metaFullName || metaName || emailLocalPart || "New User";

  try {
    const { data: invites, error: invErr } = await admin
      .from("workspace_teamspace_invites")
      .select("id, org_id, teamspace_id, invited_by")
      .ilike("email", user.email)
      .eq("status", "pending");

    if (invErr || !invites || invites.length === 0) {
      return { consumed: false };
    }

    let firstOrgId: string | null = null;
    let firstPersonId: string | null = null;
    let firstInvitedBy: string | null = null;

    for (const invite of invites) {
      const inviteOrgId = invite.org_id as string;
      // teamspace_id is NULL for workspace (org-level) invites — those join the
      // org as a member only, with no teamspace-member row (migration 00004).
      const teamspaceId = (invite.teamspace_id as string | null) ?? null;
      const invitedBy = (invite.invited_by as string | null) ?? null;

      // (a) Ensure a people row for this user in invite.org_id.
      let personId: string | null = null;

      // Look up by (org_id, auth_user_id) first.
      const { data: byAuth } = await admin
        .from("people")
        .select("id")
        .eq("org_id", inviteOrgId)
        .eq("auth_user_id", user.id)
        .maybeSingle();
      if (byAuth) {
        personId = byAuth.id as string;
      } else {
        // Then by (org_id, email) — heal auth_user_id if the row exists
        // but was created without it.
        const { data: byEmail } = await admin
          .from("people")
          .select("id, auth_user_id")
          .eq("org_id", inviteOrgId)
          .ilike("email", user.email)
          .maybeSingle();
        if (byEmail) {
          personId = byEmail.id as string;
          if ((byEmail.auth_user_id as string | null) !== user.id) {
            await admin
              .from("people")
              .update({ auth_user_id: user.id, is_active: true })
              .eq("id", personId);
          }
        }
      }

      // Create the people row if still not found.
      if (!personId) {
        const { data: createdPerson, error: personErr } = await admin
          .from("people")
          .insert({
            org_id: inviteOrgId,
            auth_user_id: user.id,
            email: user.email,
            name: displayName,
            role: "member",
            is_on_leave: false,
            include_in_standup: false,
            is_active: true,
          })
          .select("id")
          .single();
        if (personErr || !createdPerson) {
          console.error(
            "consumePendingTeamspaceInvites people insert failed:",
            personErr,
          );
          continue; // skip this invite; don't break sign-in
        }
        personId = createdPerson.id as string;
      }

      // (b) Add to the teamspace (idempotent) — only for teamspace invites.
      // Workspace (org-level) invites have a NULL teamspace_id: the person is
      // now an org member (step a) and that is the whole grant, so skip this.
      if (teamspaceId) {
        const { error: memberErr } = await admin
          .from("workspace_teamspace_members")
          .upsert(
            {
              teamspace_id: teamspaceId,
              person_id: personId,
              added_by: invitedBy,
            },
            { onConflict: "teamspace_id,person_id" },
          );
        if (memberErr) {
          console.error(
            "consumePendingTeamspaceInvites member upsert failed:",
            memberErr,
          );
        }
      }

      // (c) Mark the invite accepted.
      await admin
        .from("workspace_teamspace_invites")
        .update({ status: "accepted", accepted_at: new Date().toISOString() })
        .eq("id", invite.id as string);

      if (!firstOrgId) {
        firstOrgId = inviteOrgId;
        firstPersonId = personId;
        firstInvitedBy = invitedBy;
      }
    }

    if (firstOrgId) {
      const { data: firstOrg } = await admin
        .from("organizations")
        .select("slug, name")
        .eq("id", firstOrgId)
        .maybeSingle();
      const firstSlug = (firstOrg?.slug as string | undefined) ?? undefined;
      // Welcome notification so the joined workspace shows an inbox entry.
      // Best-effort — never block invite consumption on a notify failure.
      if (firstPersonId) {
        try {
          const orgName =
            (firstOrg?.name as string | undefined) ?? "the workspace";
          // Resolve the inviter's display name so the notification reads
          // "<Inviter> invited you to <workspace>" instead of a generic
          // welcome — answers "who added me here?".
          let inviterName: string | null = null;
          if (firstInvitedBy) {
            const { data: inviter } = await admin
              .from("people")
              .select("name")
              .eq("id", firstInvitedBy)
              .maybeSingle();
            inviterName = (inviter?.name as string | null) ?? null;
          }
          const { createNotification } = await import("@/lib/workspace/notify");
          await createNotification(
            firstPersonId,
            firstOrgId,
            "workspace_invite",
            inviterName
              ? `${inviterName} invited you to ${orgName}`
              : `You've been invited to ${orgName}`,
            inviterName
              ? `${inviterName} added you to the ${orgName} workspace.`
              : `You've joined the ${orgName} workspace.`,
            "/workspace",
          );
        } catch (err) {
          console.warn("consume welcome-notify failed:", err);
        }
      }
      await setSelectedOrgId(firstOrgId);
      if (firstSlug) await setSelectedOrgSlug(firstSlug);
      return { consumed: true, orgId: firstOrgId, slug: firstSlug };
    }
    return { consumed: false };
  } catch (err) {
    // Missing table or any unexpected failure → skip invite consumption.
    console.warn("consumePendingTeamspaceInvites skipped:", err);
    return { consumed: false };
  }
}

export async function ensureSelfServeWorkspace(): Promise<EnsureSelfServeResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !user.email) {
    return { ok: false };
  }

  const admin = await createAdminClient();

  // Derive a friendly display name. Prefer the OAuth-provided full name,
  // then `name`, then the email local-part.
  const metadata = user.user_metadata as Record<string, unknown> | null;
  const metaFullName =
    typeof metadata?.full_name === "string" ? metadata.full_name.trim() : "";
  const metaName =
    typeof metadata?.name === "string" ? metadata.name.trim() : "";
  const emailLocalPart = user.email.split("@")[0] ?? "";
  const displayName = metaFullName || metaName || emailLocalPart || "New User";

  // Consume any pending teamspace invites BEFORE provisioning a personal org.
  // If at least one is consumed, the invited org is active — do NOT create a
  // personal org.
  const consumed = await consumePendingTeamspaceInvites();
  if (consumed.consumed) {
    return {
      ok: true,
      orgId: consumed.orgId,
      slug: consumed.slug,
      created: false,
    };
  }

  // Idempotency: if this auth user already has a person row, just activate
  // that org and return without provisioning anything new.
  const { data: existing } = await admin
    .from("people")
    .select("id, org_id, organizations(slug)")
    .eq("auth_user_id", user.id)
    .eq("is_active", true)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (existing) {
    const existingOrg = existing.organizations as unknown as
      | { slug: string }
      | null;
    await setSelectedOrgId(existing.org_id);
    if (existingOrg?.slug) {
      await setSelectedOrgSlug(existingOrg.slug);
    }
    return { ok: true, orgId: existing.org_id, created: false };
  }

  const orgName = `${displayName}'s Workspace`;
  const slugBase = slugifyBase(emailLocalPart || displayName);

  // Provision the org. Retry once on a slug-unique race: another concurrent
  // first sign-in (or a parallel callback) could grab the slug between our
  // availability check and the insert.
  let orgId: string | null = null;
  let orgSlug: string | null = null;

  for (let attempt = 0; attempt < 2 && !orgId; attempt++) {
    const candidateSlug = await findAvailableSlug(admin, slugBase);
    const { data: org, error: orgErr } = await admin
      .from("organizations")
      .insert({
        name: orgName,
        slug: candidateSlug,
        is_active: true,
        plan: "free",
      })
      .select("id, slug")
      .single();

    if (org) {
      orgId = org.id;
      orgSlug = org.slug;
      break;
    }

    // 23505 = unique_violation. Loop and pick a fresh slug. Any other error
    // is fatal.
    if (orgErr?.code !== "23505") {
      console.error("ensureSelfServeWorkspace org insert failed:", orgErr);
      return { ok: false };
    }
  }

  if (!orgId || !orgSlug) {
    console.error("ensureSelfServeWorkspace could not allocate a unique slug");
    return { ok: false };
  }

  // Provision the owner person row in the new org.
  const { data: person, error: personErr } = await admin
    .from("people")
    .insert({
      org_id: orgId,
      auth_user_id: user.id,
      email: user.email,
      name: displayName,
      role: "org_owner",
      is_on_leave: false,
      include_in_standup: false,
      is_active: true,
    })
    .select("id")
    .single();

  if (personErr || !person) {
    console.error("ensureSelfServeWorkspace person insert failed:", personErr);
    // Roll back the org we just created so a retry can start clean.
    await admin.from("organizations").delete().eq("id", orgId);
    return { ok: false };
  }

  await setSelectedOrgId(orgId);
  await setSelectedOrgSlug(orgSlug);

  return { ok: true, orgId, slug: orgSlug, created: true };
}
