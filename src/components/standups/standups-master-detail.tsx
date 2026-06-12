"use client";

import { useState, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ArrowLeft,
  CalendarDays,
  ChevronRight,
  MessageSquare,
  CheckCircle2,
  TrendingUp,
  ExternalLink,
  Users,
  Smile,
  Edit,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  getMoodConfig,
  type StandupWithTasksAndKpis,
} from "@/lib/types/standups";
import { TASK_STATUS_CONFIG } from "@/lib/types/tasks";
import { useOrgConfig } from "@/contexts/org-config-context";
import Link from "next/link";
import { format, isToday, parseISO } from "date-fns";

interface Team {
  id: string;
  name: string;
}

interface StandupsMasterDetailProps {
  standups: StandupWithTasksAndKpis[];
  availableDates: string[];
  teams: Team[];
  currentUserId?: string;
  orgSlug: string;
  personTeamMap?: Record<string, string[]>;
}

interface StandupSummary {
  standup: StandupWithTasksAndKpis;
  taskCount: number;
  doneCount: number;
  kpiCount: number;
}

// Mini Sparkline Component for mood trend
function MiniSparkline({
  data,
  width = 80,
  height = 24,
}: {
  data: { value: number }[];
  width?: number;
  height?: number;
}) {
  if (data.length < 2) {
    return (
      <div
        className="flex items-center justify-center text-xs text-muted-foreground"
        style={{ width, height }}
      >
        Need more data
      </div>
    );
  }

  const values = data.map((d) => d.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;

  // Padding for the line
  const padding = 2;
  const chartWidth = width - padding * 2;
  const chartHeight = height - padding * 2;

  // Generate path points
  const points = values.map((value, i) => {
    const x = padding + (i / (values.length - 1)) * chartWidth;
    const y = padding + chartHeight - ((value - min) / range) * chartHeight;
    return `${x},${y}`;
  });

  const pathD = `M ${points.join(" L ")}`;

  // Calculate trend (compare first half to second half)
  const midpoint = Math.floor(values.length / 2);
  const firstHalfAvg =
    values.slice(0, midpoint).reduce((a, b) => a + b, 0) / midpoint;
  const secondHalfAvg =
    values.slice(midpoint).reduce((a, b) => a + b, 0) /
    (values.length - midpoint);

  let strokeColor = "rgb(59, 130, 246)"; // blue - stable
  if (secondHalfAvg > firstHalfAvg + 0.3) {
    strokeColor = "rgb(34, 197, 94)"; // green - improving
  } else if (secondHalfAvg < firstHalfAvg - 0.3) {
    strokeColor = "rgb(239, 68, 68)"; // red - declining
  }

  return (
    <svg width={width} height={height} className="overflow-visible">
      {/* Background area fill */}
      <path
        d={`${pathD} L ${padding + chartWidth},${padding + chartHeight} L ${padding},${padding + chartHeight} Z`}
        fill={strokeColor}
        fillOpacity={0.1}
      />
      {/* Line */}
      <path
        d={pathD}
        fill="none"
        stroke={strokeColor}
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* End point dot */}
      <circle
        cx={padding + chartWidth}
        cy={
          padding +
          chartHeight -
          ((values[values.length - 1] - min) / range) * chartHeight
        }
        r={2.5}
        fill={strokeColor}
      />
    </svg>
  );
}

// Mood color mapping for borders and avatars
const MOOD_COLORS: Record<
  number,
  { border: string; bg: string; text: string }
> = {
  5: {
    border: "border-l-success",
    bg: "bg-success/15",
    text: "text-success",
  },
  4: {
    border: "border-l-info",
    bg: "bg-info/15",
    text: "text-info",
  },
  3: {
    border: "border-l-muted-foreground/40",
    bg: "bg-muted",
    text: "text-muted-foreground",
  },
  2: {
    border: "border-l-warning",
    bg: "bg-warning/15",
    text: "text-warning",
  },
  1: {
    border: "border-l-destructive",
    bg: "bg-destructive/15",
    text: "text-destructive",
  },
};

