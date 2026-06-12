// MCP OAuth 2.1 — STATELESS implementation (no new tables, no migration).
//
// Claude's remote MCP connector (web + desktop) authenticates via OAuth 2.1 +
// Dynamic Client Registration + PKCE. Rather than persist clients / auth codes
// / refresh tokens in new tables, we encode them as short, HMAC-signed tokens
// (signed with the server's service-role secret). The ONLY persistence is the
// final access token, which is minted as a normal `amk_` org key in the
// EXISTING `api_keys` table — so the MCP endpoint's existing `validateApiKey`
// bearer-token path handles it unchanged, and the user can see/revoke it in
// Settings → Integrations like any other key.
//
// Security model: auth codes are short-lived (60s) and bound to a PKCE
// challenge + the client's registered redirect_uri; the code itself only
// travels to the client's HTTPS redirect, and exchange requires the PKCE
// verifier — so a leaked code is unusable without the verifier. Client ids are
// signed so a caller can't forge an arbitrary redirect_uri, and redirect hosts
// are additionally allow-listed (Claude domains + localhost for desktop).

import crypto from "crypto";
import { createAdminClient } from "@/lib/supabase/server";

// Signing key: derive from the service-role secret (server-only, high entropy).
// No new env var required. Namespaced so it can't collide with any other use.
function signingKey(): Buffer {
  const secret =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    "dev-only-insecure-fallback";
  return crypto.createHmac("sha256", secret).update("mcp-oauth-v1").digest();
}

function b64urlEncode(buf: Buffer | string): string {
  return Buffer.from(buf).toString("base64url");
}
function b64urlJson(obj: unknown): string {
  return b64urlEncode(JSON.stringify(obj));
}
function hmac(data: string): string {
  return crypto.createHmac("sha256", signingKey()).update(data).digest("base64url");
}

// Constant-time compare to avoid signature timing oracles.
function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

// Generic "payload.signature" envelope.
function sign(payload: object): string {
  const body = b64urlJson(payload);
  return `${body}.${hmac(body)}`;
}
function verify<T>(token: string | null | undefined): T | null {
  if (!token || typeof token !== "string" || !token.includes(".")) return null;
  const dot = token.lastIndexOf(".");
  const body = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!safeEqual(sig, hmac(body))) return null;
  try {
    return JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as T;
  } catch {
    return null;
  }
}

// ── Allowed redirect hosts (defense-in-depth on top of signed client ids) ────
const ALLOWED_REDIRECT_HOSTS = [
  "claude.ai",
  "claude.com",
  "anthropic.com",
  "localhost",
  "127.0.0.1",
];
export function isAllowedRedirect(uri: string): boolean {
  try {
    const u = new URL(uri);
    if (u.protocol !== "https:" && u.hostname !== "localhost" && u.hostname !== "127.0.0.1") {
      return false;
    }
    return ALLOWED_REDIRECT_HOSTS.some(
      (h) => u.hostname === h || u.hostname.endsWith("." + h),
    );
  } catch {
    return false;
  }
}

// ── Dynamic Client Registration (stateless) ─────────────────────────────────
export interface ClientInfo {
  redirect_uris: string[];
  client_name?: string;
  iat: number;
}
export function makeClientId(info: { redirect_uris: string[]; client_name?: string }): string {
  // The "mcpc_" prefix is cosmetic; the signed envelope carries the data.
  return "mcpc_" + sign({ redirect_uris: info.redirect_uris, client_name: info.client_name, iat: Date.now() } satisfies ClientInfo);
}
export function readClientId(clientId: string): ClientInfo | null {
  if (!clientId || !clientId.startsWith("mcpc_")) return null;
  return verify<ClientInfo>(clientId.slice("mcpc_".length));
}

// ── Grant identity (what an auth code / refresh token carries) ──────────────
// `personal` grants reach every org the auth identity belongs to (org chosen
// per tool call via orgSlug) — the PAT model, for multi-org users. Non-personal
// grants are bound to a single org resolved at authorize time.
interface GrantIdentity {
  personal: boolean;
  auth_user_id?: string; // required when personal
  person_id?: string; // set for org grants
  org_id?: string; // set for org grants
  client_id: string;
}

