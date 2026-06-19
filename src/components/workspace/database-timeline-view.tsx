"use client";

import { useState, useMemo, useRef } from "react";
import { useRouter } from "next/navigation";
import type {
  WorkspacePage,
  DatabaseProperty,
  DatabaseView,
} from "@/lib/actions/workspace";
import { workspacePageHref } from "@/lib/utils/page-slug";
import { parseDateValue } from "@/lib/utils/date-property";
import { CaretLeft as ChevronLeft } from "@phosphor-icons/react/dist/csr/CaretLeft";
import { CaretRight as ChevronRight } from "@phosphor-icons/react/dist/csr/CaretRight";
import { RenderStoredIcon } from "./render-stored-icon";
import { FileText } from "@phosphor-icons/react/dist/csr/FileText";

interface DatabaseTimelineViewProps {
  properties: DatabaseProperty[];
  rows: WorkspacePage[];
  values: Record<string, Record<string, unknown>>;
  view: DatabaseView;
  orgSlug: string;
}

const DAY_WIDTH = 32; // px per day column
const ROW_HEIGHT = 36; // px per row
const LABEL_WIDTH = 200; // px for the left label column
const MONTHS = [
  "Jan","Feb","Mar","Apr","May","Jun",
  "Jul","Aug","Sep","Oct","Nov","Dec",
];

function daysInMonth(year: number, month: number) {
  return new Date(year, month + 1, 0).getDate();
}