export function StandupsMasterDetail({
  standups,
  availableDates,
  teams,
  currentUserId,
  orgSlug,
  personTeamMap = {},
}: StandupsMasterDetailProps) {
  const { plural } = useOrgConfig();
  const [selectedDate, setSelectedDate] = useState<Date | undefined>(undefined);
  const [selectedTeam, setSelectedTeam] = useState<string>("all");
  const [selectedStandupId, setSelectedStandupId] = useState<string | null>(
    null,
  );
  const [calendarOpen, setCalendarOpen] = useState(false);
  // Mobile: track if we're showing detail view
  const [showMobileDetail, setShowMobileDetail] = useState(false);

  // Convert availableDates to Date objects for calendar highlighting
  const availableDateSet = useMemo(() => {
    return new Set(availableDates);
  }, [availableDates]);

  // Filter by selected date string
  const selectedDateStr = selectedDate
    ? format(selectedDate, "yyyy-MM-dd")
    : null;

  // Calculate summary stats including 28-day mood trend
  const stats = useMemo(() => {
    const today = new Date().toISOString().split("T")[0];
    const todayStandups = standups.filter((s) => s.date === today);
    const totalKpis = standups.reduce(
      (sum, s) => sum + (s.kpi_measurements?.length || 0),
      0,
    );

    // Calculate 7-day average mood
    const now = new Date();
    const sevenDaysAgo = new Date(now);
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    const sevenDaysAgoStr = sevenDaysAgo.toISOString().split("T")[0];

    const last7DaysStandups = standups.filter(
      (s) => s.date >= sevenDaysAgoStr && s.mood && s.mood > 0,
    );
    const avgMood7Days =
      last7DaysStandups.length > 0
        ? last7DaysStandups.reduce((sum, s) => sum + (s.mood || 0), 0) /
          last7DaysStandups.length
        : 0;

    // Calculate 28-day mood trend (daily averages)
    const twentyEightDaysAgo = new Date(now);
    twentyEightDaysAgo.setDate(twentyEightDaysAgo.getDate() - 28);

    // Group moods by date for past 28 days
    const moodByDate: Record<string, number[]> = {};
    standups.forEach((s) => {
      if (s.mood && s.mood > 0) {
        const d = new Date(s.date + "T00:00:00");
        if (d >= twentyEightDaysAgo) {
          if (!moodByDate[s.date]) {
            moodByDate[s.date] = [];
          }
          moodByDate[s.date].push(s.mood);
        }
      }
    });

    // Create array of daily averages for sparkline (newest last)
    const moodTrend: { date: string; value: number }[] = [];
    for (let i = 27; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      const dateStr = d.toISOString().split("T")[0];
      const moods = moodByDate[dateStr];
      if (moods && moods.length > 0) {
        moodTrend.push({
          date: dateStr,
          value: moods.reduce((a, b) => a + b, 0) / moods.length,
        });
      }
    }

    return {
      todayCount: todayStandups.length,
      totalKpis,
      avgMood7Days: avgMood7Days.toFixed(1),
      moodTrend,
    };
  }, [standups]);

  // Group standups by date with summaries
  const { standupsByDate, filteredDates } = useMemo(() => {
    // Filter by date first
    let filtered = standups;
    if (selectedDateStr) {
      filtered = filtered.filter((s) => s.date === selectedDateStr);
    }

    // Filter by team
    if (selectedTeam !== "all") {
      filtered = filtered.filter((s) => {
        const personTeams = personTeamMap[s.person_id] || [];
        return personTeams.includes(selectedTeam);
      });
    }

    // Group by date
    const byDate = filtered.reduce(
      (acc, standup) => {
        const date = standup.date;
        if (!acc[date]) {
          acc[date] = [];
        }

        const tasks = standup.standup_tasks || [];
        const kpis = standup.kpi_measurements || [];

        const summary: StandupSummary = {
          standup,
          taskCount: tasks.length,
          doneCount: tasks.filter((t) => t.status_after === "done").length,
          kpiCount: kpis.length,
        };

        acc[date].push(summary);
        return acc;
      },
      {} as Record<string, StandupSummary[]>,
    );

    // Sort dates descending
    const dates = Object.keys(byDate).sort(
      (a, b) => new Date(b).getTime() - new Date(a).getTime(),
    );

    return { standupsByDate: byDate, filteredDates: dates };
  }, [standups, selectedDateStr, selectedTeam, personTeamMap]);

  // Get effective selected standup
  const effectiveSelectedId = useMemo(() => {
    if (selectedStandupId) return selectedStandupId;
    if (
      filteredDates.length > 0 &&
      standupsByDate[filteredDates[0]]?.length > 0
    ) {
      return standupsByDate[filteredDates[0]][0].standup.id;
    }
    return null;
  }, [selectedStandupId, filteredDates, standupsByDate]);

  const effectiveSelectedStandup = useMemo(() => {
    if (!effectiveSelectedId) return null;
    return standups.find((s) => s.id === effectiveSelectedId) || null;
  }, [standups, effectiveSelectedId]);

  // Check if standup is editable (user owns the standup AND it's today's standup)
  const isStandupEditable = (standup: StandupWithTasksAndKpis) => {
    const standupDate = parseISO(standup.date);
    return standup.person_id === currentUserId && isToday(standupDate);
  };

  return (
    <div className="space-y-6">
      {/* Summary Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Today's Submissions */}
        <Card className="rounded-lg border-border/60 shadow-sm">
          <CardContent className="p-5">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand/10 text-brand">
                <Users className="h-5 w-5" />
              </div>
              <span className="text-sm font-medium text-muted-foreground">
                Today
              </span>
            </div>
            <p className="mt-3 text-3xl font-semibold tracking-tight">
              {stats.todayCount}
            </p>
            <p className="text-xs text-muted-foreground">standups submitted</p>
          </CardContent>
        </Card>

        {/* KPIs Logged */}
        <Card className="rounded-lg border-border/60 shadow-sm">
          <CardContent className="p-5">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-info/10 text-info">
                <TrendingUp className="h-5 w-5" />
              </div>
              <span className="text-sm font-medium text-muted-foreground">
                {plural("KPIs")}
              </span>
            </div>
            <p className="mt-3 text-3xl font-semibold tracking-tight">
              {stats.totalKpis}
            </p>
            <p className="text-xs text-muted-foreground">
              contributions logged
            </p>
          </CardContent>
        </Card>

        {/* Mood Trend (7-day avg + 28-day sparkline) */}
        <Card className="rounded-lg border-border/60 shadow-sm">
          <CardContent className="p-5">
            <div className="flex items-start justify-between">
              <div>
                <div className="flex items-center gap-2.5">
                  <div
                    className={cn(
                      "flex h-9 w-9 items-center justify-center rounded-lg",
                      Number(stats.avgMood7Days) >= 4
                        ? "bg-success/10 text-success"
                        : Number(stats.avgMood7Days) >= 3
                          ? "bg-info/10 text-info"
                          : Number(stats.avgMood7Days) >= 2
                            ? "bg-warning/10 text-warning"
                            : "bg-muted text-muted-foreground",
                    )}
                  >
                    <Smile className="h-5 w-5" />
                  </div>
                  <span className="text-sm font-medium text-muted-foreground">
                    Mood
                  </span>
                </div>
                <p className="mt-3 text-3xl font-semibold tracking-tight">
                  {stats.avgMood7Days}
                </p>
                <p className="text-xs text-muted-foreground">7-day average</p>
              </div>
              {/* 28-day trend sparkline */}
              <div className="flex flex-col items-end pt-1">
                <MiniSparkline data={stats.moodTrend} width={80} height={32} />
                <p className="mt-1 text-xs text-muted-foreground">
                  28-day trend
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Main Layout */}
      <div className="flex flex-col md:flex-row gap-6 h-[calc(100vh-320px)] min-h-[400px]">
        {/* Left Panel - Master List */}
        <Card
          className={cn(
            "flex flex-col rounded-lg border-border/60 shadow-sm",
            // Mobile: full width, hide when detail is showing
            showMobileDetail ? "hidden md:flex" : "flex",
            // Desktop: fixed width
            "md:w-80 md:shrink-0",
          )}
        >
          <CardHeader className="pb-3 shrink-0 space-y-3">
            {/* Calendar Date Picker */}
            <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
              <PopoverTrigger asChild>
                <Button variant="outline" className="w-full justify-start">
                  <CalendarDays className="h-4 w-4 mr-2" />
                  {selectedDate ? format(selectedDate, "PPP") : "All Dates"}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar
                  mode="single"
                  selected={selectedDate}
                  onSelect={(date) => {
                    setSelectedDate(date);
                    setCalendarOpen(false);
                  }}
                  modifiers={{
                    hasStandup: (date) =>
                      availableDateSet.has(format(date, "yyyy-MM-dd")),
                  }}
                  modifiersStyles={{
                    hasStandup: {
                      fontWeight: "bold",
                      backgroundColor: "hsl(var(--primary) / 0.1)",
                    },
                  }}
                  footer={
                    selectedDate && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="w-full mt-2"
                        onClick={() => {
                          setSelectedDate(undefined);
                          setCalendarOpen(false);
                        }}
                      >
                        Clear date filter
                      </Button>
                    )
                  }
                />
              </PopoverContent>
            </Popover>

            {/* Team Filter */}
            {teams.length > 1 && (
              <Select value={selectedTeam} onValueChange={setSelectedTeam}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="All Teams" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Teams</SelectItem>
                  {teams.map((team) => (
                    <SelectItem key={team.id} value={team.id}>
                      {team.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </CardHeader>

          <ScrollArea className="flex-1">
            <div className="px-2 pb-2">
              {filteredDates.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground text-sm">
                  No standups found
                </div>
              ) : (
                filteredDates.map((date) => (
                  <div key={date} className="mb-4">
                    {/* Date Header */}
                    <div className="px-2 py-2 text-xs font-medium text-muted-foreground sticky top-0 bg-card flex items-center justify-between">
                      <span>{formatDateHeader(date)}</span>
                      <Badge variant="secondary" className="text-xs px-1.5">
                        {standupsByDate[date].length}
                      </Badge>
                    </div>

                    {/* Person List */}
                    <div className="space-y-1">
                      {standupsByDate[date].map(
                        ({ standup, taskCount, doneCount, kpiCount }) => {
                          const mood = getMoodConfig(standup.mood);
                          const moodColors =
                            MOOD_COLORS[standup.mood || 3] || MOOD_COLORS[3];
                          const isSelected = effectiveSelectedId === standup.id;
                          const completionPct =
                            taskCount > 0
                              ? Math.round((doneCount / taskCount) * 100)
                              : 0;

                          return (
                            <button
                              key={standup.id}
                              onClick={() => {
                                setSelectedStandupId(standup.id);
                                setShowMobileDetail(true);
                              }}
                              className={cn(
                                "w-full text-left rounded-lg transition-all",
                                isSelected
                                  ? "bg-brand/5 ring-1 ring-brand/30"
                                  : "hover:bg-muted/60",
                              )}
                            >
                              <div className="px-3 py-2.5">
                                <div className="flex items-center gap-3">
                                  {/* Avatar with mood color */}
                                  <div
                                    className={cn(
                                      "h-9 w-9 rounded-full flex items-center justify-center text-sm font-semibold shrink-0",
                                      moodColors.bg,
                                      moodColors.text,
                                    )}
                                  >
                                    {standup.person?.name
                                      ?.charAt(0)
                                      .toUpperCase() || "?"}
                                  </div>

                                  {/* Name and stats */}
                                  <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-2">
                                      <span className="font-medium text-sm truncate">
                                        {standup.person?.name || "Unknown"}
                                      </span>
                                      {mood && (
                                        <span
                                          className="text-base shrink-0"
                                          title={mood.label}
                                        >
                                          {mood.emoji}
                                        </span>
                                      )}
                                    </div>

                                    {/* Progress bar and stats */}
                                    <div className="flex items-center gap-2 mt-1">
                                      {taskCount > 0 && (
                                        <div className="flex items-center gap-1.5 flex-1">
                                          <div className="h-1.5 flex-1 bg-muted rounded-full overflow-hidden max-w-[60px]">
                                            <div
                                              className="h-full bg-success rounded-full transition-all"
                                              style={{
                                                width: `${completionPct}%`,
                                              }}
                                            />
                                          </div>
                                          <span className="text-xs text-muted-foreground">
                                            {doneCount}/{taskCount}
                                          </span>
                                        </div>
                                      )}
                                      {kpiCount > 0 && (
                                        <Badge
                                          variant="info"
                                          className="text-xs px-1.5 py-0"
                                        >
                                          <TrendingUp className="h-3 w-3 mr-0.5" />
                                          {kpiCount}
                                        </Badge>
                                      )}
                                    </div>
                                  </div>

                                  <ChevronRight
                                    className={cn(
                                      "h-4 w-4 text-muted-foreground shrink-0 transition-colors",
                                      isSelected && "text-brand",
                                    )}
                                  />
                                </div>
                              </div>
                            </button>
                          );
                        },
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </ScrollArea>
        </Card>

        {/* Right Panel - Detail View */}
        <Card
          className={cn(
            "flex-1 flex flex-col min-w-0 rounded-lg border-border/60 shadow-sm",
            // Mobile: hide when list is showing
            showMobileDetail ? "flex" : "hidden md:flex",
          )}
        >
          {effectiveSelectedStandup ? (
            <StandupDetail
              standup={effectiveSelectedStandup}
              isOwner={currentUserId === effectiveSelectedStandup.person_id}
              isEditable={isStandupEditable(effectiveSelectedStandup)}
              orgSlug={orgSlug}
              onBackClick={() => setShowMobileDetail(false)}
            />
          ) : (
            <div className="flex-1 flex items-center justify-center p-8 text-muted-foreground">
              <div className="text-center">
                <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-lg bg-muted">
                  <MessageSquare className="h-7 w-7 opacity-60" />
                </div>
                <p className="text-sm">Select a standup to view details</p>
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

// Detail view component
function StandupDetail({
  standup,
  isOwner,
  isEditable,
  orgSlug,
  onBackClick,
}: {
  standup: StandupWithTasksAndKpis;
  isOwner: boolean;
  isEditable: boolean;
  orgSlug: string;
  onBackClick?: () => void;
}) {
  const mood = getMoodConfig(standup.mood);
  const moodColors = MOOD_COLORS[standup.mood || 3] || MOOD_COLORS[3];
  const tasks = standup.standup_tasks || [];
  const kpis = standup.kpi_measurements || [];

  // Group tasks by yesterday/today
  const yesterdayTasks = tasks.filter((t) => t.worked_yesterday);
  const todayTasks = tasks.filter((t) => t.working_today);

  // Calculate progress
  const doneCount = tasks.filter((t) => t.status_after === "done").length;
  const progressPct =
    tasks.length > 0 ? Math.round((doneCount / tasks.length) * 100) : 0;

  return (
    <>
      <CardHeader className="shrink-0 border-b">
        {/* Mobile back button */}
        {onBackClick && (
          <Button
            variant="ghost"
            size="sm"
            onClick={onBackClick}
            className="md:hidden -ml-2 mb-2 w-fit"
          >
            <ArrowLeft className="h-4 w-4 mr-1" />
            Back
          </Button>
        )}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3 md:gap-4">
            <div
              className={cn(
                "h-10 w-10 md:h-14 md:w-14 rounded-full flex items-center justify-center text-base md:text-xl font-semibold shrink-0",
                moodColors.bg,
                moodColors.text,
              )}
            >
              {standup.person?.name?.charAt(0).toUpperCase() || "?"}
            </div>
            <div className="min-w-0">
              <h2 className="text-lg md:text-xl font-semibold flex items-center gap-2">
                <span className="truncate">
                  {standup.person?.name || "Unknown"}
                </span>
                {mood && (
                  <span
                    className="text-xl md:text-2xl shrink-0"
                    title={mood.label}
                  >
                    {mood.emoji}
                  </span>
                )}
              </h2>
              <p className="text-sm text-muted-foreground">
                {formatDateHeader(standup.date)}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 md:gap-2 shrink-0">
            {isOwner && (
              <Badge
                variant="outline"
                className="text-brand border-brand/30 text-xs hidden sm:inline-flex"
              >
                Your Standup
              </Badge>
            )}
            {isEditable && (
              <Button variant="outline" size="sm" asChild>
                <Link href={`/org/${orgSlug}/standups/${standup.id}/edit`}>
                  <Edit className="h-4 w-4 sm:mr-1" />
                  <span className="hidden sm:inline">Edit</span>
                </Link>
              </Button>
            )}
          </div>
        </div>

        {/* Progress bar */}
        {tasks.length > 0 && (
          <div className="mt-4 flex items-center gap-3">
            <div className="flex-1 h-2 bg-muted rounded-full overflow-hidden">
              <div
                className="h-full bg-success rounded-full transition-all"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <span className="text-sm font-medium text-muted-foreground">
              {doneCount}/{tasks.length} tasks done
            </span>
          </div>
        )}
      </CardHeader>

      <ScrollArea className="flex-1">
        <CardContent className="p-4 md:p-6 space-y-4 md:space-y-6">
          {/* KPI Contributions - Prominent */}
          {kpis.length > 0 && (
            <section>
              <h3 className="text-sm font-semibold text-info mb-3 uppercase tracking-wide flex items-center gap-2">
                <TrendingUp className="h-4 w-4" />
                KPI Contributions
              </h3>
              <div className="grid gap-2">
                {kpis.map((kpi) => (
                  <div
                    key={kpi.id}
                    className="flex items-center justify-between p-3 rounded-lg bg-info/5 border border-info/20"
                  >
                    <div>
                      <p className="font-medium text-foreground">
                        {kpi.kpi?.name || "Unknown KPI"}
                      </p>
                      {kpi.measurement?.notes && (
                        <p className="text-sm text-info mt-0.5">
                          {kpi.measurement.notes}
                        </p>
                      )}
                    </div>
                    <Badge variant="info" className="text-base px-3">
                      {kpi.measurement?.value}
                      {kpi.kpi?.unit && ` ${kpi.kpi.unit}`}
                    </Badge>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Yesterday Tasks */}
          {yesterdayTasks.length > 0 && (
            <section>
              <h3 className="text-sm font-semibold text-muted-foreground mb-3 uppercase tracking-wide">
                Yesterday
              </h3>
              <div className="space-y-2">
                {yesterdayTasks.map((task) => (
                  <TaskRow key={task.id} task={task} orgSlug={orgSlug} />
                ))}
              </div>
            </section>
          )}

          {/* Today Tasks */}
          {todayTasks.length > 0 && (
            <section>
              <h3 className="text-sm font-semibold text-muted-foreground mb-3 uppercase tracking-wide">
                Today
              </h3>
              <div className="space-y-2">
                {todayTasks.map((task) => (
                  <TaskRow key={task.id} task={task} orgSlug={orgSlug} />
                ))}
              </div>
            </section>
          )}

          {/* Notes */}
          {(standup.yesterday || standup.today || standup.notes) && (
            <section>
              <h3 className="text-sm font-semibold text-muted-foreground mb-3 uppercase tracking-wide">
                Notes
              </h3>
              <div className="space-y-4 text-sm bg-muted/30 rounded-lg p-4">
                {standup.yesterday && (
                  <div>
                    <p className="font-medium text-muted-foreground mb-1">
                      Yesterday:
                    </p>
                    <p className="whitespace-pre-wrap">{standup.yesterday}</p>
                  </div>
                )}
                {standup.today && (
                  <div>
                    <p className="font-medium text-muted-foreground mb-1">
                      Today:
                    </p>
                    <p className="whitespace-pre-wrap">{standup.today}</p>
                  </div>
                )}
                {standup.notes && (
                  <div>
                    <p className="font-medium text-muted-foreground mb-1">
                      Other:
                    </p>
                    <p className="whitespace-pre-wrap">{standup.notes}</p>
                  </div>
                )}
              </div>
            </section>
          )}

          {/* Empty state */}
          {tasks.length === 0 &&
            kpis.length === 0 &&
            !standup.yesterday &&
            !standup.today &&
            !standup.notes && (
              <div className="text-center py-8 text-muted-foreground">
                <MessageSquare className="h-8 w-8 mx-auto mb-2 opacity-50" />
                <p>No content in this standup</p>
              </div>
            )}
        </CardContent>
      </ScrollArea>
    </>
  );
}

// Task row component
function TaskRow({
  task,
  orgSlug,
}: {
  task: StandupWithTasksAndKpis["standup_tasks"][0];
  orgSlug: string;
}) {
  const newStatus = task.status_after || task.task?.status || "todo";
  const statusConfig = TASK_STATUS_CONFIG[newStatus];
  // Standup is a person/daily log — show raw task statuses, not pipeline
  // stages (stages are a feature/board concept).
  const beforeLabel =
    TASK_STATUS_CONFIG[
      task.status_before as keyof typeof TASK_STATUS_CONFIG
    ]?.label ?? task.status_before;
  const isDone = task.status_after === "done";

  return (
    <div
      className={cn(
        "p-3 rounded-lg border-l-4",
        isDone
          ? "bg-success/5 border-l-success border border-success/20"
          : "bg-muted/30 border-l-gray-300 dark:border-l-gray-600 border border-border",
      )}
    >
      <div className="flex items-start gap-3">
        <div className={cn("mt-0.5", isDone && "text-success")}>
          {isDone ? (
            <CheckCircle2 className="h-5 w-5" />
          ) : (
            <div className="h-5 w-5 rounded-full border-2 border-muted-foreground/30" />
          )}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <Link
              href={`/org/${orgSlug}/tasks/${task.task_id}`}
              className="font-medium hover:underline flex items-center gap-1"
            >
              {task.task?.title || "Unknown Task"}
              <ExternalLink className="h-3 w-3 opacity-50" />
            </Link>
          </div>

          <div className="flex items-center gap-2 mt-1.5 flex-wrap">
            {task.status_before &&
              task.status_after &&
              task.status_before !== task.status_after && (
                <div className="flex items-center gap-1 text-xs">
                  <Badge variant="outline" className="text-xs px-1.5 py-0">
                    {beforeLabel}
                  </Badge>
                  <span className="text-muted-foreground">→</span>
                  <Badge
                    className={cn("text-xs px-1.5 py-0", statusConfig?.color)}
                  >
                    {statusConfig?.label}
                  </Badge>
                </div>
              )}
            {task.status_after &&
              (!task.status_before ||
                task.status_before === task.status_after) && (
                <Badge
                  className={cn("text-xs px-1.5 py-0", statusConfig?.color)}
                >
                  {statusConfig?.label}
                </Badge>
              )}
          </div>
        </div>
      </div>
    </div>
  );
}

// Helper functions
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
