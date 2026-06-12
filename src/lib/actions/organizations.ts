"use server";

import { revalidatePath } from "next/cache";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import {
  getSelectedOrgId,
  setSelectedOrgId,
  setSelectedOrgSlug,
} from "@/lib/stores/org-store";
import { getCurrentUser } from "@/lib/data/common";
import { getCurrentUserForOrg } from "@/lib/actions/user";

export type OrgFeature = "okr" | "workspace";

export interface Organization {
  id: string;
  name: string;
  slug: string;
  logo_url: string | null;
  is_active: boolean;
  settings?: {
    features?: OrgFeature[];
    // Per-org display overrides for module labels. Key = canonical label
    // (see CONFIGURABLE_MODULES), value = the org's chosen name. Presentation
    // only — DB tables / routes / queries keep the canonical names.
    aliases?: Record<string, string>;
    // Canonical labels of modules this org has turned OFF. Absent from the
    // list = enabled (default-on). Hidden from the sidebar when disabled.
    disabledModules?: string[];
    // Per-team field-label overrides: teamId -> { "Module.Field": "alias" }.
    // Resolution at runtime: team override -> Default (aliases["Module.Field"])
    // -> canonical field name.
    teamFieldAliases?: Record<string, Record<string, string>>;
    // Org-added custom fields per module (canonical names), on top of the
    // built-in MODULE_FIELDS. They're renamable per team like built-in ones.
    customFields?: Record<string, string[]>;
    // Per-team opt-in for delivery-system modules (Hats, Delivery context).
    // teamId -> list of TEAM_OPT_IN_MODULES keys turned ON for that team.
    // Default-OFF: a module shows only when its team explicitly enables it.
    teamModules?: Record<string, string[]>;
    // Org-level custom "hats" (feature role types). Absent/empty => the
    // built-in DEFAULT_HATS. { key (stable), label (display) }.
    hats?: { key: string; label: string }[];
    // Per-team hat overrides: teamId -> hat list. A team present here uses its
    // own list instead of the org list; absent => inherits the org list.
    teamHats?: Record<string, { key: string; label: string }[]>;
  } & Record<string, unknown>;
}

// Get organizations the user belongs to (all orgs, not just current)
export async function getOrganizations(): Promise<Organization[]> {
  const supabase = await createAdminClient();
  const authClient = await createClient();

  const {
    data: { user },
  } = await authClient.auth.getUser();
  if (!user) return [];

  // Find all orgs where this auth user has an active person record
  const { data: personRecords, error: prError } = await supabase
    .from("people")
    .select("org_id")
    .eq("auth_user_id", user.id)
    .eq("is_active", true);

  if (prError || !personRecords?.length) {
    return [];
  }

  const orgIds = personRecords.map((p) => p.org_id);

  const { data, error } = await supabase
    .from("organizations")
    .select("id, name, slug, logo_url, is_active, settings")
    .in("id", orgIds)
    .eq("is_active", true)
    .order("name");

  if (error) {
    console.error("Error fetching organizations:", error);
    return [];
  }

  return data || [];
}

// Get the currently selected org (from cookie or user's default)
export async function getSelectedOrganization(): Promise<Organization | null> {
  const supabase = await createAdminClient();

  // First try to get from cookie
  let orgId = await getSelectedOrgId();

  // If no cookie, get user's default org
  if (!orgId) {
    const user = await getCurrentUser();
    orgId = user?.org_id || null;

    // Set the cookie for next time
    if (orgId) {
      await setSelectedOrgId(orgId);
    }
  }

  if (!orgId) {
    return null;
  }

  const { data, error } = await supabase
    .from("organizations")
    .select("id, name, slug, logo_url, is_active")
    .eq("id", orgId)
    .single();

  if (error) {
    console.error("Error fetching selected organization:", error);
    return null;
  }

  return data;
}

// Get the selected org ID (with fallback to user's org)
export async function getEffectiveOrgId(): Promise<string | null> {
  let orgId = await getSelectedOrgId();
  if (!orgId) {
    const user = await getCurrentUser();
    orgId = user?.org_id || null;
  }
  return orgId;
}

/**
 * Save an org's module config: which modules are disabled + their rename
 * aliases. Org-owner-only, scoped to the passed orgId (multi-org safe — via
 * getCurrentUserForOrg, not the caller's default org). Merges into existing
 * `settings` so features/etc. are kept. Empty aliases are dropped so the
 * canonical label falls through; disabled is stored as a deduped list.
 */
