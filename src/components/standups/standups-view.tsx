"use client";

import { useState, useMemo } from "react";
import { StandupCard } from "./standup-card";
import { StandupListItem } from "./standup-list-item";
import { Button } from "@/components/ui/button";
import {
  LayoutGrid,
  List,
  Calendar,
  ChevronLeft,
  ChevronRight,
  MessageSquare,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { Standup } from "@/lib/types/standups";

interface StandupsViewProps {
  standups: Standup[];
  availableDates: string[];
  currentUserId?: string;
}

export function StandupsView({
  standups,
  availableDates,
  currentUserId,
}: StandupsViewProps) {
  const [viewMode, setViewMode] = useState<"tile" | "list">("tile");
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [showDatePicker, setShowDatePicker] = useState(false);

  // Group standups by date
  const standupsByDate = useMemo(() => {
    return standups.reduce(
      (acc, standup) => {
        const date = standup.date;
        if (!acc[date]) {
          acc[date] = [];
        }
        acc[date].push(standup);
        return acc;
      },
      {} as Record<string, Standup[]>
    );
  }, [standups]);

  // Filter by selected date if any
  const filteredDates = useMemo(() => {
    const allDates = Object.keys(standupsByDate).sort(
      (a, b) => new Date(b).getTime() - new Date(a).getTime()
    );

    if (selectedDate) {
      return allDates.filter((d) => d === selectedDate);
    }
    return allDates;
  }, [standupsByDate, selectedDate]);

  // Navigate between dates
  const navigateDate = (direction: "prev" | "next") => {
    const sortedDates = availableDates.sort(
      (a, b) => new Date(b).getTime() - new Date(a).getTime()
    );
    const currentIndex = sortedDates.indexOf(selectedDate || sortedDates[0]);

    if (direction === "prev" && currentIndex < sortedDates.length - 1) {
      setSelectedDate(sortedDates[currentIndex + 1]);
    } else if (direction === "next" && currentIndex > 0) {
      setSelectedDate(sortedDates[currentIndex - 1]);
    }
  };

  const today = new Date().toISOString().split("T")[0];

  return (
    <div className="space-y-6">
      {/* Controls bar */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        {/* Date navigation */}
        <div className="flex items-center gap-2">
          <div className="relative">
            <Button
              variant="outline"
              size="sm"
              className="gap-2"
              onClick={() => setShowDatePicker(!showDatePicker)}
            >
              <Calendar className="h-4 w-4" />
              {selectedDate ? formatDateShort(selectedDate) : "All Dates"}
            </Button>

            {showDatePicker && (
              <div className="absolute top-10 left-0 z-20 w-[calc(100vw-1rem)] max-w-64 rounded-md border bg-popover p-2 shadow-lg">
                <div className="mb-2 flex items-center justify-between px-2">
                  <span className="text-sm font-medium">Jump to Date</span>
                  {selectedDate && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-6 text-xs"
                      onClick={() => {
                        setSelectedDate(null);
                        setShowDatePicker(false);
                      }}
                    >
                      Clear
                    </Button>
                  )}
                </div>
                <div className="max-h-64 overflow-y-auto space-y-1">
                  {availableDates.map((date) => (
                    <button
                      key={date}
                      className={cn(
                        "w-full text-left px-3 py-2 rounded-md text-sm hover:bg-accent flex items-center justify-between",
                        selectedDate === date && "bg-accent"
                      )}
                      onClick={() => {
                        setSelectedDate(date);
                        setShowDatePicker(false);
                      }}
                    >
                      <span>{formatDateShort(date)}</span>
                      <span className="text-xs text-muted-foreground">
                        {standupsByDate[date]?.length || 0}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {selectedDate && (
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={() => navigateDate("prev")}
                disabled={
                  availableDates.indexOf(selectedDate) ===
                  availableDates.length - 1
                }
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={() => navigateDate("next")}
                disabled={availableDates.indexOf(selectedDate) === 0}
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          )}
        </div>

        {/* View mode toggle */}
        <div className="flex items-center gap-1 rounded-lg border p-1">
          <Button
            variant={viewMode === "tile" ? "secondary" : "ghost"}
            size="sm"
            className="h-8 w-8 p-0"
            onClick={() => setViewMode("tile")}
            title="Tile view"
          >
            <LayoutGrid className="h-4 w-4" />
          </Button>
          <Button
            variant={viewMode === "list" ? "secondary" : "ghost"}
            size="sm"
            className="h-8 w-8 p-0"
            onClick={() => setViewMode("list")}
            title="List view"
          >
            <List className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Click outside to close date picker */}
      {showDatePicker && (
        <div
          className="fixed inset-0 z-10"
          onClick={() => setShowDatePicker(false)}
        />
      )}

      {/* Standups display */}
      {filteredDates.length === 0 ? (
        <EmptyState selectedDate={selectedDate} />
      ) : (
        <div className="space-y-8">
          {filteredDates.map((date) => (
            <section key={date}>
              <h2 className="text-sm font-medium text-muted-foreground mb-4 flex items-center gap-2 sticky top-0 bg-background py-2 z-[5]">
                <Calendar className="h-4 w-4" />
                {formatDateHeader(date)}
                <span className="text-xs bg-muted px-2 py-0.5 rounded-full">
                  {standupsByDate[date].length} standup
                  {standupsByDate[date].length !== 1 ? "s" : ""}
                </span>
              </h2>

              {viewMode === "tile" ? (
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {standupsByDate[date].map((standup) => (
                    <StandupCard
                      key={standup.id}
                      standup={standup}
                      isOwner={currentUserId === standup.person_id}
                    />
                  ))}
                </div>
              ) : (
                <div className="space-y-2">
                  {standupsByDate[date].map((standup) => (
                    <StandupListItem
                      key={standup.id}
                      standup={standup}
                      isOwner={currentUserId === standup.person_id}
                    />
                  ))}
                </div>
              )}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

function formatDateHeader(dateStr: string): string {
  const date = new Date(dateStr + "T00:00:00");
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);

  if (date.getTime() === today.getTime()) {
    return "Today";
  }
  if (date.getTime() === yesterday.getTime()) {
    return "Yesterday";
  }

  return date.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: date.getFullYear() !== today.getFullYear() ? "numeric" : undefined,
  });
}

function formatDateShort(dateStr: string): string {
  const date = new Date(dateStr + "T00:00:00");
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);

  if (date.getTime() === today.getTime()) {
    return "Today";
  }
  if (date.getTime() === yesterday.getTime()) {
    return "Yesterday";
  }

  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: date.getFullYear() !== today.getFullYear() ? "numeric" : undefined,
  });
}

function EmptyState({ selectedDate }: { selectedDate: string | null }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed p-12 text-center">
      <div className="rounded-full bg-muted p-4 mb-4">
        <MessageSquare className="h-8 w-8 text-muted-foreground" />
      </div>
      <h3 className="text-lg font-semibold mb-1">
        {selectedDate ? "No standups for this date" : "No standups yet"}
      </h3>
      <p className="text-sm text-muted-foreground mb-4">
        {selectedDate
          ? "Try selecting a different date or clear the filter."
          : "Start your day by sharing what you're working on."}
      </p>
    </div>
  );
}
