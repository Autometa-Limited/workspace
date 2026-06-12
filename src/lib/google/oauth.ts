/**
 * Google Calendar OAuth helpers — per-user token storage + refresh.
 *
 * Why this module exists separately from the route handlers: token
 * refresh is needed on every server-side write that pushes to Google
 * Calendar (rows created/updated/deleted in a calendar-view database).
 * Centralising the client + refresh-then-store flow keeps the sync
 * server actions simple and avoids drift between the OAuth callback
 * and the runtime path.
 *
 * Redirect URI is derived from the request origin rather than a
 * hardcoded env var so the same OAuth client works across localhost,
 * v2okr.vercel.app, and planning.autometa.dev. All three are
 * registered as authorised URIs on the Google Cloud Console side.
 */

import { OAuth2Client } from "google-auth-library";
import { createAdminClient } from "@/lib/supabase/server";

export const CALENDAR_SCOPE =
  "https://www.googleapis.com/auth/calendar.events";
export const USERINFO_SCOPE =
  "https://www.googleapis.com/auth/userinfo.email";

/** Path component that the Google Cloud Console redirect URIs use. */
export const OAUTH_CALLBACK_PATH = "/api/auth/google-calendar/callback";

/**
 * Build an OAuth2 client for a given request's origin. The redirect
 * URI is derived from the request so all three deployment domains
 * (localhost / Vercel / custom) share one OAuth client.
 */
export function makeOAuthClient(origin: string): OAuth2Client {
  const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error(
      "GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET must be set",
    );
  }
  return new OAuth2Client({
    clientId,
    clientSecret,
    redirectUri: `${origin}${OAUTH_CALLBACK_PATH}`,
  });
}

/**
 * Resolve a usable access token for the given person. If the stored
 * token is still valid (60-second skew), return it as-is. Otherwise
 * refresh via the refresh_token and persist the new access token.
 *
 * Returns null when the user hasn't connected yet, or when refresh
 * fails (e.g. user revoked the grant from their Google account
 * page — caller should surface a "reconnect" prompt).
 */
export async function getAccessTokenForPerson(
  personId: string,
  origin: string,
): Promise<{ accessToken: string; calendarId: string } | null> {
  const supabase = await createAdminClient();
  const { data: row } = await supabase
    .from("google_calendar_tokens")
    .select(
      "access_token, refresh_token, expires_at, calendar_id, scope",
    )
    .eq("person_id", personId)
    .maybeSingle();
  if (!row) return null;

  const r = row as {
    access_token: string;
    refresh_token: string;
    expires_at: string;
    calendar_id: string;
    scope: string;
  };

  const expiresAt = Date.parse(r.expires_at);
  // 60s skew so a token that's about to expire mid-flight gets
  // refreshed proactively instead of mid-API-call.
  if (Number.isFinite(expiresAt) && expiresAt > Date.now() + 60_000) {
    await supabase
      .from("google_calendar_tokens")
      .update({ last_used_at: new Date().toISOString() })
      .eq("person_id", personId);
    return { accessToken: r.access_token, calendarId: r.calendar_id };
  }

  // Refresh.
  const client = makeOAuthClient(origin);
  client.setCredentials({ refresh_token: r.refresh_token });
  let next: { access_token?: string; expiry_date?: number };
  try {
    const res = await client.getAccessToken();
    if (!res.token) throw new Error("no token returned from refresh");
    next = { access_token: res.token, expiry_date: undefined };
    // google-auth-library doesn't return expiry on getAccessToken;
    // tokens are valid for 3600s by Google's contract.
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await supabase
      .from("google_calendar_tokens")
      .update({ last_sync_error: `refresh: ${msg}` })
      .eq("person_id", personId);
    return null;
  }

  const newExpiry =
    next.expiry_date && Number.isFinite(next.expiry_date)
      ? new Date(next.expiry_date).toISOString()
      : new Date(Date.now() + 3500 * 1000).toISOString();

  await supabase
    .from("google_calendar_tokens")
    .update({
      access_token: next.access_token!,
      expires_at: newExpiry,
      last_used_at: new Date().toISOString(),
      last_sync_error: null,
    })
    .eq("person_id", personId);

  return { accessToken: next.access_token!, calendarId: r.calendar_id };
}

/**
 * Lookup helper for UI: does this person have a connected Google
 * Calendar? Returns enough to render a status indicator (connected
 * email, last used, any sync error) without exposing tokens.
 */
export async function getGoogleConnectionStatus(personId: string): Promise<{
  connected: boolean;
  email: string | null;
  connectedAt: string | null;
  lastUsedAt: string | null;
  lastSyncError: string | null;
} | null> {
  const supabase = await createAdminClient();
  const { data } = await supabase
    .from("google_calendar_tokens")
    .select("google_email, connected_at, last_used_at, last_sync_error")
    .eq("person_id", personId)
    .maybeSingle();
  if (!data) {
    return {
      connected: false,
      email: null,
      connectedAt: null,
      lastUsedAt: null,
      lastSyncError: null,
    };
  }
  const r = data as {
    google_email: string | null;
    connected_at: string;
    last_used_at: string | null;
    last_sync_error: string | null;
  };
  return {
    connected: true,
    email: r.google_email,
    connectedAt: r.connected_at,
    lastUsedAt: r.last_used_at,
    lastSyncError: r.last_sync_error,
  };
}