// ── Authorization code (stateless, 60s, PKCE-bound) ─────────────────────────
interface CodePayload extends GrantIdentity {
  redirect_uri: string;
  code_challenge: string;
  exp: number;
}
const CODE_TTL_MS = 60_000;
export function makeAuthCode(p: Omit<CodePayload, "exp">): string {
  return sign({ ...p, exp: Date.now() + CODE_TTL_MS } satisfies CodePayload);
}
export function readAuthCode(code: string): CodePayload | null {
  const p = verify<CodePayload>(code);
  if (!p || typeof p.exp !== "number" || p.exp < Date.now()) return null;
  return p;
}

// ── Refresh token (stateless) ───────────────────────────────────────────────
interface RefreshPayload extends GrantIdentity {
  exp: number;
}
const REFRESH_TTL_MS = 90 * 24 * 60 * 60 * 1000;
export function makeRefreshToken(p: Omit<RefreshPayload, "exp">): string {
  return "mcpr_" + sign({ ...p, exp: Date.now() + REFRESH_TTL_MS } satisfies RefreshPayload);
}
export function readRefreshToken(token: string): RefreshPayload | null {
  if (!token || !token.startsWith("mcpr_")) return null;
  const p = verify<RefreshPayload>(token.slice("mcpr_".length));
  if (!p || typeof p.exp !== "number" || p.exp < Date.now()) return null;
  return p;
}

// ── PKCE (S256 only) ─────────────────────────────────────────────────────────
export function verifyPkce(verifier: string, challenge: string): boolean {
  if (!verifier || !challenge) return false;
  const computed = crypto.createHash("sha256").update(verifier).digest("base64url");
  return safeEqual(computed, challenge);
}

// Resolve the auth identity behind a person + how many active orgs they're in.
// Multi-org users get the option of a personal (all-orgs) grant.
export async function resolveIdentity(personId: string): Promise<{
  authUserId: string | null;
  orgCount: number;
} | null> {
  const supabase = await createAdminClient();
  const { data: person } = await supabase
    .from("people")
    .select("auth_user_id")
    .eq("id", personId)
    .single();
  const authUserId =
    (person as { auth_user_id: string | null } | null)?.auth_user_id ?? null;
  if (!authUserId) return { authUserId: null, orgCount: 1 };
  const { count } = await supabase
    .from("people")
    .select("id", { count: "exact", head: true })
    .eq("auth_user_id", authUserId)
    .eq("is_active", true);
  return { authUserId, orgCount: count ?? 1 };
}

// ── Mint the access token: a real `amk_` key in the EXISTING api_keys table
// (no schema change). The MCP endpoint validates it via the existing bearer
// path.
//   - org grant      → an org-scoped key (person + org); agent acts as that
//                       user in that one org.
//   - personal grant → an identity-bound key (the PAT model); reaches every org
//                       the user belongs to, org chosen per call via orgSlug.
const ACCESS_TTL_DAYS = 30;
export async function mintAccessToken(
  grant: GrantIdentity,
  label?: string,
): Promise<{ access_token: string; expires_in: number } | null> {
  const fullKey = "amk_" + crypto.randomBytes(24).toString("base64url");
  const keyHash = crypto.createHash("sha256").update(fullKey).digest("hex");
  const expiresInSec = ACCESS_TTL_DAYS * 24 * 60 * 60;
  const expiresAt = new Date(Date.now() + expiresInSec * 1000).toISOString();

  const payload: Record<string, unknown> = grant.personal
    ? {
        is_personal: true,
        auth_user_id: grant.auth_user_id,
        org_id: null,
        person_id: null,
        name: label || "Claude (OAuth · all orgs)",
        key_hash: keyHash,
        key_prefix: fullKey.slice(0, 8),
        expires_at: expiresAt,
        scope_level: "read_write",
        scoped_org_ids: null,
      }
    : {
        org_id: grant.org_id,
        person_id: grant.person_id,
        name: label || "Claude (OAuth)",
        key_hash: keyHash,
        key_prefix: fullKey.slice(0, 8),
        expires_at: expiresAt,
      };

  const supabase = await createAdminClient();
  const { error } = await supabase.from("api_keys").insert(payload as never);
  if (error) {
    console.error("[mcp-oauth] mintAccessToken insert failed:", error);
    return null;
  }
  return { access_token: fullKey, expires_in: expiresInSec };
}
