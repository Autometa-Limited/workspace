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

export async function ensureSelfServeWorkspace(): Promise<EnsureSelfServeResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !user.email) {
    return { ok: false };
  }

  const admin = await createAdminClient();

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

  // Derive a friendly display name. Prefer the OAuth-provided full name,
  // then `name`, then the email local-part.
  const metadata = user.user_metadata as Record<string, unknown> | null;
  const metaFullName =
    typeof metadata?.full_name === "string" ? metadata.full_name.trim() : "";
  const metaName =
    typeof metadata?.name === "string" ? metadata.name.trim() : "";
  const emailLocalPart = user.email.split("@")[0] ?? "";
  const displayName =
    metaFullName || metaName || emailLocalPart || "New User";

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
