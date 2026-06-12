"use server";

/**
 * Google Calendar integration server actions.
 *
 * Phase 2: connection status + disconnect.
 * Phase 3: on-demand bulk sync triggered from the "Manage in
 *          Calendar" button + the open-correct-account helper.
 */

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/data/common";
import { createAdminClient } from "@/lib/supabase/server";
import { getGoogleConnectionStatus } from "@/lib/google/oauth";
import { syncDatabaseToGoogleCalendar } from "@/lib/google/calendar-sync";

export type GoogleCalendarStatus = Awaited<
  ReturnType<typeof getGoogleConnectionStatus>
>;

export async function getMyGoogleCalendarStatus(): Promise<GoogleCalendarStatus> {
  const user = await getCurrentUser();
  if (!user) return null;
  return getGoogleConnectionStatus(user.id);
}

/**
 * Forget the user's tokens locally. Doesn't revoke the grant on the
 * Google side — the user can do that from their Google account page
 * if they want a clean break. Our row-event mapping rows for this
 * user are also wiped so a future reconnect starts fresh.
 */
export async function disconnectGoogleCalendar(): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user) return false;
  const supabase = await createAdminClient();
  await supabase
    .from("google_calendar_events")
    .delete()
    .eq("person_id", user.id);
  const { error } = await supabase
    .from("google_calendar_tokens")
    .delete()
    .eq("person_id", user.id);
  if (error) {
    console.error("[disconnectGoogleCalendar] failed", error);
    return false;
  }
  revalidatePath("/org/[orgSlug]/settings/integrations", "page");
  return true;
}

/**
 * Server action wrapper for the "Manage in Calendar" button. Pushes
 * every row of the database to the user's Google Calendar (create
 * or update via the row → event mapping), then returns the
 * connected Google email + a deep link to calendar.google.com that
 * uses the right account.
 *
 * Returns { ok: false, connected: false } when the user hasn't
 * connected — the UI uses this to send them to Settings instead.
 */
export async function syncDatabaseToMyGoogleCalendar(
  databaseId: string,
): Promise<{
  ok: boolean;
  connected: boolean;
  pushed?: number;
  failed?: number;
  skipped?: number;
  errors?: string[];
  calendarUrl?: string;
  reason?: string;
}> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, connected: false, reason: "not_signed_in" };

  const status = await getGoogleConnectionStatus(user.id);
  if (!status?.connected) return { ok: false, connected: false };

  // Derive request origin so the access-token refresh path can
  // rebuild a matching OAuth2Client. headers() works in server
  // actions on Next 15+.
  const h = await headers();
  const origin =
    h.get("origin") ||
    (h.get("host") ? `https://${h.get("host")}` : "https://v2okr.vercel.app");

  const res = await syncDatabaseToGoogleCalendar({
    databaseId,
    personId: user.id,
    origin,
  });

  // Open Google Calendar on the right account. authuser=<email>
  // routes Google's multi-account chooser correctly so the user
  // sees the calendar they just synced to.
  const email = res.googleEmail ?? status.email ?? "";
  const calendarUrl = email
    ? `https://calendar.google.com/calendar/u/0/r?authuser=${encodeURIComponent(email)}`
    : "https://calendar.google.com/calendar/u/0/r";

  return {
    ok: res.ok,
    connected: true,
    pushed: res.pushed,
    failed: res.failed,
    skipped: res.skipped,
    errors: res.errors,
    calendarUrl,
  };
}
