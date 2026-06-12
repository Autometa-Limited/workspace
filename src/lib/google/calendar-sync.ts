/**
 * Google Calendar event sync — push a workspace database row to the
 * connected user's Google Calendar. One-way (workspace → Google).
 *
 * Idempotent: the mapping table (google_calendar_events) bridges
 * a row_id to its existing Google event id, so re-runs PATCH the
 * existing event instead of creating a duplicate.
 *
 * Reminders: we set `useDefault: true` so events inherit whatever
 * notification settings the user has configured on their Google
 * Calendar — pop-up alerts, email reminders, mobile push — without
 * us prescribing a one-size policy.
 *
 * NOT in scope here (lives in mutation hooks, Phase 4):
 *  - automatic firing on row create/update/delete
 *  - cross-user fan-out (when multiple connected users share a DB)
 */

import { createAdminClient } from "@/lib/supabase/server";
import { parseDateValue } from "@/lib/utils/date-property";
import { getAccessTokenForPerson } from "./oauth";

const CAL_API = "https://www.googleapis.com/calendar/v3";

/**
 * Translate a caller-supplied id to the canonical workspace_databases.id.
 * UI components hand us workspace_pages.id (the legacy database identifier),
 * but database_rows / the post-Phase 4 *.workspace_database_id columns are
 * keyed on workspace_databases.id. Try direct match first; fall back to
 * page-id lookup. Returns null when neither resolves.
 */
async function resolveDatabaseId(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  input: string,
): Promise<string | null> {
  const { data: direct } = await supabase
    .from("workspace_databases")
    .select("id")
    .eq("id", input)
    .maybeSingle();
  if (direct?.id) return direct.id as string;
  const { data: byPage } = await supabase
    .from("workspace_databases")
    .select("id")
    .eq("page_id", input)
    .maybeSingle();
  return (byPage?.id as string) ?? null;
}

interface RowSnapshot {
  id: string;
  database_id: string;
  org_id: string;
  title: string;
  properties: Record<string, unknown>;
}

interface DateColumn {
  id: string;
  options: Record<string, unknown> | null;
}

interface GoogleEventBody {
  summary: string;
  description?: string;
  start: { date: string } | { dateTime: string; timeZone?: string };
  end: { date: string } | { dateTime: string; timeZone?: string };
  reminders?: { useDefault: boolean };
  source?: { title: string; url: string };
}

/**
 * Build the Google Calendar event payload from a row + its date
 * property. Returns null when the row doesn't have a usable date
 * (no value, parse fail, etc.) — the caller should skip syncing
 * (or delete the existing event if the date was just cleared).
 */
function buildEventBody(
  row: RowSnapshot,
  dateProp: DateColumn,
  pageUrl: string | null,
): GoogleEventBody | null {
  const parsed = parseDateValue(row.properties?.[dateProp.id]);
  if (!parsed) return null;

  const opts = (dateProp.options ?? {}) as {
    include_time?: boolean;
    timezone?: string;
  };
  const includeTime = parsed.include_time ?? !!opts.include_time;
  const tz = parsed.timezone ?? opts.timezone ?? undefined;

  const summary = row.title?.trim() || "Untitled";

  // Google Calendar requires both start AND end. All-day events use
  // { date: "YYYY-MM-DD" }; timed events use { dateTime: ISO }.
  let start: GoogleEventBody["start"];
  let end: GoogleEventBody["end"];

  if (includeTime) {
    const startDate = new Date(parsed.start);
    const endIso = parsed.end ?? null;
    const endDate = endIso ? new Date(endIso) : null;
    // No end date specified: default 30-minute event.
    const effectiveEnd =
      endDate && !isNaN(endDate.getTime())
        ? endDate
        : new Date(startDate.getTime() + 30 * 60_000);
    start = {
      dateTime: startDate.toISOString(),
      ...(tz ? { timeZone: tz } : {}),
    };
    end = {
      dateTime: effectiveEnd.toISOString(),
      ...(tz ? { timeZone: tz } : {}),
    };
  } else {
    // All-day. Google's all-day end is EXCLUSIVE (Jan 5 → Jan 6
    // means "all of Jan 5"). For a single-day event with no end
    // set we add one day to the start.
    const startKey = parsed.start.slice(0, 10);
    let endKey: string;
    if (parsed.end) {
      const d = new Date(parsed.end);
      // Add one day so the inclusive end the user picked becomes
      // Google's exclusive end.
      d.setDate(d.getDate() + 1);
      endKey = d.toISOString().slice(0, 10);
    } else {
      const d = new Date(`${startKey}T00:00:00Z`);
      d.setDate(d.getDate() + 1);
      endKey = d.toISOString().slice(0, 10);
    }
    start = { date: startKey };
    end = { date: endKey };
  }

  const body: GoogleEventBody = {
    summary,
    start,
    end,
    reminders: { useDefault: true },
  };
  if (pageUrl) {
    body.description = `Synced from Autometa Workspace\n${pageUrl}`;
    body.source = { title: "Workspace", url: pageUrl };
  }
  return body;
}

