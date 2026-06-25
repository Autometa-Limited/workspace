"use server";

import { createAdminClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/data/common";
import { revalidatePath } from "next/cache";
import crypto from "crypto";

export interface ApiKey {
  id: string;
  name: string;
  key_prefix: string;
  last_used_at: string | null;
  expires_at: string | null;
  is_active: boolean;
  created_at: string;
  // True for identity-based Personal Access Tokens (reach every org the
  // creator belongs to). False/undefined for legacy org-scoped keys.
  is_personal?: boolean;
  // Personal-token scoping. "read_write" (full) or "read_only"; scoped_org_ids
  // null = all the creator's orgs, else an allowlist.
  scope_level?: "read_write" | "read_only";
  scoped_org_ids?: string[] | null;
}

export interface CreateApiKeyScope {
  scopeLevel?: "read_write" | "read_only";
  // null/empty = all the creator's orgs; else restrict to these org ids.
  scopedOrgIds?: string[] | null;
}

/**
 * Generate a new API key.
 *
 * Two kinds:
 *  - org token (default): scoped to the caller's current org, role frozen at
 *    creation. Legacy behaviour, unchanged.
 *  - personal token (isPersonal=true): bound to the caller's auth identity.
 *    Reaches every org where that identity has an active person record; role
 *    is resolved per call from the target org. One token = one MCP server
 *    entry = no client-config collision across orgs.
 *
 * `expiresInDays` caps the leak window. Personal tokens reach every org the
 * identity belongs to, so a leaked one is high-value — they MUST expire: if no
 * (or a non-positive) value is given, a default is applied, and the value is
 * capped at a maximum. Org tokens may be non-expiring (pass null) for legacy
 * backward compatibility.
 *
 * Returns the full key only once - it's not stored in plain text.
 */
export async function createApiKey(
  name: string = "Default",
  isPersonal: boolean = false,
  expiresInDays: number | null = null,
  scope: CreateApiKeyScope = {},
): Promise<{
  success: boolean;
  key?: string;
  keyId?: string;
  error?: string;
}> {
  const user = await getCurrentUser();
  if (!user) {
    return { success: false, error: "Not authenticated" };
  }

  // All active members can create API keys (role-based restrictions apply on tool execution)

  // Generate a random API key: amk_<32 random chars>
  const randomBytes = crypto.randomBytes(24);
  const keyBody = randomBytes.toString("base64url");
  const fullKey = `amk_${keyBody}`;
  const keyPrefix = fullKey.slice(0, 8);

  // Hash the key for storage
  const keyHash = crypto.createHash("sha256").update(fullKey).digest("hex");

  // Compute the expiry timestamp.
  //  - Personal tokens MUST expire: missing/invalid → default; always capped.
  //  - Org tokens may be non-expiring (null) for legacy backward compatibility.
  const MAX_EXPIRY_DAYS = 365;
  const DEFAULT_PERSONAL_EXPIRY_DAYS = 90;
  let expiryDays =
    expiresInDays && expiresInDays > 0
      ? Math.min(expiresInDays, MAX_EXPIRY_DAYS)
      : null;
  if (isPersonal && !expiryDays) {
    expiryDays = DEFAULT_PERSONAL_EXPIRY_DAYS;
  }
  const expiresAt = expiryDays
    ? new Date(Date.now() + expiryDays * 24 * 60 * 60 * 1000).toISOString()
    : null;

  const supabase = await createAdminClient();

  // Personal tokens bind to the auth identity (not a single org-scoped person
  // row). Resolve the caller's auth_user_id from their person record.
  let payload: Record<string, unknown>;
  if (isPersonal) {
    const { data: person } = await supabase
      .from("people")
      .select("auth_user_id")
      .eq("id", user.id)
      .single();
    const authUserId = (person as { auth_user_id: string | null } | null)
      ?.auth_user_id;
    if (!authUserId) {
      return {
        success: false,
        error:
          "Cannot create a personal token: your account isn't linked to an auth identity.",
      };
    }
    // Normalise scope: an empty org list means "all my orgs" (null).
    const scopedOrgIds =
      scope.scopedOrgIds && scope.scopedOrgIds.length > 0
        ? scope.scopedOrgIds
        : null;
    payload = {
      is_personal: true,
      auth_user_id: authUserId,
      org_id: null,
      person_id: null,
      name,
      key_hash: keyHash,
      key_prefix: keyPrefix,
      expires_at: expiresAt,
      scope_level: scope.scopeLevel === "read_only" ? "read_only" : "read_write",
      scoped_org_ids: scopedOrgIds,
    };
  } else {
    payload = {
      org_id: user.org_id,
      person_id: user.id,
      name,
      key_hash: keyHash,
      key_prefix: keyPrefix,
      expires_at: expiresAt,
    };
  }

  // `as never`: payload includes is_personal / auth_user_id which aren't in the
  // generated types until `supabase gen types` is re-run post-migration.
  const { data, error } = await supabase
    .from("api_keys")
    .insert(payload as never)
    .select("id")
    .single();

  if (error) {
    console.error("Error creating API key:", error);
    return { success: false, error: "Failed to create API key" };
  }

  revalidatePath("/settings/integrations");

  // Return the full key - this is the only time it's available
  return { success: true, key: fullKey, keyId: (data as { id: string }).id };
}

/**
 * Resolve the caller's auth identity. Personal tokens have a null person_id
 * and are keyed by auth_user_id, so listing/revoking them needs this.
 * Non-exported (the "use server" file only exports async actions).
 */
async function getCallerAuthUserId(
  supabase: Awaited<ReturnType<typeof createAdminClient>>,
  personId: string,
): Promise<string | null> {
  const { data } = await supabase
    .from("people")
    .select("auth_user_id")
    .eq("id", personId)
    .single();
  return (data as { auth_user_id: string | null } | null)?.auth_user_id ?? null;
}

/**
 * Build an `.or()` filter that matches both the caller's org tokens
 * (person_id) and their personal tokens (auth_user_id).
 */
function ownedKeysFilter(personId: string, authUserId: string | null): string {
  return authUserId
    ? `person_id.eq.${personId},auth_user_id.eq.${authUserId}`
    : `person_id.eq.${personId}`;
}

/**
 * List user's API keys (without the actual key values). Includes both the
 * caller's org-scoped keys and their identity-based personal tokens.
 */
export async function getApiKeys(): Promise<ApiKey[]> {
  const user = await getCurrentUser();
  if (!user) {
    return [];
  }

  const supabase = await createAdminClient();
  const authUserId = await getCallerAuthUserId(supabase, user.id);

  const { data, error } = await supabase
    .from("api_keys")
    .select("*")
    .or(ownedKeysFilter(user.id, authUserId))
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Error fetching API keys:", error);
    return [];
  }

  // `as` casts: is_personal isn't in the generated types until
  // `supabase gen types` is re-run post-migration.
  return ((data as Record<string, unknown>[]) || []).map((k) => ({
    id: k.id as string,
    name: k.name as string,
    key_prefix: k.key_prefix as string,
    last_used_at: (k.last_used_at as string | null) ?? null,
    expires_at: (k.expires_at as string | null) ?? null,
    is_active: k.is_active as boolean,
    created_at: k.created_at as string,
    is_personal: (k.is_personal as boolean | undefined) ?? false,
    scope_level:
      (k.scope_level as "read_write" | "read_only" | undefined) ?? "read_write",
    scoped_org_ids: (k.scoped_org_ids as string[] | null | undefined) ?? null,
  }));
}

