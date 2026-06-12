"use client";

import { useState, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Smile,
  Search,
  X,
  ListTodo,
  TrendingUp,
  AlertTriangle,
} from "lucide-react";
import {
  createStandupWithTasks,
  updateStandupWithTasks,
} from "@/lib/actions/standup-tasks";
import { cn } from "@/lib/utils";
import {
  TASK_STATUS_CONFIG,
  TASK_PRIORITY_CONFIG,
  type TaskStatus,
} from "@/lib/types/tasks";
import { KPI_FREQUENCY_CONFIG, KPI_DIRECTION_CONFIG } from "@/lib/types/kpis";
import type { AssignedTaskOption, KpiOption } from "@/lib/types/standup-tasks";
import type {
  StandupTaskInputType,
  StandupKpiInputType,
} from "@/lib/validations/standup-tasks";
import type { Standup } from "@/lib/types/standups";
import { useOrgConfig } from "@/contexts/org-config-context";

interface LinkedTask {
  task: AssignedTaskOption;
  input: StandupTaskInputType;
}

interface LinkedKpi {
  kpi: KpiOption;
  input: StandupKpiInputType;
}

interface InitialLinkedTask {
  standupTaskId: string;
  task: AssignedTaskOption;
  worked_yesterday: boolean;
  working_today: boolean;
  comment: string | null;
  status_before: string | null;
  status_after: string | null;
}

interface InitialLinkedKpi {
  standupKpiId: string;
  kpi: KpiOption;
  value: number;
  notes: string | null;
  measurementId: string;
}

interface StandupFormProps {
  availableTasks: AssignedTaskOption[];
  availableKpis: KpiOption[];
  orgSlug: string;
  // Edit mode props
  editMode?: boolean;
  standupId?: string;
  initialStandup?: Standup;
  initialLinkedTasks?: InitialLinkedTask[];
  initialLinkedKpis?: InitialLinkedKpi[];
}

const moodEmojis = ["😫", "😕", "😐", "🙂", "😄"];
const moodLabels = ["Struggling", "Low", "Okay", "Good", "Great"];
const moodColors = [
  "bg-destructive",
  "bg-brand",
  "bg-yellow-500",
  "bg-lime-500",
  "bg-success",
];

// Helper to format KPI target value with unit
function formatKpiTarget(kpi: KpiOption): string {
  const formatted = kpi.target_value.toLocaleString();
  if (kpi.unit) {
    if (kpi.unit === "%" || kpi.unit === "$") {
      return kpi.unit === "$" ? `$${formatted}` : `${formatted}%`;
    }
    return `${formatted} ${kpi.unit}`;
  }
  return formatted;
}