interface PushOptions {
  rowId: string;
  personId: string;
  origin: string;
}

interface PushResult {
  ok: boolean;
  reason?: string;
  eventId?: string;
}

/**
 * Push (create or update) a single row's Google Calendar event for a
 * specific person. Looks up the mapping table; PATCH if mapped,
 * INSERT otherwise. Updates the mapping on success.
 */
export async function pushRowToGoogleCalendar(
  opts: PushOptions,
): Promise<PushResult> {
  const supabase = await createAdminClient();

  const { data: rowRow, error: rowErr } = await supabase
    .from("database_rows")
    .select("id, database_id, org_id, title, properties")
    .eq("id", opts.rowId)
    .maybeSingle();
  if (rowErr || !rowRow) {
    return { ok: false, reason: "row_not_found" };
  }
  const row = rowRow as RowSnapshot;

  // Find the parent database's date property. We default to the
  // first date column — same convention the calendar view uses.
  // If a calendar view exists with an explicit dateProperty, prefer
  // that (so the sync targets the same column the UI is showing).
  // database_rows.database_id holds the canonical workspace_databases.id
  // post-Phase 4, so query views/properties via the parallel
  // workspace_database_id column (legacy database_id still holds the
  // workspace_pages.id and would miss).
  const { data: views } = await supabase
    .from("database_views")
    .select("type, config")
    .eq("workspace_database_id", row.database_id);
  let explicitDateRef: string | null = null;
  if (views) {
    for (const v of views as Array<{
      type: string;
      config: Record<string, unknown>;
    }>) {
      if (v.type === "calendar") {
        const ref =
          (v.config?.dateProperty as string | undefined) ??
          (v.config?.date_property as string | undefined);
        if (ref) {
          explicitDateRef = ref;
          break;
        }
      }
    }
  }

  const { data: props } = await supabase
    .from("database_properties")
    .select("id, name, type, options")
    .eq("workspace_database_id", row.database_id);
  if (!props) return { ok: false, reason: "no_properties" };
  const propsList = props as Array<{
    id: string;
    name: string;
    type: string;
    options: Record<string, unknown> | null;
  }>;
  const dateProp =
    (explicitDateRef &&
      (propsList.find((p) => p.id === explicitDateRef) ||
        propsList.find((p) => p.name === explicitDateRef))) ||
    propsList.find((p) => p.type === "date");
  if (!dateProp) return { ok: false, reason: "no_date_property" };

  // Workspace page URL for the description — best-effort lookup of
  // the org slug for a clickable backlink.
  const { data: orgRow } = await supabase
    .from("organizations")
    .select("slug")
    .eq("id", row.org_id)
    .maybeSingle();
  const orgSlug = (orgRow as { slug: string } | null)?.slug ?? "";
  const pageUrl = orgSlug
    ? `https://v2okr.vercel.app/org/${orgSlug}/workspace/${row.id}`
    : null;

  const body = buildEventBody(row, dateProp, pageUrl);
  if (!body) {
    // Row has no date — if it had a previous event mapping, delete
    // the orphan from Google so the user's calendar stays clean.
    await deleteRowFromGoogleCalendar({
      rowId: opts.rowId,
      personId: opts.personId,
      origin: opts.origin,
    });
    return { ok: true, reason: "no_date_value" };
  }

  const token = await getAccessTokenForPerson(opts.personId, opts.origin);
  if (!token) return { ok: false, reason: "not_connected" };

  // Existing event for this row?
  const { data: mapping } = await supabase
    .from("google_calendar_events")
    .select("google_event_id, calendar_id")
    .eq("row_id", opts.rowId)
    .eq("person_id", opts.personId)
    .maybeSingle();

  const calendarId = (mapping as { calendar_id?: string } | null)?.calendar_id ?? token.calendarId;
  const existingEventId =
    (mapping as { google_event_id?: string } | null)?.google_event_id ?? null;

  const url = existingEventId
    ? `${CAL_API}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(existingEventId)}`
    : `${CAL_API}/calendars/${encodeURIComponent(calendarId)}/events`;

  const res = await fetch(url, {
    method: existingEventId ? "PATCH" : "POST",
    headers: {
      Authorization: `Bearer ${token.accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    return { ok: false, reason: `google_${res.status}:${text.slice(0, 120)}` };
  }

  const created = (await res.json()) as { id?: string };
  const eventId = created.id ?? existingEventId;
  if (!eventId) return { ok: false, reason: "no_event_id_in_response" };

  await supabase
    .from("google_calendar_events")
    .upsert({
      row_id: opts.rowId,
      person_id: opts.personId,
      org_id: row.org_id,
      google_event_id: eventId,
      calendar_id: calendarId,
      last_synced_at: new Date().toISOString(),
    });

  return { ok: true, eventId };
}

interface DeleteOptions {
  rowId: string;
  personId: string;
  origin: string;
}

/**
 * Remove a row's Google Calendar event. Idempotent — no-op when
 * the mapping doesn't exist. Used by Phase 4's delete-row hook
 * AND by pushRowToGoogleCalendar when a row's date is cleared.
 */
export async function deleteRowFromGoogleCalendar(
  opts: DeleteOptions,
): Promise<{ ok: boolean; reason?: string }> {
  const supabase = await createAdminClient();
  const { data: mapping } = await supabase
    .from("google_calendar_events")
    .select("google_event_id, calendar_id")
    .eq("row_id", opts.rowId)
    .eq("person_id", opts.personId)
    .maybeSingle();
  if (!mapping) return { ok: true, reason: "no_mapping" };

  const m = mapping as { google_event_id: string; calendar_id: string };
  const token = await getAccessTokenForPerson(opts.personId, opts.origin);
  if (!token) return { ok: false, reason: "not_connected" };

  const res = await fetch(
    `${CAL_API}/calendars/${encodeURIComponent(m.calendar_id)}/events/${encodeURIComponent(m.google_event_id)}`,
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token.accessToken}` },
    },
  );

  // 410 = already deleted; treat as success.
  if (!res.ok && res.status !== 410 && res.status !== 404) {
    const text = await res.text().catch(() => "");
    return { ok: false, reason: `google_${res.status}:${text.slice(0, 120)}` };
  }

  await supabase
    .from("google_calendar_events")
    .delete()
    .eq("row_id", opts.rowId)
    .eq("person_id", opts.personId);

  return { ok: true };
}