/**
 * Revoke (deactivate) an API key
 */
export async function revokeApiKey(
  keyId: string,
): Promise<{ success: boolean; error?: string }> {
  const user = await getCurrentUser();
  if (!user) {
    return { success: false, error: "Not authenticated" };
  }

  const supabase = await createAdminClient();
  const authUserId = await getCallerAuthUserId(supabase, user.id);

  const { error } = await supabase
    .from("api_keys")
    .update({ is_active: false })
    .eq("id", keyId)
    .or(ownedKeysFilter(user.id, authUserId));

  if (error) {
    console.error("Error revoking API key:", error);
    return { success: false, error: "Failed to revoke API key" };
  }

  revalidatePath("/settings/integrations");
  return { success: true };
}

/**
 * Delete an API key permanently
 */
export async function deleteApiKey(
  keyId: string,
): Promise<{ success: boolean; error?: string }> {
  const user = await getCurrentUser();
  if (!user) {
    return { success: false, error: "Not authenticated" };
  }

  const supabase = await createAdminClient();
  const authUserId = await getCallerAuthUserId(supabase, user.id);

  const { error } = await supabase
    .from("api_keys")
    .delete()
    .eq("id", keyId)
    .or(ownedKeysFilter(user.id, authUserId));

  if (error) {
    console.error("Error deleting API key:", error);
    return { success: false, error: "Failed to delete API key" };
  }

  revalidatePath("/settings/integrations");
  return { success: true };
}

/**
 * Validate an API key and return the auth context.
 *
 * Returns a discriminated result:
 *  - kind "org": legacy org-scoped key. orgId/personId/role/teamIds resolved
 *    here, exactly as before.
 *  - kind "personal": identity-based PAT. We only resolve the auth identity
 *    (authUserId); the target org + role are resolved per tool call in
 *    executeTool from the request's `orgSlug`.
 *
 * Used by the MCP API route to authenticate requests.
 */
export type ApiKeyValidation = {
  valid: boolean;
  kind?: "org" | "personal";
  // The api_keys row id of the validated key. Logged on every MCP call so a
  // leaked-key investigation can attribute usage to a specific key.
  apiKeyId?: string;
  personId?: string;
  orgId?: string;
  role?: string;
  teamIds?: string[];
  authUserId?: string;
  scopeLevel?: "read_write" | "read_only";
  scopedOrgIds?: string[] | null;
  error?: string;
};

