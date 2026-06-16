/**
 * Google Calendar OAuth callback. Exchanges the auth code for
 * access + refresh tokens, stores them in google_calendar_tokens
 * (one row per user, upsert), and redirects the user back to the
 * `returnTo` workspace path carried in `state`.
 *
 * Failure modes that redirect with `?google_calendar=error&reason=`:
 *   - missing/invalid CSRF nonce
 *   - user denied at Google's consent screen
 *   - token exchange failed
 *   - user not resolvable (session gone mid-flow)
 *
 * Success redirects to <returnTo>?google_calendar=connected.
 */

import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getCurrentUser } from "@/lib/data/common";
import { createAdminClient } from "@/lib/supabase/server";
import { makeOAuthClient } from "@/lib/google/oauth";

const STATE_COOKIE = "g_cal_oauth_state";
const DEFAULT_RETURN_TO = "/workspace";

/**
 * Same-origin absolute workspace path only — see start route. Falls
 * back to /workspace so we never redirect to an external URL.
 */
function safeReturnTo(raw: string | undefined | null): string {
  if (!raw) return DEFAULT_RETURN_TO;
  if (!raw.startsWith("/") || raw.startsWith("//")) return DEFAULT_RETURN_TO;
  return raw;
}

function redirectBack(
  origin: string,
  returnTo: string,
  qs: Record<string, string>,
): NextResponse {
  const url = new URL(`${origin}${safeReturnTo(returnTo)}`);
  for (const [k, v] of Object.entries(qs)) url.searchParams.set(k, v);
  const res = NextResponse.redirect(url);
  // Clear the one-shot CSRF cookie regardless of outcome.
  res.cookies.set(STATE_COOKIE, "", { path: "/", maxAge: 0 });
  return res;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const stateRaw = url.searchParams.get("state");
  const errParam = url.searchParams.get("error");

  // Parse state early so we know where to redirect on every error
  // path. Bad JSON is treated as no state → default workspace path.
  let returnTo = DEFAULT_RETURN_TO;
  let stateNonce = "";
  try {
    if (stateRaw) {
      const parsed = JSON.parse(stateRaw) as {
        nonce?: string;
        returnTo?: string;
      };
      returnTo = safeReturnTo(parsed.returnTo);
      stateNonce = parsed.nonce ?? "";
    }
  } catch {
    // fall through with defaults
  }

  if (errParam) {
    return redirectBack(url.origin, returnTo, {
      google_calendar: "error",
      reason: errParam.slice(0, 64),
    });
  }
  if (!code || !stateNonce) {
    return redirectBack(url.origin, returnTo, {
      google_calendar: "error",
      reason: "missing_code_or_state",
    });
  }

  const store = await cookies();
  const cookieNonce = store.get(STATE_COOKIE)?.value;
  if (!cookieNonce || cookieNonce !== stateNonce) {
    return redirectBack(url.origin, returnTo, {
      google_calendar: "error",
      reason: "csrf",
    });
  }

  const user = await getCurrentUser();
  if (!user) {
    return redirectBack(url.origin, returnTo, {
      google_calendar: "error",
      reason: "not_signed_in",
    });
  }

  const client = makeOAuthClient(url.origin);
  let tokens: {
    access_token?: string | null;
    refresh_token?: string | null;
    expiry_date?: number | null;
    scope?: string | null;
  };
  try {
    const { tokens: t } = await client.getToken(code);
    tokens = t;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return redirectBack(url.origin, returnTo, {
      google_calendar: "error",
      reason: `exchange:${msg.slice(0, 80)}`,
    });
  }

  if (!tokens.access_token || !tokens.refresh_token) {
    // Missing refresh_token typically means the user previously
    // granted access without revoking — Google only issues a new
    // refresh_token on first consent or when `prompt=consent` is
    // forced (which our start route does). If we still landed here,
    // surface a clear "reconnect — revoke and retry" message.
    return redirectBack(url.origin, returnTo, {
      google_calendar: "error",
      reason: "no_refresh_token",
    });
  }

  // Fetch the user's Google email for display. Best-effort — store
  // null if the userinfo call fails, the rest of the flow doesn't
  // depend on it.
  let googleEmail: string | null = null;
  try {
    const ures = await fetch(
      "https://openidconnect.googleapis.com/v1/userinfo",
      {
        headers: { Authorization: `Bearer ${tokens.access_token}` },
      },
    );
    if (ures.ok) {
      const u = (await ures.json()) as { email?: string };
      googleEmail = u.email ?? null;
    }
  } catch {
    // ignore
  }

  const expiresAt =
    tokens.expiry_date && Number.isFinite(tokens.expiry_date)
      ? new Date(tokens.expiry_date).toISOString()
      : new Date(Date.now() + 3500 * 1000).toISOString();

  const supabase = await createAdminClient();
  const { error: upsertErr } = await supabase
    .from("google_calendar_tokens")
    .upsert({
      person_id: user.id,
      org_id: user.org_id,
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
      expires_at: expiresAt,
      scope: tokens.scope ?? "",
      calendar_id: "primary",
      google_email: googleEmail,
      connected_at: new Date().toISOString(),
      last_sync_error: null,
    });

  if (upsertErr) {
    return redirectBack(url.origin, returnTo, {
      google_calendar: "error",
      reason: `store:${upsertErr.message.slice(0, 80)}`,
    });
  }

  return redirectBack(url.origin, returnTo, {
    google_calendar: "connected",
  });
}
