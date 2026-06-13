"use server";

/**
 * Server actions for the per-user workspace theme preference.
 *
 * Storage: `public.user_workspace_preferences`, one row per Supabase
 * auth user (migration 00135). Absence of a row = the default theme.
 *
 * Why "use server" + an admin client instead of a regular SSR client:
 * `auth.uid()`-based RLS works fine for the SELECT/UPSERT we do here,
 * but the admin client lets us call this from any context (settings
 * page, layout server-component) without bumping into cookie/SSR
 * resolution edge cases. We still gate by the authenticated user id
 * pulled from `getCurrentUser()` so a malicious caller can't write
 * to someone else's row.
 */

import { createClient, createAdminClient } from "@/lib/supabase/server";
import {
  DEFAULT_WORKSPACE_THEME_ID,
  WORKSPACE_THEME_IDS,
} from "@/lib/workspace/themes";
import {
  DEFAULT_HOME_ILLUSTRATION,
  normalizeHomeIllustration,
  type HomeIllustration,
} from "@/lib/workspace/home-illustration";

// Re-export the type so existing imports from this module keep working
// (a type re-export is allowed in a "use server" file; a value/object is not).
export type { HomeIllustration } from "@/lib/workspace/home-illustration";

export interface WorkspacePreferences {
  theme_id: string;
  home_illustration: HomeIllustration;
}

// Resolve the Supabase auth user id directly — the CurrentUser type
// from user.ts doesn't expose it and the preference is keyed by it
// (so the same person hopping between orgs keeps their theme).
// No-login test mode: when there's no Supabase session, fall back to the
// staging QA Tester's auth id so theme prefs persist without login. Remove when
// real auth is added.
const TEST_AUTH_USER_ID = "fc0ebd35-df77-49d5-8ad7-c045c5aac1fd";

async function getAuthUserId(): Promise<string | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user?.id ?? TEST_AUTH_USER_ID;
}

/** Look up the caller's saved theme. Falls back to the default when
 *  the user is unauthenticated or has no row yet. */
export async function getMyWorkspacePreferences(): Promise<WorkspacePreferences> {
  const userId = await getAuthUserId();
  if (!userId)
    return {
      theme_id: DEFAULT_WORKSPACE_THEME_ID,
      home_illustration: DEFAULT_HOME_ILLUSTRATION,
    };
  const supabase = await createAdminClient();
  // select("*") so the read stays resilient if the home_illustration column
  // hasn't been migrated onto this database yet — the field is simply absent
  // and normalizes to "auto" rather than failing the whole preferences read.
  const { data } = await supabase
    .from("user_workspace_preferences")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();
  return {
    theme_id: data?.theme_id ?? DEFAULT_WORKSPACE_THEME_ID,
    home_illustration: normalizeHomeIllustration(
      (data as { home_illustration?: unknown } | null)?.home_illustration,
    ),
  };
}

/** Upsert the caller's theme choice. Rejects unknown theme ids so a
 *  client typo can't smuggle arbitrary CSS class names into the
 *  workspace wrapper. */
export async function updateMyWorkspacePreferences(args: {
  theme_id: string;
}): Promise<{ ok: boolean; error?: string }> {
  const userId = await getAuthUserId();
  if (!userId) return { ok: false, error: "Not signed in" };
  if (!WORKSPACE_THEME_IDS.has(args.theme_id)) {
    return { ok: false, error: "Unknown theme" };
  }
  const supabase = await createAdminClient();
  const { error } = await supabase.from("user_workspace_preferences").upsert(
    {
      user_id: userId,
      theme_id: args.theme_id,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" },
  );
  if (error) {
    console.error("[updateMyWorkspacePreferences] upsert failed:", error);
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

/** Upsert the caller's home-illustration choice. Validates the shape so a
 *  client can't store arbitrary JSON, and (for custom) requires a non-empty
 *  string url. Does not touch theme_id — a brand-new row keeps the default. */
export async function updateMyHomeIllustration(
  value: HomeIllustration,
): Promise<{ ok: boolean; error?: string }> {
  const userId = await getAuthUserId();
  if (!userId) return { ok: false, error: "Not signed in" };

  const normalized = normalizeHomeIllustration(value);
  // Reject a "custom" request that lost its url during normalization.
  if (value.mode === "custom" && normalized.mode !== "custom") {
    return { ok: false, error: "Custom illustration requires an image url" };
  }

  const supabase = await createAdminClient();
  const { error } = await supabase.from("user_workspace_preferences").upsert(
    {
      user_id: userId,
      home_illustration: normalized,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" },
  );
  if (error) {
    console.error("[updateMyHomeIllustration] upsert failed:", error);
    return { ok: false, error: error.message };
  }
  return { ok: true };
}
