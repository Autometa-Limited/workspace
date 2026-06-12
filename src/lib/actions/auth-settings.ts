"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { AUTH_ADMIN_EMAIL } from "@/lib/types/auth-admin";

/**
 * Maryam-only authentication admin actions.
 *
 * The "password sign-in disabled" flag is global (the login page is
 * shared across every org), but rather than introducing a singleton
 * system_settings table we piggyback on the Autometa parent org's
 * existing settings JSONB. The slug 'autometa' is the eng-internal
 * root org and isn't going to be renamed — if it ever does, update
 * AUTH_FLAG_ORG_SLUG below.
 *
 * All reads/writes through this file are gated to the hard-coded
 * email in @/lib/types/auth-admin to match the existing
 * migration-tracker pattern (src/lib/types/migration-tracker.ts).
 */

const AUTH_FLAG_ORG_SLUG = "autometa";
const AUTH_FLAG_KEY = "auth_password_disabled";

async function requireAuthAdmin(): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) return { ok: false, error: "Not signed in" };
  if (user.email.toLowerCase() !== AUTH_ADMIN_EMAIL) {
    return { ok: false, error: "Forbidden" };
  }
  return { ok: true };
}

/**
 * Returns true if password sign-in has been disabled globally.
 * Server-safe and cheap — used by the login page on every render.
 * No auth gate here (login page must call it before auth exists).
 */
export async function isPasswordSignInDisabled(): Promise<boolean> {
  const admin = await createAdminClient();
  const { data } = await admin
    .from("organizations")
    .select("settings")
    .eq("slug", AUTH_FLAG_ORG_SLUG)
    .maybeSingle();
  const settings = (data?.settings as Record<string, unknown> | null) ?? null;
  return settings?.[AUTH_FLAG_KEY] === true;
}

export interface AuthMigrationStats {
  totalUsers: number;
  googleLinkedUsers: number;
  passwordOnlyUsers: number;
  holdouts: Array<{ email: string; lastSignIn: string | null }>;
}

/**
 * Migration progress — how many auth.users still have only the email
 * identity vs at least one google identity. Returns the holdouts so
 * Maryam can poke specific people to sign in with Google once.
 */
export async function getAuthMigrationStats(): Promise<AuthMigrationStats | null> {
  const gate = await requireAuthAdmin();
  if (!gate.ok) return null;

  const admin = await createAdminClient();

  // auth.users / auth.identities live in the auth schema, which the
  // postgrest client doesn't expose by default. Use raw SQL via the
  // RPC `query` we already use elsewhere — but the simplest path here
  // is two scoped SELECTs through the admin client's schema escape.
  type AuthIdentityRow = { user_id: string; provider: string };
  type AuthUserRow = {
    id: string;
    email: string | null;
    last_sign_in_at: string | null;
  };

  const usersRes = await admin.schema("auth").from("users").select(
    "id, email, last_sign_in_at",
  );
  const identitiesRes = await admin
    .schema("auth")
    .from("identities")
    .select("user_id, provider");

  if (usersRes.error || identitiesRes.error) {
    console.error("getAuthMigrationStats query failed", {
      users: usersRes.error?.message,
      identities: identitiesRes.error?.message,
    });
    return null;
  }

  const users = (usersRes.data ?? []) as AuthUserRow[];
  const identities = (identitiesRes.data ?? []) as AuthIdentityRow[];

  const googleUserIds = new Set(
    identities.filter((i) => i.provider === "google").map((i) => i.user_id),
  );

  // Filter to users with an email — service accounts / phone-only get
  // skipped because they're irrelevant to the password-migration question.
  const emailUsers = users.filter((u) => u.email);

  const holdouts = emailUsers
    .filter((u) => !googleUserIds.has(u.id))
    .sort((a, b) => {
      const aTs = a.last_sign_in_at ? Date.parse(a.last_sign_in_at) : 0;
      const bTs = b.last_sign_in_at ? Date.parse(b.last_sign_in_at) : 0;
      return bTs - aTs;
    })
    .map((u) => ({ email: u.email!, lastSignIn: u.last_sign_in_at }));

  return {
    totalUsers: emailUsers.length,
    googleLinkedUsers: emailUsers.length - holdouts.length,
    passwordOnlyUsers: holdouts.length,
    holdouts,
  };
}

/**
 * Toggle the global "password sign-in disabled" flag. Stored in the
 * Autometa org's settings JSONB to avoid a new table.
 */
export async function setPasswordSignInDisabled(
  disabled: boolean,
): Promise<{ ok: boolean; error?: string }> {
  const gate = await requireAuthAdmin();
  if (!gate.ok) return { ok: false, error: gate.error };

  const admin = await createAdminClient();
  const { data: existing, error: readErr } = await admin
    .from("organizations")
    .select("id, settings")
    .eq("slug", AUTH_FLAG_ORG_SLUG)
    .maybeSingle();

  if (readErr || !existing) {
    return {
      ok: false,
      error: `Could not load ${AUTH_FLAG_ORG_SLUG} org settings`,
    };
  }

  const currentSettings =
    (existing.settings as Record<string, unknown> | null) ?? {};
  const nextSettings = { ...currentSettings, [AUTH_FLAG_KEY]: disabled };

  const { error: writeErr } = await admin
    .from("organizations")
    .update({ settings: nextSettings })
    .eq("id", existing.id);

  if (writeErr) {
    return { ok: false, error: writeErr.message };
  }

  // Invalidate the login page so the next visit reads the new flag.
  revalidatePath("/login");
  return { ok: true };
}
