/**
 * Kick off the Google Calendar OAuth flow for the currently-signed-in
 * user. Redirects the browser to Google's consent screen with our
 * Calendar.events scope (plus userinfo.email so we can store which
 * Google account they connected for display).
 *
 * State carries a `returnTo` workspace path + a CSRF nonce so the
 * callback can:
 *   1. Verify it came from a flow we started (CSRF defence)
 *   2. Redirect back to the page the user started from after success
 *
 * Routing note: notion-clone has no /org/[orgSlug] segment — the
 * return path is a plain /workspace path. Defaults to /workspace.
 */

import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { randomBytes } from "crypto";
import { getCurrentUser } from "@/lib/data/common";
import {
  makeOAuthClient,
  CALENDAR_SCOPE,
  USERINFO_SCOPE,
} from "@/lib/google/oauth";

const STATE_COOKIE = "g_cal_oauth_state";
const STATE_COOKIE_MAX_AGE_S = 600; // 10 minutes
const DEFAULT_RETURN_TO = "/workspace";

/**
 * Keep the return path restrictive — it gets interpolated into a
 * redirect URL. Must be a same-origin absolute workspace path
 * (leading "/", no protocol/host). Anything else collapses to the
 * default so we never bounce the user to an attacker-controlled URL.
 */
function safeReturnTo(raw: string | null): string {
  if (!raw) return DEFAULT_RETURN_TO;
  if (!raw.startsWith("/") || raw.startsWith("//")) return DEFAULT_RETURN_TO;
  return raw;
}

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    // No-login staging always resolves a QA Tester, but stay defensive.
    return NextResponse.redirect(new URL(DEFAULT_RETURN_TO, req.url));
  }

  const url = new URL(req.url);
  const returnTo = safeReturnTo(url.searchParams.get("returnTo"));

  // CSRF nonce — opaque random string that we both encode in the
  // OAuth state param AND pin to an httpOnly cookie. The callback
  // refuses to proceed unless the two match.
  const nonce = randomBytes(16).toString("base64url");
  const state = JSON.stringify({ nonce, returnTo });

  const client = makeOAuthClient(url.origin);
  const authUrl = client.generateAuthUrl({
    access_type: "offline", // need refresh_token
    prompt: "consent", // force refresh_token re-issue on reconnect
    scope: [CALENDAR_SCOPE, USERINFO_SCOPE],
    state,
    include_granted_scopes: true,
  });

  const res = NextResponse.redirect(authUrl);
  const store = await cookies();
  store.set(STATE_COOKIE, nonce, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: STATE_COOKIE_MAX_AGE_S,
    path: "/",
  });
  return res;
}
