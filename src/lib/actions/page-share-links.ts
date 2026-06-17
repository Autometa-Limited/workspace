"use server";

/**
 * Public share-link server actions. Sit alongside page_permissions:
 *
 *   page_permissions    → org-internal share to a user / team / public
 *   page_share_links    → tokenised URL that bypasses auth entirely
 *                         (Notion's "Share to web" model)
 *
 * Create / list / revoke is gated by per-page admin access, same rule
 * as page_permissions. Tokens are crypto.randomUUID() so they carry
 * 128 bits of entropy — unguessable on the public internet.
 */

import { revalidatePath } from "next/cache";
import { randomBytes, scryptSync } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/data/common";
import { getViewerAccessForPage } from "./workspace";

// scrypt cost factor. 16384 = N, 8 = r, 1 = p. Memory cost is
// ~16 MB per hash — small enough not to DoS the route, large enough
// that an attacker who steals the table needs serious GPU budget to
// crack. Output is base64-encoded so the column stays text-safe.
const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;

function hashSharePassword(password: string, saltB64: string): string {
  const salt = Buffer.from(saltB64, "base64");
  const derived = scryptSync(password, salt, SCRYPT_KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  });
  return derived.toString("base64");
}

export type ShareLinkAccess = "read" | "comment" | "edit";

export interface PageShareLinkRow {
  id: string;
  page_id: string;
  token: string;
  access: ShareLinkAccess;
  expires_at: string | null;
  created_by: string | null;
  created_at: string;
}

async function requireAdminAccess(
  pageId: string,
  user: { id: string; role: string; team_ids?: string[]; org_id: string },
): Promise<void> {
  const access = await getViewerAccessForPage(pageId, user);
  if (access !== "admin") {
    throw new Error("Not authorised to manage share links on this page");
  }
}

export async function listPageShareLinks(
  pageId: string,
): Promise<PageShareLinkRow[]> {
  const user = await getCurrentUser();
  if (!user) return [];
  const supabase = await createAdminClient();

  // Org check up front so callers can't list links across tenants.
  const { data: page } = await supabase
    .from("workspace_pages")
    .select("id, org_id")
    .eq("id", pageId)
    .eq("org_id", user.org_id)
    .maybeSingle();
  if (!page) return [];

  const { data, error } = await supabase
    .from("page_share_links")
    .select("id, page_id, token, access, expires_at, created_by, created_at")
    .eq("page_id", pageId)
    .order("created_at", { ascending: true });
  if (error) {
    console.error("[listPageShareLinks]", error);
    return [];
  }
  return (data ?? []) as PageShareLinkRow[];
}

export async function createPageShareLink(args: {
  pageId: string;
  access?: ShareLinkAccess; // default read
  expires_at?: string | null;
  // Optional password. When set, the /share/<token> route prompts
  // for it before rendering and verifies via scrypt. Stored as
  // base64(scrypt(password, salt)); salt stored separately so we
  // can rotate cost factors later.
  password?: string | null;
}): Promise<PageShareLinkRow> {
  const user = await getCurrentUser();
  if (!user) throw new Error("Not signed in");
  await requireAdminAccess(args.pageId, user);

  const supabase = await createAdminClient();
  // Confirm page exists in caller's org (admin check already ran but
  // org check guards against cross-tenant pageIds slipping through).
  const { data: page } = await supabase
    .from("workspace_pages")
    .select("id, org_id")
    .eq("id", args.pageId)
    .eq("org_id", user.org_id)
    .maybeSingle();
  if (!page) throw new Error("Page not found");

  // crypto.randomUUID is web-standard and present in Node 20+; matches
  // what the codebase uses elsewhere (createDatabaseRow optimisticId).
  const token = crypto.randomUUID();

  let password_hash: string | null = null;
  let password_salt: string | null = null;
  if (args.password && args.password.length > 0) {
    password_salt = randomBytes(16).toString("base64");
    password_hash = hashSharePassword(args.password, password_salt);
  }

  const { data, error } = await supabase
    .from("page_share_links")
    .insert({
      org_id: page.org_id,
      page_id: args.pageId,
      token,
      access: args.access ?? "read",
      expires_at: args.expires_at ?? null,
      created_by: user.id,
      password_hash,
      password_salt,
    })
    .select("id, page_id, token, access, expires_at, created_by, created_at")
    .single();
  if (error) throw new Error(error.message);

  revalidatePath(`/org/[orgSlug]/workspace/${args.pageId}`, "page");
  return data as PageShareLinkRow;
}

/**
 * Verify a password for a share token. Called from the
 * /share/<token> route's server-action form. Returns true when the
 * password matches, false otherwise. The plaintext password never
 * leaves the server.
 */
export async function verifySharedLinkPassword(
  token: string,
  password: string,
): Promise<boolean> {
  if (!token || !password) return false;
  const supabase = await createAdminClient();
  // Reads salt with the admin client; salt is not RLS-protected
  // because the token itself is the share secret and the salt is
  // only useful in combination with the password.
  const { data } = await supabase
    .from("page_share_links")
    .select("password_hash, password_salt")
    .eq("token", token)
    .maybeSingle();
  if (!data?.password_hash || !data?.password_salt) return false;
  const hash = hashSharePassword(
    password,
    data.password_salt as string,
  );
  return hash === (data.password_hash as string);
}

/**
 * Form-action: verify password and, on success, set a cookie so the
 * server component renders the page on the next visit without
 * re-prompting. Returns { ok, error } so the client form can show a
 * specific error message rather than a generic 404.
 */
export async function unlockSharedLink(
  token: string,
  password: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!token || !password) {
    return { ok: false, error: "Missing password" };
  }
  const ok = await verifySharedLinkPassword(token, password);
  if (!ok) return { ok: false, error: "Wrong password" };

  // Cookie name scoped to the token so multiple shared links on the
  // same browser don't clash. httpOnly so client JS can't read it.
  // 24h expiry — short enough to limit blast radius if the device is
  // shared, long enough that the viewer doesn't re-auth on every page
  // visit during a single session.
  const { cookies } = await import("next/headers");
  const store = await cookies();
  store.set(`share_unlock_${token}`, "1", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24,
    path: `/share/${token}`,
  });
  return { ok: true };
}

export async function revokePageShareLink(
  linkId: string,
): Promise<void> {
  const user = await getCurrentUser();
  if (!user) throw new Error("Not signed in");
  const supabase = await createAdminClient();

  const { data: existing } = await supabase
    .from("page_share_links")
    .select("id, page_id, org_id")
    .eq("id", linkId)
    .maybeSingle();
  if (!existing || existing.org_id !== user.org_id) {
    throw new Error("Share link not found");
  }
  await requireAdminAccess(existing.page_id as string, user);

  const { error } = await supabase
    .from("page_share_links")
    .delete()
    .eq("id", linkId);
  if (error) throw new Error(error.message);

  revalidatePath(`/org/[orgSlug]/workspace/${existing.page_id}`, "page");
}