export async function saveOrgModuleConfig(
  orgId: string,
  config: {
    aliases: Record<string, string>;
    disabled: string[];
    teamFieldAliases?: Record<string, Record<string, string>>;
    customFields?: Record<string, string[]>;
  },
): Promise<{ ok: boolean; error?: string }> {
  const u = await getCurrentUserForOrg(orgId);
  if (!u) return { ok: false, error: "Not signed in" };
  if (u.role !== "org_owner") {
    return { ok: false, error: "Only org owners can change modules" };
  }

  const supabase = await createAdminClient();
  const { data: org } = await supabase
    .from("organizations")
    .select("settings")
    .eq("id", orgId)
    .single();

  const settings = (org?.settings as Record<string, unknown>) ?? {};

  const cleanAliases: Record<string, string> = {};
  for (const [k, v] of Object.entries(config.aliases)) {
    if (typeof v === "string" && v.trim()) cleanAliases[k] = v.trim();
  }
  const disabled = Array.from(
    new Set(config.disabled.filter((m) => typeof m === "string" && m)),
  );

  // Per-team field aliases: drop blank values and any team that ends up empty.
  const cleanTeamFields: Record<string, Record<string, string>> = {};
  for (const [teamId, fields] of Object.entries(
    config.teamFieldAliases ?? {},
  )) {
    const inner: Record<string, string> = {};
    for (const [k, v] of Object.entries(fields)) {
      if (typeof v === "string" && v.trim()) inner[k] = v.trim();
    }
    if (Object.keys(inner).length > 0) cleanTeamFields[teamId] = inner;
  }

  // Custom fields: trim, drop blanks/dupes, drop empty modules.
  const cleanCustomFields: Record<string, string[]> = {};
  for (const [m, fields] of Object.entries(config.customFields ?? {})) {
    const list = Array.from(
      new Set(
        (fields ?? [])
          .map((f) => (typeof f === "string" ? f.trim() : ""))
          .filter(Boolean),
      ),
    );
    if (list.length > 0) cleanCustomFields[m] = list;
  }

  const { error } = await supabase
    .from("organizations")
    .update({
      settings: {
        ...settings,
        aliases: cleanAliases,
        disabledModules: disabled,
        teamFieldAliases: cleanTeamFields,
        customFields: cleanCustomFields,
      },
    })
    .eq("id", orgId);
  if (error) return { ok: false, error: error.message };

  revalidatePath("/org/[orgSlug]", "layout");
  return { ok: true };
}

/**
 * Persist per-team opt-in for delivery modules (Hats, Delivery context).
 * `teamModules` is a whitelist: teamId -> enabled module keys. Empty lists and
 * empty teams are dropped so absence cleanly means "off". Owner-only; merges
 * into settings without touching aliases / disabled / fields.
 */
export async function saveOrgTeamModules(
  orgId: string,
  teamModules: Record<string, string[]>,
): Promise<{ ok: boolean; error?: string }> {
  const u = await getCurrentUserForOrg(orgId);
  if (!u) return { ok: false, error: "Not signed in" };
  if (u.role !== "org_owner") {
    return { ok: false, error: "Only org owners can change modules" };
  }

  const supabase = await createAdminClient();
  const { data: org } = await supabase
    .from("organizations")
    .select("settings")
    .eq("id", orgId)
    .single();

  const settings = (org?.settings as Record<string, unknown>) ?? {};

  const clean: Record<string, string[]> = {};
  for (const [teamId, keys] of Object.entries(teamModules)) {
    const list = Array.from(
      new Set((keys ?? []).filter((k) => typeof k === "string" && k)),
    );
    if (teamId && list.length > 0) clean[teamId] = list;
  }

  const { error } = await supabase
    .from("organizations")
    .update({ settings: { ...settings, teamModules: clean } })
    .eq("id", orgId);
  if (error) return { ok: false, error: error.message };

  revalidatePath("/org/[orgSlug]", "layout");
  return { ok: true };
}

/**
 * Persist custom hats: an org-level list plus per-team overrides. Each hat is
 * { key, label }; blank labels and keyless/dupe entries are dropped, empty
 * lists removed. An empty org list means "use the built-in DEFAULT_HATS".
 * Owner-only; merges into settings without touching other config.
 */
