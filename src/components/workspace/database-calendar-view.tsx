"use client";

/**
 * Notion-style calendar view for a database. Rebuilt 2026-05-17 to
 * match the screenshot reference + ship a "Manage in Calendar"
 * button that links to Google Calendar.
 *
 * Single source of truth for calendar UI — used both as a top-level
 * database view AND as the rendering layer inside linked-view
 * blocks. We deliberately do NOT branch behavior by surface (page
 * vs embed) — same component, same look, every time.
 *
 * Value parsing routes through parseDateValue so the Batch F date-
 * object shape ({ start, end?, include_time?, timezone? }) renders
 * alongside legacy string values.
 *
 * Colored sub-pill: auto-detect the first select / status property
 * on the database and use its option color for the chip's accent
 * stripe — matches the Notion screenshot's two-tone styling.
 */

import { useState, useMemo, useTransition, useEffect } from "react";
import { useRouter } from "next/navigation";
import type {
  WorkspacePage,
  DatabaseProperty,
  DatabaseView,
} from "@/lib/actions/workspace";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { workspacePageHref } from "@/lib/utils/page-slug";
import { CaretLeft as ChevronLeft } from "@phosphor-icons/react/dist/csr/CaretLeft";
import { CaretRight as ChevronRight } from "@phosphor-icons/react/dist/csr/CaretRight";
import { ArrowSquareOut } from "@phosphor-icons/react/dist/csr/ArrowSquareOut";
import { Plus } from "@phosphor-icons/react/dist/csr/Plus";
import { CircleNotch as Spinner } from "@phosphor-icons/react/dist/csr/CircleNotch";
import { parseDateValue, fromInputs } from "@/lib/utils/date-property";
import {
  parsePropertyOptions,
  getStatusBadgeColor,
} from "./property-utils";
import {
  syncDatabaseToMyGoogleCalendar,
  getMyGoogleCalendarStatus,
} from "@/lib/actions/google-calendar";
import {
  createDatabaseProperty,
  createDatabaseRow,
} from "@/lib/actions/workspace";

interface DatabaseCalendarViewProps {
  properties: DatabaseProperty[];
  rows: WorkspacePage[];
  values: Record<string, Record<string, unknown>>;
  view: DatabaseView;
  orgSlug: string;
  // Optional — only present when the calendar is being rendered for
  // a real workspace database (not a stub / preview). When set, the
  // "Manage in Calendar" button can trigger a sync; when absent,
  // the button falls back to opening Google Calendar generically.
  databaseId?: string;
}

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function getMonthDays(year: number, month: number) {
  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);
  const startDow = firstDay.getDay();
  const daysInMonth = lastDay.getDate();

  const days: { date: Date; isCurrentMonth: boolean }[] = [];

  // Previous month padding
  for (let i = startDow - 1; i >= 0; i--) {
    const d = new Date(year, month, -i);
    days.push({ date: d, isCurrentMonth: false });
  }

  // Current month
  for (let i = 1; i <= daysInMonth; i++) {
    days.push({ date: new Date(year, month, i), isCurrentMonth: true });
  }

  // Next month padding to fill grid
  const remaining = 7 - (days.length % 7);
  if (remaining < 7) {
    for (let i = 1; i <= remaining; i++) {
      days.push({ date: new Date(year, month + 1, i), isCurrentMonth: false });
    }
  }

  return days;
}

function formatDateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function DatabaseCalendarView({
  properties,
  rows,
  values,
  view,
  orgSlug,
  databaseId,
}: DatabaseCalendarViewProps) {
  const router = useRouter();
  const today = new Date();
  const [currentMonth, setCurrentMonth] = useState(today.getMonth());
  const [currentYear, setCurrentYear] = useState(today.getFullYear());
  const [syncing, startSyncTransition] = useTransition();
  const [syncMsg, setSyncMsg] = useState<string | null>(null);
  const [addingDate, startAddDate] = useTransition();
  const [addingEvent, startAddEvent] = useTransition();
  // Date key (YYYY-MM-DD) of the cell whose "+" is mid-create, so we
  // can show a spinner on just that day instead of the whole grid.
  const [creatingKey, setCreatingKey] = useState<string | null>(null);
  // Whether the current user has a connected Google Calendar. null =
  // still checking on mount; false = not connected (show Connect);
  // true = connected (show Manage in Calendar).
  const [connected, setConnected] = useState<boolean | null>(null);

  // Resolve connection status on mount so the toolbar shows the right
  // primary action. Best-effort — on failure we assume not-connected
  // and surface the Connect button.
  useEffect(() => {
    let cancelled = false;
    getMyGoogleCalendarStatus()
      .then((s) => {
        if (!cancelled) setConnected(!!s?.connected);
      })
      .catch(() => {
        if (!cancelled) setConnected(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Just returned from a successful Google connect — the callback appends
  // ?google_calendar=connected. Auto-push this database's events so events
  // appear right after consent without a second "Manage in Calendar" click.
  useEffect(() => {
    if (typeof window === "undefined" || !databaseId) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("google_calendar") !== "connected") return;
    // Strip the flag so a refresh doesn't re-trigger the sync.
    params.delete("google_calendar");
    const qs = params.toString();
    window.history.replaceState(
      null,
      "",
      window.location.pathname + (qs ? `?${qs}` : ""),
    );
    setConnected(true);
    setSyncMsg("Syncing to Google Calendar…");
    startSyncTransition(async () => {
      try {
        const res = await syncDatabaseToMyGoogleCalendar(databaseId);
        const parts: string[] = [];
        if (res.pushed) parts.push(`${res.pushed} synced`);
        if (res.skipped) parts.push(`${res.skipped} no-date`);
        if (res.failed) parts.push(`${res.failed} failed`);
        setSyncMsg(parts.join(" · ") || "Up to date");
      } catch {
        setSyncMsg(null);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [databaseId]);

  // Not connected → send the user through Google's consent screen.
  // Full navigation (not a new tab) so the OAuth round-trip returns to
  // the page they started from via the carried returnTo path.
  const handleConnect = () => {
    const returnTo =
      typeof window !== "undefined"
        ? window.location.pathname + window.location.search
        : "/workspace";
    window.location.href = `/api/auth/google-calendar/start?returnTo=${encodeURIComponent(returnTo)}`;
  };

  // No date property yet → create one so the calendar (and its Google
  // Calendar sync) becomes usable, instead of leaving a dead-end message.
  const handleAddDateProperty = () => {
    if (!databaseId) return;
    startAddDate(async () => {
      await createDatabaseProperty(databaseId, { name: "Date", type: "date" });
      router.refresh();
    });
  };

  // Click the day-cell "+" → create a new row (event/ticket) dated to
  // that day, then open it so the user can fill in the details. Reuses
  // createDatabaseRow with an initial value for the date property — the
  // same path the board view uses to create a row pre-set to a column.
  // We await the insert (which uses the pre-allocated id) BEFORE
  // navigating, so the row exists when the detail page loads and we
  // avoid the getWorkspacePage retry loop that an optimistic nav hits.
  const handleAddEventOnDay = (date: Date) => {
    if (!databaseId || !dateProp || addingEvent) return;
    const key = formatDateKey(date);
    // Store the same local Y-M-D the grid keys on, as a UTC-midnight ISO
    // string (the shape the date picker writes via fromInputs) so the new
    // row groups back onto the day that was clicked.
    const iso = fromInputs(key, null);
    const newId = crypto.randomUUID();
    setCreatingKey(key);
    startAddEvent(async () => {
      try {
        const row = await createDatabaseRow(
          databaseId,
          "",
          [{ propertyId: dateProp.id, value: iso }],
          newId,
        );
        if (row) {
          router.push(workspacePageHref(orgSlug, row));
        } else {
          setCreatingKey(null);
        }
      } catch {
        setCreatingKey(null);
      }
    });
  };

  const handleManageInCalendar = () => {
    setSyncMsg(null);
    // Primary intent is "open my calendar" — do it directly and immediately
    // (synchronously, so the browser treats it as a user-gesture popup and
    // doesn't block it). No connect-first nag, no settings redirect.
    window.open(
      "https://calendar.google.com/calendar/u/0/r",
      "_blank",
      "noopener,noreferrer",
    );
    // If this database is connected to Google, also push its events in the
    // background (best-effort). Failures are silent — the calendar is already
    // open, and Google OAuth may not be configured yet.
    if (!databaseId) return;
    startSyncTransition(async () => {
      try {
        const res = await syncDatabaseToMyGoogleCalendar(databaseId);
        if (res.connected) {
          const parts: string[] = [];
          if (res.pushed) parts.push(`${res.pushed} synced`);
          if (res.skipped) parts.push(`${res.skipped} no-date`);
          if (res.failed) parts.push(`${res.failed} failed`);
          setSyncMsg(parts.join(" · ") || "Up to date");
        }
      } catch {
        /* best-effort; the calendar already opened */
      }
    });
  };

  // Date property — config may store id (preferred, rename-safe) or
  // legacy name. Final fallback: first date column on the DB.
  const config = view.config as Record<string, string>;
  const datePropRef = config.dateProperty || config.date_property;
  const dateProp =
    properties.find((p) => p.id === datePropRef) ||
    properties.find((p) => p.name === datePropRef) ||
    properties.find((p) => p.type === "date");

  // Category property for the colored sub-pill. First select / status
  // we find. If config explicitly names a categoryProperty we honour
  // that (id-first then name).
  const categoryRef =
    (config.categoryProperty as string | undefined) ||
    (config.category_property as string | undefined);
  const categoryProp =
    (categoryRef &&
      (properties.find((p) => p.id === categoryRef) ||
        properties.find((p) => p.name === categoryRef))) ||
    properties.find((p) => p.type === "select" || p.type === "status");

  const titleProp = properties.find((p) => p.type === "title");

  // Group rows by date key. parseDateValue handles both shapes.
  const { dateMap, noDateCount } = useMemo(() => {
    const map: Record<string, WorkspacePage[]> = {};
    let noDate = 0;

    for (const row of rows) {
      if (!dateProp) {
        noDate++;
        continue;
      }
      const rowValues = values[row.id] || {};
      const parsed = parseDateValue(rowValues[dateProp.id]);
      if (!parsed) {
        noDate++;
        continue;
      }
      const d = new Date(parsed.start);
      if (isNaN(d.getTime())) {
        noDate++;
        continue;
      }
      const key = formatDateKey(d);
      if (!map[key]) map[key] = [];
      map[key].push(row);
    }

    return { dateMap: map, noDateCount: noDate };
  }, [rows, values, dateProp]);

  const days = useMemo(
    () => getMonthDays(currentYear, currentMonth),
    [currentYear, currentMonth],
  );

  const monthName = new Date(currentYear, currentMonth).toLocaleDateString(
    "en-US",
    { month: "long", year: "numeric" },
  );

  const goToToday = () => {
    setCurrentMonth(today.getMonth());
    setCurrentYear(today.getFullYear());
  };

  const prevMonth = () => {
    if (currentMonth === 0) {
      setCurrentMonth(11);
      setCurrentYear(currentYear - 1);
    } else {
      setCurrentMonth(currentMonth - 1);
    }
  };

  const nextMonth = () => {
    if (currentMonth === 11) {
      setCurrentMonth(0);
      setCurrentYear(currentYear + 1);
    } else {
      setCurrentMonth(currentMonth + 1);
    }
  };

  const todayKey = formatDateKey(today);

  // Build the title-to-value resolver. Rows may have row.title set
  // OR the title-prop value populated, prefer the cached row.title.
  const getRowTitle = (row: WorkspacePage): string => {
    if (row.title && row.title.trim()) return row.title;
    if (titleProp) {
      const rowValues = values[row.id] || {};
      const v = rowValues[titleProp.id];
      if (typeof v === "string" && v.trim()) return v;
    }
    return "Untitled";
  };

  // Resolve the category option value (and its color) for a row.
  // Returns null when the row has no value for the category property
  // or the property isn't a select / status type.
  const getRowCategory = (
    row: WorkspacePage,
  ): { label: string; color: string } | null => {
    if (!categoryProp) return null;
    const rowValues = values[row.id] || {};
    const raw = rowValues[categoryProp.id];
    if (raw === null || raw === undefined || raw === "") return null;
    const label = String(raw);
    const opts = parsePropertyOptions(categoryProp);
    const opt = opts.find((o) => o.label === label);
    return { label, color: opt?.color ?? "default" };
  };

  if (!dateProp) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 p-10 text-center">
        <p className="text-sm text-muted-foreground">
          A calendar needs a date property to place events on the grid.
        </p>
        {databaseId && (
          <Button
            variant="outline"
            size="sm"
            onClick={handleAddDateProperty}
            disabled={addingDate}
          >
            {addingDate ? "Adding…" : "+ Add date property"}
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      {/* Toolbar — Notion-style: month on left, action cluster on right */}
      <div className="flex items-center justify-between px-4 py-3 gap-3">
        <div className="flex items-center gap-3">
          <h2 className="text-sm font-medium">{monthName}</h2>
          {noDateCount > 0 && (
            <span className="text-xs text-muted-foreground">
              No date ({noDateCount})
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          {/* Primary Google Calendar action. When the user hasn't
              connected yet we send them through Google's consent
              screen ("Connect Google Calendar", full navigation).
              Once connected we show "Manage in Calendar" which pushes
              this DB's events to their calendar and opens it on the
              correct Google account. Plain buttons only — kept
              embed-safe (no Radix dropdown). */}
          {syncMsg && (
            <span className="text-[11px] text-muted-foreground mr-1">
              {syncMsg}
            </span>
          )}
          {connected === false ? (
            <Button
              variant="outline"
              size="sm"
              className="h-7 text-xs gap-1.5"
              onClick={handleConnect}
              title="Connect your Google account to sync this database's events"
            >
              <ArrowSquareOut className="h-3.5 w-3.5" />
              Connect Google Calendar
            </Button>
          ) : (
            <Button
              variant="outline"
              size="sm"
              className="h-7 text-xs gap-1.5"
              onClick={handleManageInCalendar}
              disabled={syncing || connected === null}
              title="Sync this database's events to your Google Calendar and open it"
            >
              {syncing ? (
                <Spinner className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ArrowSquareOut className="h-3.5 w-3.5" />
              )}
              {syncing ? "Syncing…" : "Manage in Calendar"}
            </Button>
          )}
          <div className="w-px h-5 bg-border/60 mx-1" />
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={prevMonth}
            title="Previous month"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 text-xs"
            onClick={goToToday}
          >
            Today
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={nextMonth}
            title="Next month"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Day headers */}
      <div className="grid grid-cols-7 border-b border-border/60">
        {DAY_NAMES.map((day) => (
          <div
            key={day}
            className="px-1 sm:px-2 py-1.5 text-[11px] sm:text-xs font-medium text-muted-foreground text-center"
          >
            <span className="sm:hidden">{day.charAt(0)}</span>
            <span className="hidden sm:inline">{day}</span>
          </div>
        ))}
      </div>

      {/* Calendar grid */}
      <div className="flex-1 grid grid-cols-7 auto-rows-fr">
        {days.map((day, i) => {
          const key = formatDateKey(day.date);
          const isToday = key === todayKey;
          const items = dateMap[key] || [];

          return (
            <div
              key={i}
              className={cn(
                "group/cell relative border-b border-r border-border/40 p-1 min-h-[80px] sm:min-h-[110px] overflow-hidden",
                !day.isCurrentMonth && "bg-muted/20",
                i % 7 === 0 && "border-l",
              )}
            >
              {/* Hover "+" affordance — creates a new row (event/
                  ticket) dated to this day and opens it. Sits in the
                  middle of the cell so it's discoverable but doesn't
                  compete with content. Only meaningful on a real DB
                  (databaseId present); preview stubs leave it inert. */}
              {databaseId && (
                <button
                  type="button"
                  className="absolute inset-x-0 top-1/2 -translate-y-1/2 mx-auto h-6 w-6 rounded bg-muted/80 border border-border text-muted-foreground opacity-0 group-hover/cell:opacity-100 transition-opacity hidden sm:flex items-center justify-center cursor-pointer hover:text-foreground hover:bg-muted disabled:opacity-100 disabled:cursor-wait"
                  style={{ marginInline: "auto" }}
                  title="Add an event on this day"
                  disabled={addingEvent}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleAddEventOnDay(day.date);
                  }}
                >
                  {creatingKey === key && addingEvent ? (
                    <Spinner className="h-3 w-3 animate-spin" />
                  ) : (
                    <Plus className="h-3 w-3" />
                  )}
                </button>
              )}

              {/* Date number — first day of the month also shows "May 1" style */}
              <div className="flex justify-end px-1 mb-1">
                <span
                  className={cn(
                    "text-xs tabular-nums",
                    !day.isCurrentMonth && "text-muted-foreground/40",
                    day.isCurrentMonth && "text-muted-foreground",
                    isToday &&
                      "bg-primary text-primary-foreground rounded-full w-5 h-5 flex items-center justify-center text-[11px]",
                  )}
                >
                  {day.date.getDate() === 1 && day.isCurrentMonth
                    ? day.date.toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                      })
                    : day.date.getDate()}
                </span>
              </div>

              {/* Event chips — two-tone: outer card + colored
                  sub-pill for the category. */}
              <div className="space-y-1 relative">
                {items.slice(0, 3).map((item) => {
                  const title = getRowTitle(item);
                  const cat = getRowCategory(item);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() =>
                        router.push(workspacePageHref(orgSlug, item))
                      }
                      className={cn(
                        "w-full text-left rounded border border-border/60 bg-muted/40 hover:bg-muted/70 transition-colors px-1.5 py-1 space-y-0.5 overflow-hidden",
                      )}
                    >
                      <div className="text-[11px] font-medium truncate">
                        {title}
                      </div>
                      {cat && (
                        <div
                          className={cn(
                            "text-[10px] inline-block px-1.5 py-px rounded-sm max-w-full truncate border",
                            getStatusBadgeColor(cat.color),
                          )}
                        >
                          {cat.label}
                        </div>
                      )}
                    </button>
                  );
                })}
                {items.length > 3 && (
                  <span className="text-[10px] text-muted-foreground px-1 block">
                    +{items.length - 3} more
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