interface BulkSyncResult {
  ok: boolean;
  pushed: number;
  failed: number;
  skipped: number;
  errors: string[];
  calendarId?: string;
  googleEmail?: string | null;
}

/**
 * Bulk-push every row of a database with a valid date value to the
 * connected user's Google Calendar. Used by the "Manage in
 * Calendar" button as the on-demand "sync now" gesture.
 *
 * Sequential rather than parallel so we don't hammer Google's rate
 * limit (Calendar API allows ~500 writes/100s per user; a typical
 * sync stays well under that, but a Promise.all over hundreds of
 * rows could trip the throttle).
 */
export async function syncDatabaseToGoogleCalendar(opts: {
  databaseId: string;
  personId: string;
  origin: string;
}): Promise<BulkSyncResult> {
  const supabase = await createAdminClient();

  // Callers pass the legacy workspace_pages.id (that's what the
  // DatabaseCalendarView component has on hand). database_rows are
  // keyed by the canonical workspace_databases.id post-Phase 4, so
  // resolve via the page → database mapping before querying. If the
  // caller already passed a workspace_databases.id, the direct lookup
  // on that table picks it up.
  const dbId = await resolveDatabaseId(supabase, opts.databaseId);
  if (!dbId) {
    return {
      ok: false,
      pushed: 0,
      failed: 0,
      skipped: 0,
      errors: ["database_not_found"],
    };
  }

  const { data: rows } = await supabase
    .from("database_rows")
    .select("id")
    .eq("database_id", dbId)
    .eq("is_archived", false);

  if (!rows) {
    return { ok: false, pushed: 0, failed: 0, skipped: 0, errors: ["no_rows_query"] };
  }

  // Resolve user's connected calendar so the success result can
  // hand back the email — the UI uses it to open
  // calendar.google.com on the right Google account.
  const { data: tokenRow } = await supabase
    .from("google_calendar_tokens")
    .select("google_email, calendar_id")
    .eq("person_id", opts.personId)
    .maybeSingle();
  const tokenMeta = tokenRow as {
    google_email: string | null;
    calendar_id: string;
  } | null;

  let pushed = 0;
  let failed = 0;
  let skipped = 0;
  const errors: string[] = [];

  for (const r of rows as Array<{ id: string }>) {
    const res = await pushRowToGoogleCalendar({
      rowId: r.id,
      personId: opts.personId,
      origin: opts.origin,
    });
    if (res.ok) {
      if (res.reason === "no_date_value") {
        skipped++;
      } else {
        pushed++;
      }
    } else {
      failed++;
      if (errors.length < 5 && res.reason) errors.push(res.reason);
    }
  }

  return {
    ok: failed === 0,
    pushed,
    failed,
    skipped,
    errors,
    calendarId: tokenMeta?.calendar_id ?? "primary",
    googleEmail: tokenMeta?.google_email ?? null,
  };
}
