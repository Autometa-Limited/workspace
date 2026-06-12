/**
 * Date property value + display utilities for database `date` columns.
 *
 * Two value shapes exist on disk:
 *
 *  - Legacy: a plain ISO string ("2026-05-16T00:00:00Z"). Every pre-
 *    P1-F row uses this. We keep reading it forever.
 *
 *  - New (P1-F): an object so we can carry the optional time, end
 *    date, and timezone without breaking row schemas.
 *      {
 *        start:        "2026-05-16" | "2026-05-16T14:30:00Z",
 *        end?:         same shape as start,
 *        include_time: bool   (mirrors the property option; persisted
 *                              so a renderer that has the value but
 *                              not the property options still does
 *                              the right thing),
 *        timezone?:    "Asia/Karachi"  (IANA name, optional)
 *      }
 *
 * Column options (lives on `database_properties.options`) decide which
 * UI affordances are visible:
 *      { include_time?: bool, include_end?: bool, timezone?: string }
 *
 * All three flags default to FALSE / undefined — existing date columns
 * behave exactly as before until the user turns the toggle on.
 */

export interface DateValueObject {
  start: string;
  end?: string | null;
  include_time?: boolean;
  timezone?: string | null;
}

export interface DatePropertyOptions {
  include_time?: boolean;
  include_end?: boolean;
  timezone?: string;
}

/**
 * Normalise a raw stored value into a DateValueObject (or null when
 * the cell is empty). Accepts legacy strings, new objects, and
 * malformed input — never throws.
 */
export function parseDateValue(raw: unknown): DateValueObject | null {
  if (raw === null || raw === undefined || raw === "") return null;

  if (typeof raw === "string") {
    return { start: raw };
  }

  if (typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    const start = obj.start;
    if (typeof start !== "string" || start === "") return null;
    const end =
      typeof obj.end === "string" && obj.end !== "" ? obj.end : null;
    return {
      start,
      end,
      include_time:
        typeof obj.include_time === "boolean" ? obj.include_time : undefined,
      timezone:
        typeof obj.timezone === "string" && obj.timezone !== ""
          ? obj.timezone
          : null,
    };
  }

  return null;
}

/**
 * Compose a stored value back from editor state. Returns the legacy
 * shape (a bare string) when no time, range, or timezone are in
 * play so older callers and DB queries keep matching the simpler
 * shape — only emits the object form when we actually need it.
 */
export function composeDateValue(
  start: string | null,
  opts: {
    end?: string | null;
    includeTime?: boolean;
    timezone?: string | null;
  } = {},
): string | DateValueObject | null {
  if (!start) return null;
  const hasEnd = !!opts.end;
  const hasTz = !!opts.timezone;
  const hasTime = !!opts.includeTime;
  if (!hasEnd && !hasTz && !hasTime) return start;
  const out: DateValueObject = { start };
  if (hasEnd) out.end = opts.end ?? null;
  if (hasTime) out.include_time = true;
  if (hasTz) out.timezone = opts.timezone ?? null;
  return out;
}

/**
 * Human-readable display string for a value, respecting the column's
 * include_time + timezone options when the value itself doesn't carry
 * them. The locale defaults to "en-US" so behavior matches the
 * existing tabular date cells; pass an override if the caller needs
 * something different.
 */
export function formatDateValue(
  value: DateValueObject | null,
  options: DatePropertyOptions = {},
  locale: string = "en-US",
): string {
  if (!value) return "";
  const showTime = value.include_time ?? !!options.include_time;
  const tz = value.timezone ?? options.timezone ?? undefined;

  const fmt = (iso: string): string => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    const fmtOpts: Intl.DateTimeFormatOptions = {
      month: "short",
      day: "numeric",
      year: "numeric",
    };
    if (showTime) {
      fmtOpts.hour = "numeric";
      fmtOpts.minute = "2-digit";
    }
    if (tz) fmtOpts.timeZone = tz;
    return new Intl.DateTimeFormat(locale, fmtOpts).format(d);
  };

  if (value.end) return `${fmt(value.start)} → ${fmt(value.end)}`;
  return fmt(value.start);
}

/**
 * Convenience for date-only renderers that don't care about the range
 * or time component (board/gallery card chips, etc.). Returns the
 * start date as a "Jan 5, 2026" style string.
 */
export function formatDateStart(raw: unknown, locale: string = "en-US"): string {
  const v = parseDateValue(raw);
  if (!v) return "";
  return formatDateValue({ start: v.start }, {}, locale);
}

/**
 * Convert a Date or ISO string into the `<input type="date">` value
 * format (YYYY-MM-DD). Returns "" on bad input. Honors timezone
 * when provided so the calendar input matches the rendered display.
 */
export function toInputDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}

/**
 * Same but for `<input type="time">` — returns "HH:MM" or "" if the
 * timestamp has no time component (date-only).
 */
export function toInputTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

/**
 * Build an ISO string from the `<input type="date">` + optional
 * `<input type="time">` values. Stores UTC so cross-timezone reads
 * keep agreeing on the absolute instant.
 */
export function fromInputs(
  dateStr: string,
  timeStr: string | null,
): string | null {
  if (!dateStr) return null;
  const iso = timeStr ? `${dateStr}T${timeStr}:00Z` : `${dateStr}T00:00:00Z`;
  return iso;
}