// Per-key validation cache. The MCP route validates on EVERY request, and the
// uncached path does 2–3 reads PLUS an UPDATE of last_used_at on the same
// api_keys row — so N agents sharing one key serialise on that row's lock and
// the whole endpoint slows under concurrency. Caching the result for a short
// TTL collapses repeat validations to ~one DB round-trip per key per window
// (and only that miss touches last_used_at, killing the contention).
//
// In-memory + per-process (like the rate limiter): each serverless instance
// keeps its own cache. Trade-off: a revoked/expired key keeps working for up
// to the TTL. 30s is an acceptable revocation lag for an MCP key; swap for a
// shared store (Redis) if you need instant global revocation.
const VALIDATION_TTL_MS = 30_000;
const INVALID_TTL_MS = 5_000;
const validationCache = new Map<
  string,
  { result: ApiKeyValidation; expiresAt: number }
>();

export async function validateApiKey(
  apiKey: string,
): Promise<ApiKeyValidation> {
  const now = Date.now();
  const cached = validationCache.get(apiKey);
  if (cached && cached.expiresAt > now) return cached.result;

  const result = await validateApiKeyUncached(apiKey);
  validationCache.set(apiKey, {
    result,
    expiresAt: now + (result.valid ? VALIDATION_TTL_MS : INVALID_TTL_MS),
  });
  // Opportunistic prune so the map can't grow unbounded under key churn.
  if (validationCache.size > 5000) {
    for (const [k, v] of validationCache) {
      if (v.expiresAt <= now) validationCache.delete(k);
    }
  }
  return result;
}

async function validateApiKeyUncached(
  apiKey: string,
): Promise<ApiKeyValidation> {
  if (!apiKey || !apiKey.startsWith("amk_")) {
    return { valid: false, error: "Invalid API key format" };
  }

  const keyHash = crypto.createHash("sha256").update(apiKey).digest("hex");

  const supabase = await createAdminClient();

  // Find the key. select("*") avoids typechecking the new is_personal /
  // auth_user_id columns against the not-yet-regenerated generated types.
  const { data: rawKey, error: keyError } = await supabase
    .from("api_keys")
    .select("*")
    .eq("key_hash", keyHash)
    .eq("is_active", true)
    .single();

  if (keyError || !rawKey) {
    return { valid: false, error: "Invalid or expired API key" };
  }

  const keyData = rawKey as {
    id: string;
    person_id: string | null;
    org_id: string | null;
    is_personal: boolean | null;
    auth_user_id: string | null;
    expires_at: string | null;
    scope_level: "read_write" | "read_only" | null;
    scoped_org_ids: string[] | null;
  };

  // Check expiration
  if (keyData.expires_at && new Date(keyData.expires_at) < new Date()) {
    return { valid: false, error: "API key has expired" };
  }

  // Touch last_used_at (fire and forget) for both kinds.
  const touchLastUsed = () => {
    supabase
      .from("api_keys")
      .update({ last_used_at: new Date().toISOString() })
      .eq("id", keyData.id)
      .then(() => {});
  };

  // ── Personal token: resolve identity only; the org is chosen per call ────────
  // A personal ("all orgs") token deliberately carries NO org — the MCP
  // dispatcher (tools/index.ts executeTool) resolves which org each call runs
  // against: it auto-picks when the identity has exactly one org, and otherwise
  // makes the agent ASK the user and pass `org`. We never silently default to
  // one org here, so a multi-org user's pages don't all land in the wrong place.
  if (keyData.is_personal) {
    if (!keyData.auth_user_id) {
      return { valid: false, error: "Malformed personal token" };
    }
    // Confirm the identity still has at least one active membership somewhere,
    // so a fully-offboarded user's token stops working.
    const { data: anyMembership } = await supabase
      .from("people")
      .select("id")
      .eq("auth_user_id", keyData.auth_user_id)
      .eq("is_active", true)
      .limit(1)
      .maybeSingle();

    if (!anyMembership) {
      return { valid: false, error: "No active org membership for this token" };
    }

    touchLastUsed();
    return {
      valid: true,
      kind: "personal",
      apiKeyId: keyData.id,
      authUserId: keyData.auth_user_id,
      scopeLevel: keyData.scope_level ?? "read_write",
      scopedOrgIds: keyData.scoped_org_ids ?? null,
    };
  }

  // ── Org token: legacy path, unchanged ───────────────────────────────────
  if (!keyData.person_id) {
    return { valid: false, error: "Malformed org token" };
  }

  // Get person details
  const { data: person, error: personError } = await supabase
    .from("people")
    .select("id, role, is_active")
    .eq("id", keyData.person_id)
    .single();

  if (personError || !person || !person.is_active) {
    return { valid: false, error: "User account is inactive" };
  }

  // Get team memberships
  const { data: teams } = await supabase
    .from("person_teams")
    .select("team_id")
    .eq("person_id", keyData.person_id)
    .is("left_team_at", null);

  const teamIds = (teams || []).map((t) => t.team_id);

  touchLastUsed();

  return {
    valid: true,
    kind: "org",
    apiKeyId: keyData.id,
    personId: keyData.person_id,
    orgId: keyData.org_id ?? undefined,
    role: person.role,
    teamIds,
  };
}
