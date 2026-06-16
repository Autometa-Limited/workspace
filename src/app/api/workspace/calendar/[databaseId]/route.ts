import { createAdminClient } from "@/lib/supabase/server";

// Public iCalendar (.ics) feed for a workspace database. Subscribe to it in
// Google Calendar (Other calendars → From URL) and the database's dated rows
// show up as all-day events. Read-only; Google re-polls the feed periodically.
//
// Direct admin reads (no server actions) keep this off the cache-tag /
// updateTag machinery that isn't allowed in route handlers.

export const dynamic = "force-dynamic";

interface PropRow {
  id: string;
  name: string;
  type: string;
}
interface DbRow {
  id: string;
  title: string | null;
  properties: Record<string, unknown> | null;
}

/** Escape a value for an iCalendar text field (RFC 5545). */
function ics(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

/** ISO / date string → "YYYYMMDD" for an all-day DTSTART, or null. */
function toIcsDate(value: unknown): string | null {
  if (typeof value !== "string" || !value) return null;
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  return `${m[1]}${m[2]}${m[3]}`;
}

/** Compact UTC timestamp for DTSTAMP. */
function stamp(d: Date): string {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ databaseId: string }> },
) {
  const { databaseId } = await params;
  const admin = await createAdminClient();

  const { data: page } = await admin
    .from("workspace_pages")
    .select("id, title")
    .eq("id", databaseId)
    .eq("page_type", "database")
    .maybeSingle();
  if (!page) return new Response("Database not found", { status: 404 });

  const { data: db } = await admin
    .from("workspace_databases")
    .select("id")
    .eq("page_id", databaseId)
    .maybeSingle();
  if (!db) return new Response("Database not found", { status: 404 });

  const [{ data: props }, { data: rows }] = await Promise.all([
    admin
      .from("database_properties")
      .select("id, name, type")
      .eq("database_id", databaseId),
    admin
      .from("database_rows")
      .select("id, title, properties")
      .eq("database_id", (db as { id: string }).id)
      .eq("is_archived", false),
  ]);

  // Prefer a property literally named "Date"/"Due", else the first date column.
  const dateProps = ((props ?? []) as PropRow[]).filter((p) => p.type === "date");
  const dateProp =
    dateProps.find((p) => /^(date|due)$/i.test(p.name)) ?? dateProps[0] ?? null;

  const now = stamp(new Date());
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Autometa Workspace//Calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${ics((page as { title: string }).title || "Workspace database")}`,
  ];

  if (dateProp) {
    for (const row of (rows ?? []) as DbRow[]) {
      const date = toIcsDate(row.properties?.[dateProp.id]);
      if (!date) continue;
      lines.push(
        "BEGIN:VEVENT",
        `UID:${row.id}@autometa-workspace`,
        `DTSTAMP:${now}`,
        `DTSTART;VALUE=DATE:${date}`,
        `SUMMARY:${ics(row.title || "Untitled")}`,
        "END:VEVENT",
      );
    }
  }

  lines.push("END:VCALENDAR");
  // RFC 5545 wants CRLF line endings.
  const body = lines.join("\r\n") + "\r\n";

  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Cache-Control": "public, max-age=300",
    },
  });
}