export function StandupForm({
  availableTasks,
  availableKpis,
  orgSlug,
  editMode = false,
  standupId,
  initialStandup,
  initialLinkedTasks = [],
  initialLinkedKpis = [],
}: StandupFormProps) {
  const router = useRouter();
  const { singular, plural } = useOrgConfig();
  const tP = plural("Tasks");
  const kP = plural("KPIs");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Task search
  const [searchQuery, setSearchQuery] = useState("");

  // Initialize linked tasks from edit data or empty
  const [linkedTasks, setLinkedTasks] = useState<LinkedTask[]>(() => {
    if (editMode && initialLinkedTasks.length > 0) {
      return initialLinkedTasks.map((lt) => ({
        task: lt.task,
        input: {
          task_id: lt.task.id,
          worked_yesterday: lt.worked_yesterday,
          working_today: lt.working_today,
          comment: lt.comment,
          new_status: lt.status_after as TaskStatus | null,
        },
      }));
    }
    return [];
  });

  // Initialize linked KPIs from edit data or empty
  const [linkedKpis, setLinkedKpis] = useState<LinkedKpi[]>(() => {
    if (editMode && initialLinkedKpis.length > 0) {
      return initialLinkedKpis.map((lk) => ({
        kpi: lk.kpi,
        input: {
          kpi_id: lk.kpi.id,
          value: lk.value,
          notes: lk.notes,
        },
      }));
    }
    return [];
  });

  // Derive selected IDs from linkedTasks
  const selectedTaskIds = useMemo(
    () => new Set(linkedTasks.map((lt) => lt.task.id)),
    [linkedTasks],
  );

  // Text fields (visible by default) - initialize from edit data
  const [yesterday, setYesterday] = useState(initialStandup?.yesterday || "");
  const [today, setToday] = useState(initialStandup?.today || "");
  const [notes, setNotes] = useState(initialStandup?.notes || "");
  const [mood, setMood] = useState(initialStandup?.mood || 3);

  // Filter tasks by search query
  const filteredTasks = useMemo(() => {
    if (!searchQuery.trim()) return availableTasks;
    const query = searchQuery.toLowerCase();
    return availableTasks.filter(
      (task) =>
        task.title.toLowerCase().includes(query) ||
        task.sprint_name?.toLowerCase().includes(query),
    );
  }, [availableTasks, searchQuery]);

  // Group filtered tasks by sprint, with active tasks first
  const tasksBySprint = useMemo(() => {
    const completedStatuses = new Set(["done", "cancelled"]);
    const sortByStatus = (tasks: AssignedTaskOption[]) =>
      [...tasks].sort((a, b) => {
        const aCompleted = completedStatuses.has(a.status) ? 1 : 0;
        const bCompleted = completedStatuses.has(b.status) ? 1 : 0;
        return aCompleted - bCompleted;
      });

    const grouped: Record<string, AssignedTaskOption[]> = {};
    const noSprint: AssignedTaskOption[] = [];

    filteredTasks.forEach((task) => {
      if (task.sprint_name) {
        if (!grouped[task.sprint_name]) {
          grouped[task.sprint_name] = [];
        }
        grouped[task.sprint_name].push(task);
      } else {
        noSprint.push(task);
      }
    });

    // Sort each group: active tasks first, done/cancelled last
    for (const key of Object.keys(grouped)) {
      grouped[key] = sortByStatus(grouped[key]);
    }

    return { grouped, noSprint: sortByStatus(noSprint) };
  }, [filteredTasks]);

  const handleToggleTask = (task: AssignedTaskOption) => {
    setLinkedTasks((prev) => {
      const exists = prev.some((lt) => lt.task.id === task.id);
      if (exists) {
        return prev.filter((lt) => lt.task.id !== task.id);
      }
      return [
        ...prev,
        {
          task,
          input: {
            task_id: task.id,
            worked_yesterday: false,
            working_today: true,
            new_status: task.status as TaskStatus,
          },
        },
      ];
    });
  };

  const handleUpdateTask = useCallback(
    (taskId: string, updates: Partial<StandupTaskInputType>) => {
      setLinkedTasks((prev) =>
        prev.map((lt) =>
          lt.task.id === taskId
            ? { ...lt, input: { ...lt.input, ...updates } }
            : lt,
        ),
      );
    },
    [],
  );

  const handleRemoveTask = (taskId: string) => {
    setLinkedTasks((prev) => prev.filter((lt) => lt.task.id !== taskId));
  };

  // Derive selected KPI IDs from linkedKpis
  const selectedKpiIds = useMemo(
    () => linkedKpis.map((lk) => lk.kpi.id),
    [linkedKpis],
  );

  // Group available KPIs by team for display
  const kpisByTeam = useMemo(() => {
    const grouped: Record<string, KpiOption[]> = {};
    const personalKpis: KpiOption[] = [];

    availableKpis.forEach((kpi) => {
      if (kpi.team_name) {
        if (!grouped[kpi.team_name]) {
          grouped[kpi.team_name] = [];
        }
        grouped[kpi.team_name].push(kpi);
      } else {
        personalKpis.push(kpi);
      }
    });

    return { grouped, personal: personalKpis };
  }, [availableKpis]);

  const handleToggleKpi = (kpi: KpiOption) => {
    setLinkedKpis((prev) => {
      const exists = prev.some((lk) => lk.kpi.id === kpi.id);
      if (exists) {
        return prev.filter((lk) => lk.kpi.id !== kpi.id);
      }
      return [
        ...prev,
        {
          kpi,
          input: {
            kpi_id: kpi.id,
            value: 0,
            notes: null,
          },
        },
      ];
    });
  };

  const handleUpdateKpi = useCallback(
    (kpiId: string, updates: Partial<StandupKpiInputType>) => {
      setLinkedKpis((prev) =>
        prev.map((lk) =>
          lk.kpi.id === kpiId
            ? { ...lk, input: { ...lk.input, ...updates } }
            : lk,
        ),
      );
    },
    [],
  );

  const handleRemoveKpi = (kpiId: string) => {
    setLinkedKpis((prev) => prev.filter((lk) => lk.kpi.id !== kpiId));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Validate: need at least one task, KPI, or some text
    const hasLinkedTasks = linkedTasks.length > 0;
    const hasLinkedKpis = linkedKpis.length > 0;
    const hasText = yesterday.trim() || today.trim();

    if (!hasLinkedTasks && !hasLinkedKpis && !hasText) {
      setError(
        "Please select at least one task/KPI or add notes about your work",
      );
      return;
    }

    // Validate: if any task is marked as blocked, it needs a blocker title
    const blockedWithoutTitle = linkedTasks.find(
      (lt) =>
        lt.input.new_status === "blocked" && !lt.input.blocker_title?.trim(),
    );
    if (blockedWithoutTitle) {
      setError(
        `Please provide a blocker description for "${blockedWithoutTitle.task.title}"`,
      );
      return;
    }

    // Validate: KPIs with value of 0 should be warned (optional - could be valid)
    const kpiWithZeroValue = linkedKpis.find((lk) => lk.input.value === 0);
    if (kpiWithZeroValue) {
      // This is a soft warning - allow submission but could prompt
      // For now we allow it since 0 could be a valid measurement
    }

    setLoading(true);
    setError(null);

    const formData = {
      yesterday: yesterday.trim() || undefined,
      today: today.trim() || undefined,
      notes: notes.trim() || undefined,
      mood,
      tasks: linkedTasks.map((lt) => lt.input),
      kpi_measurements: linkedKpis.map((lk) => lk.input),
    };

    const result =
      editMode && standupId
        ? await updateStandupWithTasks(standupId, formData)
        : await createStandupWithTasks(formData);

    setLoading(false);

    if (!result.success) {
      setError(result.error);
      return;
    }

    router.push(`/org/${orgSlug}/standups`);
    router.refresh();
  };

  const handleCancel = () => {
    router.push(`/org/${orgSlug}/standups`);
  };

  return (
    <form onSubmit={handleSubmit} className="md:h-[calc(100vh-8rem)]">
      <div className="flex flex-col-reverse md:flex-row gap-4 md:gap-6 md:h-full">
        {/* Main Content - Shows second on mobile (but renders below picker) */}
        <div className="flex-1 space-y-4 md:space-y-6 md:overflow-y-auto md:pr-2">
          {/* Selected Tasks */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-lg flex items-center gap-2">
                <ListTodo className="h-5 w-5" />
                Selected {tP} ({linkedTasks.length})
              </CardTitle>
            </CardHeader>
            <CardContent>
              {linkedTasks.length === 0 ? (
                <p className="text-sm text-muted-foreground py-4 text-center">
                  Select tasks from the sidebar to include in your standup
                </p>
              ) : (
                <div className="space-y-3">
                  {linkedTasks.map((lt) => (
                    <div
                      key={lt.task.id}
                      className="p-3 rounded-lg border bg-muted/30"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex-1 min-w-0">
                          <p className="font-medium truncate">
                            {lt.task.title}
                          </p>
                          <div className="flex items-center gap-2 mt-1">
                            {lt.task.sprint_name && (
                              <span className="text-xs text-muted-foreground">
                                {lt.task.sprint_name}
                              </span>
                            )}
                            <Badge
                              variant="outline"
                              className={cn(
                                "text-xs",
                                TASK_STATUS_CONFIG[lt.task.status]?.color,
                              )}
                            >
                              {(TASK_STATUS_CONFIG[(lt.task.status) as keyof typeof TASK_STATUS_CONFIG]?.label ?? lt.task.status)}
                            </Badge>
                          </div>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6 shrink-0"
                          onClick={() => handleRemoveTask(lt.task.id)}
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                      {/* Task options */}
                      <div className="flex flex-wrap items-center gap-4 mt-3 text-sm">
                        <label className="flex items-center gap-2">
                          <Checkbox
                            checked={lt.input.worked_yesterday}
                            onCheckedChange={(checked) =>
                              handleUpdateTask(lt.task.id, {
                                worked_yesterday: !!checked,
                              })
                            }
                          />
                          <span className="text-muted-foreground">
                            Worked yesterday
                          </span>
                        </label>
                        <label className="flex items-center gap-2">
                          <Checkbox
                            checked={lt.input.working_today}
                            onCheckedChange={(checked) =>
                              handleUpdateTask(lt.task.id, {
                                working_today: !!checked,
                              })
                            }
                          />
                          <span className="text-muted-foreground">
                            Working today
                          </span>
                        </label>
                        <div className="flex items-center gap-2">
                          <span className="text-muted-foreground">Status:</span>
                          <Select
                            value={lt.input.new_status ?? "no_change"}
                            onValueChange={(value) => {
                              if (
                                value === lt.input.new_status ||
                                (value === "no_change" && !lt.input.new_status)
                              ) {
                                return; // No actual change
                              }
                              handleUpdateTask(lt.task.id, {
                                new_status:
                                  value === "no_change"
                                    ? null
                                    : (value as TaskStatus),
                                // Clear blocker fields if not blocked
                                ...(value !== "blocked" && {
                                  blocker_title: undefined,
                                }),
                              });
                            }}
                          >
                            <SelectTrigger className="h-7 w-[140px] text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="no_change">
                                No change
                              </SelectItem>
                              {Object.entries(TASK_STATUS_CONFIG).map(([value, c]) => ({ value, label: c.label })).map(
                                (opt) => (
                                  <SelectItem key={opt.value} value={opt.value}>
                                    {opt.label}
                                  </SelectItem>
                                ),
                              )}
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                      {/* Blocker input when status is blocked */}
                      {lt.input.new_status === "blocked" && (
                        <div className="mt-3 p-3 rounded-md bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-800">
                          <div className="flex items-center gap-2 text-red-700 dark:text-destructive mb-2">
                            <AlertTriangle className="h-4 w-4" />
                            <span className="text-sm font-medium">
                              Blocker Details
                            </span>
                          </div>
                          <Input
                            value={lt.input.blocker_title || ""}
                            onChange={(e) =>
                              handleUpdateTask(lt.task.id, {
                                blocker_title: e.target.value,
                              })
                            }
                            placeholder="What's blocking this task?"
                            className="text-sm"
                          />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Selected KPIs */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-lg flex items-center gap-2">
                <TrendingUp className="h-5 w-5" />
                {singular("KPIs")} Contributions ({linkedKpis.length})
              </CardTitle>
            </CardHeader>
            <CardContent>
              {linkedKpis.length === 0 ? (
                <p className="text-sm text-muted-foreground py-4 text-center">
                  Select {kP} from the sidebar to record your contributions
                </p>
              ) : (
                <div className="space-y-3">
                  {linkedKpis.map((lk) => (
                    <div
                      key={lk.kpi.id}
                      className="p-3 rounded-lg border bg-muted/30"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex-1 min-w-0">
                          <p className="font-medium truncate">{lk.kpi.name}</p>
                          <div className="flex items-center gap-2 mt-1 flex-wrap">
                            <span className="text-xs text-muted-foreground">
                              Target: {formatKpiTarget(lk.kpi)}
                            </span>
                            {lk.kpi.team_name && (
                              <Badge
                                variant="outline"
                                className="text-xs px-1.5 py-0"
                              >
                                {lk.kpi.team_name}
                              </Badge>
                            )}
                            <Badge
                              variant="outline"
                              className="text-xs px-1.5 py-0"
                            >
                              {KPI_FREQUENCY_CONFIG[
                                lk.kpi
                                  .frequency as keyof typeof KPI_FREQUENCY_CONFIG
                              ]?.shortLabel || lk.kpi.frequency}
                            </Badge>
                            <span className="text-xs">
                              {KPI_DIRECTION_CONFIG[
                                lk.kpi
                                  .direction as keyof typeof KPI_DIRECTION_CONFIG
                              ]?.icon || ""}
                            </span>
                          </div>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6 shrink-0"
                          onClick={() => handleRemoveKpi(lk.kpi.id)}
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                      {/* Value Input */}
                      <div className="grid grid-cols-2 gap-3 mt-3">
                        <div>
                          <label className="text-xs text-muted-foreground">
                            Your contribution
                            {lk.kpi.unit && ` (${lk.kpi.unit})`}
                          </label>
                          <Input
                            type="number"
                            step="any"
                            placeholder="Enter value"
                            value={lk.input.value || ""}
                            onChange={(e) => {
                              const val = e.target.value;
                              handleUpdateKpi(lk.kpi.id, {
                                value: val === "" ? 0 : parseFloat(val),
                              });
                            }}
                            className="mt-1 h-8"
                          />
                        </div>
                        <div>
                          <label className="text-xs text-muted-foreground">
                            Notes (optional)
                          </label>
                          <Input
                            placeholder="Context..."
                            value={lk.input.notes || ""}
                            onChange={(e) =>
                              handleUpdateKpi(lk.kpi.id, {
                                notes: e.target.value || null,
                              })
                            }
                            className="mt-1 h-8"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Notes Section */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-lg">Additional Notes</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <label className="text-sm font-medium">
                  What did you do yesterday?
                </label>
                <textarea
                  value={yesterday}
                  onChange={(e) => setYesterday(e.target.value)}
                  placeholder="Describe yesterday's accomplishments..."
                  rows={3}
                  className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm mt-1.5 resize-none focus:outline-none focus:ring-2 focus:ring-ring"
                />
              </div>

              <div>
                <label className="text-sm font-medium">
                  What will you do today?
                </label>
                <textarea
                  value={today}
                  onChange={(e) => setToday(e.target.value)}
                  placeholder="Describe today's plans..."
                  rows={3}
                  className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm mt-1.5 resize-none focus:outline-none focus:ring-2 focus:ring-ring"
                />
              </div>

              <div>
                <label className="text-sm font-medium">Other Notes</label>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Any blockers, questions, or other updates..."
                  rows={2}
                  className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm mt-1.5 resize-none focus:outline-none focus:ring-2 focus:ring-ring"
                />
              </div>
            </CardContent>
          </Card>

          {/* Mood Picker */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-lg flex items-center gap-2">
                <Smile className="h-5 w-5" />
                How are you feeling today?
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex gap-3">
                {moodEmojis.map((emoji, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setMood(i + 1)}
                    className={cn(
                      "h-12 w-12 rounded-full text-2xl transition-all",
                      mood === i + 1
                        ? cn("ring-2 ring-offset-2", moodColors[i])
                        : "hover:bg-muted",
                    )}
                    title={moodLabels[i]}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Error */}
          {error && (
            <div className="p-3 rounded-md bg-destructive/10 text-destructive text-sm">
              {error}
            </div>
          )}

          {/* Actions */}
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 sm:gap-3 pb-4">
            <Button
              type="button"
              variant="outline"
              onClick={handleCancel}
              className="w-full sm:w-auto"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={loading}
              className="w-full sm:w-auto"
            >
              {loading ? "Saving..." : editMode ? "Save" : "Submit"}
            </Button>
          </div>
        </div>

        {/* Sidebar - Shows first on mobile (picker) */}
        <div className="w-full md:w-80 shrink-0 flex flex-col overflow-hidden">
          <Card className="flex flex-col flex-1 min-h-0 max-h-[50vh] md:max-h-none">
            <Tabs defaultValue="tasks" className="flex flex-col flex-1 min-h-0">
              <CardHeader className="pb-3 shrink-0">
                <TabsList className="grid w-full grid-cols-2">
                  <TabsTrigger
                    value="tasks"
                    className="flex items-center gap-1.5"
                    data-testid="standup-tab-tasks"
                  >
                    <ListTodo className="h-4 w-4" />
                    {tP}
                    {linkedTasks.length > 0 && (
                      <Badge variant="secondary" className="h-5 px-1.5 text-xs">
                        {linkedTasks.length}
                      </Badge>
                    )}
                  </TabsTrigger>
                  <TabsTrigger
                    value="kpis"
                    className="flex items-center gap-1.5"
                  >
                    <TrendingUp className="h-4 w-4" />
                    {kP}
                    {linkedKpis.length > 0 && (
                      <Badge variant="secondary" className="h-5 px-1.5 text-xs">
                        {linkedKpis.length}
                      </Badge>
                    )}
                  </TabsTrigger>
                </TabsList>
              </CardHeader>

              {/* Tasks Tab */}
              <TabsContent
                value="tasks"
                className="flex-1 flex flex-col min-h-0 mt-0 data-[state=inactive]:hidden"
                data-testid="standup-tabpanel-tasks"
              >
                <div className="px-4 pb-3 shrink-0">
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      placeholder={`Search ${tP.toLowerCase()}...`}
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="pl-9"
                    />
                  </div>
                </div>
                <CardContent className="flex-1 overflow-y-auto p-0">
                  {filteredTasks.length === 0 ? (
                    <p className="text-sm text-muted-foreground p-4 text-center">
                      {availableTasks.length === 0
                        ? `No ${tP.toLowerCase()} assigned to you`
                        : `No ${tP.toLowerCase()} match your search`}
                    </p>
                  ) : (
                    <div className="space-y-1">
                      {/* Tasks grouped by sprint — active sprints first */}
                      {Object.entries(tasksBySprint.grouped)
                        .sort(([, a], [, b]) => {
                          const aActive = a.some(
                            (t) => t.sprint_status === "active",
                          )
                            ? 0
                            : 1;
                          const bActive = b.some(
                            (t) => t.sprint_status === "active",
                          )
                            ? 0
                            : 1;
                          return aActive - bActive;
                        })
                        .map(([sprintName, tasks]) => {
                          const isActive = tasks.some(
                            (t) => t.sprint_status === "active",
                          );
                          return (
                            <div key={sprintName}>
                              <div className="px-4 py-2 bg-muted/50 text-xs font-medium text-muted-foreground sticky top-0">
                                {sprintName}
                                {isActive && (
                                  <span className="ml-2 text-[10px] text-success font-semibold">
                                    ● Active
                                  </span>
                                )}
                              </div>
                              {tasks.map((task) => (
                                <TaskItem
                                  key={task.id}
                                  task={task}
                                  isSelected={selectedTaskIds.has(task.id)}
                                  onToggle={() => handleToggleTask(task)}
                                />
                              ))}
                            </div>
                          );
                        })}

                      {/* Tasks without sprint */}
                      {tasksBySprint.noSprint.length > 0 && (
                        <div>
                          <div className="px-4 py-2 bg-muted/50 text-xs font-medium text-muted-foreground sticky top-0">
                            No {singular("Sprints")}
                          </div>
                          {tasksBySprint.noSprint.map((task) => (
                            <TaskItem
                              key={task.id}
                              task={task}
                              isSelected={selectedTaskIds.has(task.id)}
                              onToggle={() => handleToggleTask(task)}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </CardContent>
              </TabsContent>

              {/* KPIs Tab */}
              <TabsContent
                value="kpis"
                className="flex-1 flex flex-col min-h-0 mt-0 data-[state=inactive]:hidden"
              >
                <CardContent className="flex-1 overflow-y-auto p-0">
                  {availableKpis.length === 0 ? (
                    <p className="text-sm text-muted-foreground p-4 text-center">
                      No {kP} assigned to you or your teams
                    </p>
                  ) : (
                    <div className="space-y-1">
                      {/* Personal/Owned KPIs */}
                      {kpisByTeam.personal.length > 0 && (
                        <div>
                          <div className="px-4 py-2 bg-muted/50 text-xs font-medium text-muted-foreground sticky top-0">
                            Your {kP}
                          </div>
                          {kpisByTeam.personal.map((kpi) => (
                            <KpiItem
                              key={kpi.id}
                              kpi={kpi}
                              isSelected={selectedKpiIds.includes(kpi.id)}
                              onToggle={() => handleToggleKpi(kpi)}
                            />
                          ))}
                        </div>
                      )}

                      {/* Team KPIs */}
                      {Object.entries(kpisByTeam.grouped).map(
                        ([teamName, kpis]) => (
                          <div key={teamName}>
                            <div className="px-4 py-2 bg-muted/50 text-xs font-medium text-muted-foreground sticky top-0">
                              {teamName}
                            </div>
                            {kpis.map((kpi) => (
                              <KpiItem
                                key={kpi.id}
                                kpi={kpi}
                                isSelected={selectedKpiIds.includes(kpi.id)}
                                onToggle={() => handleToggleKpi(kpi)}
                              />
                            ))}
                          </div>
                        ),
                      )}
                    </div>
                  )}
                </CardContent>
              </TabsContent>
            </Tabs>
          </Card>
        </div>
      </div>
    </form>
  );
}

// Simple check indicator (avoids Radix Checkbox infinite loop issues)
function CheckIndicator({ checked }: { checked: boolean }) {
  return (
    <div
      className={cn(
        "h-4 w-4 shrink-0 rounded-sm border border-primary mt-0.5",
        checked && "bg-primary text-primary-foreground",
      )}
    >
      {checked && (
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-4 w-4"
        >
          <polyline points="20 6 9 17 4 12" />
        </svg>
      )}
    </div>
  );
}

// Task item component for sidebar
function TaskItem({
  task,
  isSelected,
  onToggle,
}: {
  task: AssignedTaskOption;
  isSelected: boolean;
  onToggle: () => void;
}) {
  return (
    <div
      className={cn(
        "flex items-start gap-3 px-4 py-2.5 cursor-pointer hover:bg-muted/50 transition-colors",
        isSelected && "bg-primary/5",
      )}
      onClick={onToggle}
      role="button"
      tabIndex={0}
    >
      <CheckIndicator checked={isSelected} />
      <div className="flex-1 min-w-0">
        <p className={cn("text-sm truncate", isSelected && "font-medium")}>
          {task.title}
        </p>
        <div className="flex items-center gap-2 mt-1">
          <Badge
            variant="outline"
            className={cn(
              "text-xs px-1.5 py-0",
              TASK_STATUS_CONFIG[task.status]?.color,
            )}
          >
            {(TASK_STATUS_CONFIG[(task.status) as keyof typeof TASK_STATUS_CONFIG]?.label ?? task.status)}
          </Badge>
          <Badge
            variant="outline"
            className={cn(
              "text-xs px-1.5 py-0",
              TASK_PRIORITY_CONFIG[task.priority]?.color,
            )}
          >
            {task.priority.toUpperCase()}
          </Badge>
        </div>
      </div>
    </div>
  );
}

// KPI item component for sidebar
function KpiItem({
  kpi,
  isSelected,
  onToggle,
}: {
  kpi: KpiOption;
  isSelected: boolean;
  onToggle: () => void;
}) {
  return (
    <div
      className={cn(
        "flex items-start gap-3 px-4 py-2.5 cursor-pointer hover:bg-muted/50 transition-colors",
        isSelected && "bg-primary/5",
      )}
      onClick={onToggle}
      role="button"
      tabIndex={0}
    >
      <CheckIndicator checked={isSelected} />
      <div className="flex-1 min-w-0">
        <p className={cn("text-sm truncate", isSelected && "font-medium")}>
          {kpi.name}
        </p>
        <div className="flex items-center gap-2 mt-1 flex-wrap">
          <span className="text-xs text-muted-foreground">
            Target: {formatKpiTarget(kpi)}
          </span>
          <Badge variant="outline" className="text-xs px-1.5 py-0">
            {KPI_FREQUENCY_CONFIG[
              kpi.frequency as keyof typeof KPI_FREQUENCY_CONFIG
            ]?.shortLabel || kpi.frequency}
          </Badge>
          <span className="text-xs">
            {KPI_DIRECTION_CONFIG[
              kpi.direction as keyof typeof KPI_DIRECTION_CONFIG
            ]?.icon || ""}
          </span>
        </div>
      </div>
    </div>
  );
}