export async function saveOrgHats(
  orgId: string,
  hats: { key: string; label: string }[],
  teamHats: Record<string, { key: string; label: string }[]>,
): Promise<{ ok: boolean; error?: string }> {
  const u = await getCurrentUserForOrg(orgId);
  if (!u) return { ok: false, error: "Not signed in" };
  if (u.role !== "org_owner") {
    return { ok: false, error: "Only org owners can change hats" };
  }

  const cleanList = (list: { key: string; label: string }[]) => {
    const out: { key: string; label: string }[] = [];
    const seen = new Set<string>();
    for (const h of list ?? []) {
      const key = typeof h?.key === "string" ? h.key.trim() : "";
      const label = typeof h?.label === "string" ? h.label.trim() : "";
      if (!key || !label || seen.has(key)) continue;
      seen.add(key);
      out.push({ key, label });
    }
    return out;
  };

  const supabase = await createAdminClient();
  const { data: org } = await supabase
    .from("organizations")
    .select("settings")
    .eq("id", orgId)
    .single();
  const settings = (org?.settings as Record<string, unknown>) ?? {};

  const cleanHats = cleanList(hats);
  const cleanTeamHats: Record<string, { key: string; label: string }[]> = {};
  for (const [teamId, list] of Object.entries(teamHats ?? {})) {
    const l = cleanList(list);
    if (teamId && l.length > 0) cleanTeamHats[teamId] = l;
  }

  const { error } = await supabase
    .from("organizations")
    .update({
      settings: { ...settings, hats: cleanHats, teamHats: cleanTeamHats },
    })
    .eq("id", orgId);
  if (error) return { ok: false, error: error.message };

  revalidatePath("/org/[orgSlug]", "layout");
  return { ok: true };
}

// Get organization by slug (for URL-based routing)
export async function getOrganizationBySlug(
  slug: string,
): Promise<Organization | null> {
  const supabase = await createAdminClient();

  const { data, error } = await supabase
    .from("organizations")
    .select("id, name, slug, logo_url, is_active, settings")
    .eq("slug", slug)
    .eq("is_active", true)
    .single();

  if (error) {
    console.error("Error fetching organization by slug:", error);
    return null;
  }

  return data;
}

// Get org ID by slug (for URL-based routing)
export async function getOrgIdBySlug(slug: string): Promise<string | null> {
  const supabase = await createAdminClient();

  const { data, error } = await supabase
    .from("organizations")
    .select("id")
    .eq("slug", slug)
    .eq("is_active", true)
    .single();

  if (error) {
    return null;
  }

  return data?.id || null;
}

// Get default org slug for current user (for redirects)
export async function getDefaultOrgSlug(): Promise<string | null> {
  // First try cookie
  const orgId = await getSelectedOrgId();
  if (orgId) {
    const supabase = await createAdminClient();
    const { data } = await supabase
      .from("organizations")
      .select("slug")
      .eq("id", orgId)
      .single();
    if (data?.slug) return data.slug;
  }

  // Fall back to user's org
  const user = await getCurrentUser();
  if (user?.org_id) {
    const supabase = await createAdminClient();
    const { data } = await supabase
      .from("organizations")
      .select("slug")
      .eq("id", user.org_id)
      .single();
    if (data?.slug) return data.slug;
  }

  // Fall back to first available org
  const orgs = await getOrganizations();
  return orgs[0]?.slug || null;
}

// Switch to a different organization
export async function switchOrganization(
  orgId: string,
): Promise<{ success: boolean; error?: string }> {
  try {
    // Verify the org exists
    const supabase = await createAdminClient();
    const { data: org, error } = await supabase
      .from("organizations")
      .select("id")
      .eq("id", orgId)
      .eq("is_active", true)
      .single();

    if (error || !org) {
      return { success: false, error: "Organization not found" };
    }

    await setSelectedOrgId(orgId);
    revalidatePath("/");

    return { success: true };
  } catch (err) {
    console.error("Error switching organization:", err);
    return { success: false, error: "Failed to switch organization" };
  }
}

// Sync org selection cookies (called from layout when user accesses an org)
export async function syncOrgSelection(
  orgId: string,
  orgSlug: string,
): Promise<void> {
  await setSelectedOrgId(orgId);
  await setSelectedOrgSlug(orgSlug);
}