function parseDate(val: unknown): Date | null {
  // parseDateValue normalises both the legacy string shape and the
  // Batch F object shape ({ start, end?, include_time?, timezone? })
  // — without it, time-or-range values silently fell out of the
  // timeline (String({start:...}) → "[object Object]" → NaN).
  const parsed = parseDateValue(val);
  if (!parsed) return null;
  const d = new Date(parsed.start);
  return isNaN(d.getTime()) ? null : d;
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function daysBetween(a: Date, b: Date): number {
  return Math.round((startOfDay(b).getTime() - startOfDay(a).getTime()) / 86400000);
}

// Evenly-spaced, pleasing bar colours (rotates per row index)
const BAR_COLORS = [
  "bg-blue-500",
  "bg-violet-500",
  "bg-emerald-500",
  "bg-amber-500",
  "bg-rose-500",
  "bg-cyan-500",
  "bg-pink-500",
  "bg-indigo-500",
];

// Cap how many row lanes render at once — a timeline with thousands of rows
// would otherwise put thousands of lanes in the DOM. Matches the table/list
// PAGE_SIZE pagination.
const PAGE_SIZE = 50;

export function DatabaseTimelineView({
  properties,
  rows,
  values,
  view,
  orgSlug,
}: DatabaseTimelineViewProps) {
  const router = useRouter();
  const scrollRef = useRef<HTMLDivElement>(null);

  // ── Config ─────────────────────────────────────────────────
  const config = (view.config ?? {}) as Record<string, unknown>;
  const startPropRef = config.startDate as string | undefined;
  const endPropRef   = config.endDate   as string | undefined;

  // Config may store a property id (preferred — survives renames)
  // or a legacy property name. Try id first, then name.
  const startProp = startPropRef
    ? properties.find(
        (p) => p.type === "date" && (p.id === startPropRef || p.name === startPropRef),
      )
    : properties.find((p) => p.type === "date");
  const endProp = endPropRef
    ? properties.find(
        (p) => p.type === "date" && (p.id === endPropRef || p.name === endPropRef),
      )
    : undefined;

  const titleProp = properties.find((p) => p.type === "title");

  // ── Visible window: current month ± 1 ──────────────────────
  const today = new Date();
  const [baseYear, setBaseYear]   = useState(today.getFullYear());
  const [baseMonth, setBaseMonth] = useState(today.getMonth());
  const [page, setPage] = useState(0);

  // 3-month window: baseMonth-1 → baseMonth+1
  const months = useMemo(() => {
    const result: { year: number; month: number; days: number }[] = [];
    for (let offset = -1; offset <= 1; offset++) {
      let m = baseMonth + offset;
      let y = baseYear;
      if (m < 0)  { m += 12; y--; }
      if (m > 11) { m -= 12; y++; }
      result.push({ year: y, month: m, days: daysInMonth(y, m) });
    }
    return result;
  }, [baseYear, baseMonth]);

  // First day of the visible window
  const windowStart = useMemo(
    () => new Date(months[0].year, months[0].month, 1),
    [months],
  );

  const totalDays = useMemo(
    () => months.reduce((s, m) => s + m.days, 0),
    [months],
  );

  // ── Compute bar positions ───────────────────────────────────
  const rowData = useMemo(() => {
    return rows.map((row, idx) => {
      const rowVals = values[row.id] || {};
      const start = startProp ? parseDate(rowVals[startProp.id]) : null;
      const end   = endProp   ? parseDate(rowVals[endProp.id])   : null;

      const title =
        row.title ||
        (titleProp ? (rowVals[titleProp.id] as string) : "") ||
        "Untitled";

      if (!start) return { row, title, start: null, end: null, idx };

      const effectiveEnd = end ?? start;
      const startOffset = daysBetween(windowStart, start);
      const endOffset   = daysBetween(windowStart, effectiveEnd);

      // Clamp to visible window
      const clampedStart = Math.max(0, startOffset);
      const clampedEnd   = Math.min(totalDays - 1, endOffset);

      if (clampedEnd < 0 || clampedStart >= totalDays) {
        return { row, title, start: null, end: null, idx }; // outside window
      }

      return {
        row,
        title,
        start: clampedStart,
        end: clampedEnd,
        idx,
      };
    });
  }, [rows, values, startProp, endProp, titleProp, windowStart, totalDays]);

  // Lane pagination — bounds the DOM for large databases (the label column and
  // the bar lanes both render one node per row, so a big DB would otherwise
  // mount thousands of lanes).
  const totalPages = Math.max(1, Math.ceil(rowData.length / PAGE_SIZE));
  const curPage = Math.min(page, totalPages - 1);
  const pagedRowData = useMemo(
    () => rowData.slice(curPage * PAGE_SIZE, curPage * PAGE_SIZE + PAGE_SIZE),
    [rowData, curPage],
  );

  const navigate = (dir: -1 | 1) => {
    let m = baseMonth + dir;
    let y = baseYear;
    if (m < 0)  { m = 11; y--; }
    if (m > 11) { m = 0;  y++; }
    setBaseMonth(m);
    setBaseYear(y);
  };

  // Scroll to today on first render
  const todayOffset = daysBetween(windowStart, today);

  // ── No date property configured ────────────────────────────
  if (!startProp) {
    const dateProps = properties.filter((p) => p.type === "date");
    return (
      <div className="flex flex-col items-center justify-center h-48 gap-2 text-sm text-muted-foreground">
        <p className="font-medium">Timeline view needs a date property.</p>
        {dateProps.length === 0 ? (
          <p>Add a Date property to this database first.</p>
        ) : (
          <p>
            Edit this view&apos;s config and set{" "}
            <code className="px-1 bg-muted rounded text-xs">startDate</code> to one of:{" "}
            {dateProps.map((p) => p.name).join(", ")}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col">
      {/* Month navigation header */}
      <div className="flex items-center gap-2 px-4 py-2 border-b border-border/40 bg-background sticky top-0 z-10">
        <button
          onClick={() => navigate(-1)}
          className="h-6 w-6 flex items-center justify-center rounded hover:bg-muted transition-colors"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <span className="text-sm font-medium min-w-[120px] text-center">
          {MONTHS[months[1].month]} {months[1].year}
        </span>
        <button
          onClick={() => navigate(1)}
          className="h-6 w-6 flex items-center justify-center rounded hover:bg-muted transition-colors"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      {/* Scrollable timeline grid */}
      <div className="flex overflow-x-auto" ref={scrollRef}>
        {/* Fixed label column */}
        <div
          className="shrink-0 border-r border-border/40 sticky left-0 bg-background z-10"
          style={{ width: LABEL_WIDTH }}
        >
          {/* Header spacer */}
          <div className="h-10 border-b border-border/40" />
          {pagedRowData.map(({ row, title }) => (
            <div
              key={row.id}
              className="flex items-center gap-2 px-3 border-b border-border/30 hover:bg-muted/30 cursor-pointer transition-colors"
              style={{ height: ROW_HEIGHT }}
              onClick={() => router.push(workspacePageHref(orgSlug, row))}
            >
              <span className="shrink-0 text-muted-foreground/50">
                {row.icon ? (
                  <RenderStoredIcon value={row.icon} size={14} />
                ) : (
                  <FileText className="h-3.5 w-3.5" />
                )}
              </span>
              <span className="text-xs truncate">{title}</span>
            </div>
          ))}
          {rows.length === 0 && (
            <div
              className="flex items-center justify-center text-xs text-muted-foreground"
              style={{ height: 80 }}
            >
              No rows
            </div>
          )}
        </div>

        {/* Day columns grid */}
        <div className="relative" style={{ width: totalDays * DAY_WIDTH }}>
          {/* Month + day header */}
          <div className="flex border-b border-border/40">
            {months.map(({ year, month, days }) => (
              <div key={`${year}-${month}`} style={{ width: days * DAY_WIDTH }}>
                {/* Month label row */}
                <div className="h-5 px-2 flex items-center border-b border-border/20">
                  <span className="text-[10px] font-medium text-muted-foreground sticky left-0">
                    {MONTHS[month]} {year}
                  </span>
                </div>
                {/* Day numbers */}
                <div className="flex h-5">
                  {Array.from({ length: days }, (_, d) => {
                    const date = new Date(year, month, d + 1);
                    const isToday =
                      date.toDateString() === today.toDateString();
                    const isWeekend =
                      date.getDay() === 0 || date.getDay() === 6;
                    return (
                      <div
                        key={d}
                        style={{ width: DAY_WIDTH }}
                        className={`flex items-center justify-center border-l border-border/20 text-[10px] ${
                          isToday
                            ? "text-blue-500 font-bold"
                            : isWeekend
                              ? "text-muted-foreground/40"
                              : "text-muted-foreground/60"
                        }`}
                      >
                        {d + 1}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* Today vertical line */}
          {todayOffset >= 0 && todayOffset < totalDays && (
            <div
              className="absolute top-10 bottom-0 w-px bg-blue-400/60 z-10 pointer-events-none"
              style={{ left: todayOffset * DAY_WIDTH + DAY_WIDTH / 2 }}
            />
          )}

          {/* Weekend column shading */}
          {months.flatMap(({ year, month, days }) =>
            Array.from({ length: days }, (_, d) => {
              const date = new Date(year, month, d + 1);
              if (date.getDay() !== 0 && date.getDay() !== 6) return null;
              const globalDay = daysBetween(windowStart, date);
              return (
                <div
                  key={`ws-${year}-${month}-${d}`}
                  className="absolute top-10 bottom-0 bg-muted/20 pointer-events-none"
                  style={{ left: globalDay * DAY_WIDTH, width: DAY_WIDTH }}
                />
              );
            }),
          )}

          {/* Row bars */}
          {pagedRowData.map(({ row, title, start, end, idx }) => {
            if (start === null || end === null) {
              // Row exists but no date — render empty row line
              return (
                <div
                  key={row.id}
                  className="border-b border-border/30"
                  style={{ height: ROW_HEIGHT }}
                />
              );
            }

            const barLeft  = start * DAY_WIDTH;
            const barWidth = Math.max((end - start + 1) * DAY_WIDTH, DAY_WIDTH);
            const color = BAR_COLORS[idx % BAR_COLORS.length];

            return (
              <div
                key={row.id}
                className="relative border-b border-border/30"
                style={{ height: ROW_HEIGHT }}
              >
                <div
                  className={`absolute top-1/2 -translate-y-1/2 rounded-md ${color} bg-opacity-80 hover:bg-opacity-100 cursor-pointer transition-opacity flex items-center px-2`}
                  style={{
                    left: barLeft,
                    width: barWidth,
                    height: ROW_HEIGHT - 10,
                  }}
                  onClick={() => router.push(workspacePageHref(orgSlug, row))}
                  title={title}
                >
                  {barWidth > 60 && (
                    <span className="text-[11px] text-white font-medium truncate">
                      {title}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-end gap-3 px-4 py-2 border-t border-border/40 text-xs text-muted-foreground">
          <span>
            {curPage * PAGE_SIZE + 1}–
            {Math.min((curPage + 1) * PAGE_SIZE, rowData.length)} of{" "}
            {rowData.length}
          </span>
          <button
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            disabled={curPage === 0}
            className="h-6 w-6 flex items-center justify-center rounded hover:bg-muted disabled:opacity-40 transition-colors"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
            disabled={curPage >= totalPages - 1}
            className="h-6 w-6 flex items-center justify-center rounded hover:bg-muted disabled:opacity-40 transition-colors"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
