"use client";

import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";

interface ActivityHeatmapProps {
  activeDates: string[]; // "YYYY-MM-DD"
  leaveDates?: string[]; // "YYYY-MM-DD"
  className?: string;
}

const MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
const MONTHS_FULL = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const DAYS = ["", "Mon", "", "Wed", "", "Fri", ""];

function formatPrettyDate(dateStr: string): string {
  const d = new Date(dateStr);
  return `${MONTHS_FULL[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

export function ActivityHeatmap({
  activeDates,
  leaveDates = [],
  className,
}: ActivityHeatmapProps) {
  const activeSet = useMemo(() => new Set(activeDates), [activeDates]);
  const leaveSet = useMemo(() => new Set(leaveDates), [leaveDates]);

  const currentYear = new Date().getFullYear();

  // Available years: span from earliest data year to current year (descending)
  const availableYears = useMemo(() => {
    const years = new Set<number>([currentYear]);
    for (const d of activeDates) {
      const y = parseInt(d.slice(0, 4), 10);
      if (!Number.isNaN(y)) years.add(y);
    }
    for (const d of leaveDates) {
      const y = parseInt(d.slice(0, 4), 10);
      if (!Number.isNaN(y)) years.add(y);
    }
    return [...years].sort((a, b) => b - a);
  }, [activeDates, leaveDates, currentYear]);

  const [selectedYear, setSelectedYear] = useState<number>(currentYear);

  // Build the week grid for the selected year
  const { weeks, monthLabels } = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayStr = today.toISOString().slice(0, 10);

    const yearStart = new Date(selectedYear, 0, 1);
    const yearEnd =
      selectedYear === currentYear ? today : new Date(selectedYear, 11, 31);

    // Align start to the preceding Sunday so week columns are complete
    const start = new Date(yearStart);
    start.setDate(start.getDate() - start.getDay());

    const weeks: { date: string; inYear: boolean; isToday: boolean }[][] = [];
    const monthLabels: { month: string; col: number }[] = [];

    const cursor = new Date(start);
    let lastMonth = -1;

    while (cursor <= yearEnd) {
      const week: { date: string; inYear: boolean; isToday: boolean }[] = [];
      for (let d = 0; d < 7; d++) {
        const isInYear = cursor.getFullYear() === selectedYear;
        const notFuture = cursor <= yearEnd;
        const dateStr = cursor.toISOString().slice(0, 10);
        week.push({
          date: isInYear && notFuture ? dateStr : "",
          inYear: isInYear,
          isToday: dateStr === todayStr,
        });
        cursor.setDate(cursor.getDate() + 1);
      }
      const firstInYear = week.find((c) => c.inYear && c.date);
      if (firstInYear) {
        const weekMonth = new Date(firstInYear.date).getMonth();
        if (weekMonth !== lastMonth) {
          monthLabels.push({
            month: MONTHS_SHORT[weekMonth],
            col: weeks.length,
          });
          lastMonth = weekMonth;
        }
      }
      weeks.push(week);
    }

    return { weeks, monthLabels };
  }, [selectedYear, currentYear]);

  const activeInYear = useMemo(
    () => activeDates.filter((d) => d.startsWith(String(selectedYear))).length,
    [activeDates, selectedYear],
  );
  const leaveInYear = useMemo(
    () => leaveDates.filter((d) => d.startsWith(String(selectedYear))).length,
    [leaveDates, selectedYear],
  );

  return (
    <div className={cn("space-y-3", className)}>
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="text-xs text-muted-foreground">
          {activeInYear} active day{activeInYear !== 1 ? "s" : ""}
          {leaveInYear > 0 ? ` · ${leaveInYear} on leave` : ""} in{" "}
          {selectedYear}
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          {/* Year tabs (horizontal chips) */}
          <div className="flex items-center gap-1">
            {availableYears.map((year) => (
              <button
                key={year}
                type="button"
                onClick={() => setSelectedYear(year)}
                className={cn(
                  "px-2.5 py-0.5 rounded-md text-xs font-medium border transition-colors",
                  selectedYear === year
                    ? "bg-foreground text-background border-foreground"
                    : "bg-background border-border/60 text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {year}
              </button>
            ))}
          </div>

          {/* Legend */}
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <div className="h-3 w-3 rounded-sm bg-muted border border-border/40" />
            <span>None</span>
            <div className="ml-2 h-3 w-3 rounded-sm bg-green-500 border border-green-600" />
            <span>Standup</span>
            <div className="ml-2 h-3 w-3 rounded-sm bg-yellow-400 border border-yellow-500" />
            <span>Leave</span>
          </div>
        </div>
      </div>

      {/* Heatmap grid */}
      <div className="overflow-x-auto">
        <div className="inline-flex flex-col gap-1 min-w-max">
          {/* Month labels */}
          <div className="flex gap-[3px] pl-7">
            {weeks.map((_, i) => {
              const label = monthLabels.find((m) => m.col === i);
              return (
                <div key={i} className="w-3 text-[9px] text-muted-foreground">
                  {label ? label.month : ""}
                </div>
              );
            })}
          </div>

          {/* Day rows */}
          {[0, 1, 2, 3, 4, 5, 6].map((dayIdx) => (
            <div key={dayIdx} className="flex items-center gap-[3px]">
              <span className="w-6 text-[9px] text-muted-foreground text-right shrink-0">
                {DAYS[dayIdx]}
              </span>
              {weeks.map((week, wi) => {
                const cell = week[dayIdx];
                if (!cell?.date) {
                  return <div key={wi} className="h-3 w-3 rounded-sm" />;
                }
                const active = activeSet.has(cell.date);
                const onLeave = leaveSet.has(cell.date);
                const pretty = formatPrettyDate(cell.date);
                const tooltipSuffix = onLeave
                  ? " — on leave"
                  : active
                    ? " — standup submitted"
                    : "";
                return (
                  <div
                    key={wi}
                    title={`${pretty}${tooltipSuffix}`}
                    className={cn(
                      "h-3 w-3 rounded-sm border transition-colors",
                      cell.isToday && "ring-1 ring-primary ring-offset-1",
                      onLeave
                        ? "bg-yellow-400 border-yellow-500 dark:bg-yellow-500 dark:border-yellow-400"
                        : active
                          ? "bg-green-500 border-green-600 dark:bg-green-500 dark:border-green-400"
                          : "bg-muted border-border/40 hover:border-border",
                    )}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
