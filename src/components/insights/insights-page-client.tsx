"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Header } from "@/components/layout/header";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { AnalyticsPageClient } from "@/components/analytics/analytics-page-client";
import { getChangeSummary } from "@/lib/types/activity";
import type { AnalyticsData } from "@/lib/actions/analytics";
import type { ActivityLogEntry } from "@/lib/actions/activity";
import {
  Plus,
  Pencil,
  Trash2,
  User,
  Target,
  CheckSquare,
  Calendar,
  Users,
  Flag,
  BarChart3,
  MessageSquare,
  Clock,
  X,
} from "lucide-react";

// Entity type icons
const ENTITY_ICONS: Record<string, React.ElementType> = {
  tasks: CheckSquare,
  team_okrs: Target,
  company_okrs: Target,
  team_key_results: Target,
  company_key_results: Target,
  sprints: Calendar,
  people: User,
  teams: Users,
  blockers: Flag,
  standups: MessageSquare,
  kpis: BarChart3,
  periods: Clock,
};

const ACTION_CONFIG: Record<
  string,
  { label: string; color: string; icon: React.ElementType }
> = {
  INSERT: {
    label: "Created",
    color: "bg-green-100 text-green-800",
    icon: Plus,
  },
  UPDATE: {
    label: "Updated",
    color: "bg-blue-100 text-blue-800",
    icon: Pencil,
  },
  DELETE: {
    label: "Deleted",
    color: "bg-red-100 text-red-800",
    icon: Trash2,
  },
};

function formatEntityType(type: string): string {
  return type.replace(/_/g, " ").replace(/\b\w/g, (l) => l.toUpperCase());
}

function getEntityName(
  oldValue: Record<string, unknown> | null,
  newValue: Record<string, unknown> | null,
): string {
  const value = newValue || oldValue;
  if (!value) return "Unknown";
  const nameFields = ["title", "name", "objective", "description", "email"];
  for (const field of nameFields) {
    if (value[field] && typeof value[field] === "string") {
      const name = value[field] as string;
      return name.length > 60 ? name.slice(0, 60) + "..." : name;
    }
  }
  return "Item";
}

function formatRelativeTime(dateStr: string): string {
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);
  if (diffMins < 1) return "Just now";
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatChanges(
  action: string,
  oldValue: Record<string, unknown> | null,
  newValue: Record<string, unknown> | null,
): string {
  if (action === "INSERT") return "New record created";
  if (action === "DELETE") return "Record deleted";
  const changes = getChangeSummary(oldValue, newValue);
  if (changes.length === 0) return "No changes";
  const summaries = changes.slice(0, 2).map((c) => {
    const from = String(c.from ?? "empty").slice(0, 20);
    const to = String(c.to ?? "empty").slice(0, 20);
    return `${c.field}: ${from} → ${to}`;
  });
  if (changes.length > 2) summaries.push(`+${changes.length - 2} more`);
  return summaries.join(", ");
}

interface InsightsPageClientProps {
  analyticsData: AnalyticsData | null;
  activities: ActivityLogEntry[];
  entityTypes: string[];
  actors: { id: string; name: string }[];
  initialTab: "analytics" | "activity";
  activityFilters: {
    action?: string;
    type?: string;
    user?: string;
  };
}

export function InsightsPageClient({
  analyticsData,
  activities,
  entityTypes,
  actors,
  initialTab,
  activityFilters,
}: InsightsPageClientProps) {
  const [tab, setTab] = useState(initialTab);
  const router = useRouter();
  const searchParams = useSearchParams();

  const updateActivityFilter = (key: string, value: string | null) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("tab", "activity");
    if (value && value !== "all") {
      params.set(key, value);
    } else {
      params.delete(key);
    }
    router.push(`?${params.toString()}`);
  };

  const clearActivityFilters = () => {
    router.push("?tab=activity");
  };

  const hasActivityFilters =
    activityFilters.action || activityFilters.type || activityFilters.user;

  return (
    <>
      <Header title="Insights" />
      <div className="p-6 space-y-4">
        <Tabs
          value={tab}
          onValueChange={(v) => {
            setTab(v as "analytics" | "activity");
            router.push(v === "activity" ? "?tab=activity" : "?");
          }}
        >
          <TabsList>
            <TabsTrigger value="analytics">Analytics</TabsTrigger>
            <TabsTrigger value="activity">Activity Log</TabsTrigger>
          </TabsList>
        </Tabs>

        {tab === "analytics" && (
          <>
            {analyticsData ? (
              <AnalyticsPageClient data={analyticsData} embedded />
            ) : (
              <p className="text-muted-foreground">
                Unable to load analytics data.
              </p>
            )}
          </>
        )}

        {tab === "activity" && (
          <div className="space-y-4">
            {/* Activity Filters */}
            <div className="flex flex-wrap items-center gap-3">
              <Select
                value={activityFilters.action || "all"}
                onValueChange={(v) => updateActivityFilter("action", v)}
              >
                <SelectTrigger className="w-[140px]">
                  <SelectValue placeholder="All Actions" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Actions</SelectItem>
                  <SelectItem value="INSERT">Created</SelectItem>
                  <SelectItem value="UPDATE">Updated</SelectItem>
                  <SelectItem value="DELETE">Deleted</SelectItem>
                </SelectContent>
              </Select>

              <Select
                value={activityFilters.type || "all"}
                onValueChange={(v) => updateActivityFilter("type", v)}
              >
                <SelectTrigger className="w-[160px]">
                  <SelectValue placeholder="All Types" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Types</SelectItem>
                  {entityTypes.map((type) => (
                    <SelectItem key={type} value={type}>
                      {formatEntityType(type)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={activityFilters.user || "all"}
                onValueChange={(v) => updateActivityFilter("user", v)}
              >
                <SelectTrigger className="w-[160px]">
                  <SelectValue placeholder="All Users" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Users</SelectItem>
                  {actors.map((actor) => (
                    <SelectItem key={actor.id} value={actor.id}>
                      {actor.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {hasActivityFilters && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={clearActivityFilters}
                  className="h-9 px-2 text-muted-foreground"
                >
                  <X className="h-4 w-4 mr-1" />
                  Clear
                </Button>
              )}
            </div>

            {/* Activity Table */}
            {activities.length === 0 ? (
              <div className="text-center py-12 text-muted-foreground">
                <Clock className="h-12 w-12 mx-auto mb-4 opacity-50" />
                <p>No activity found</p>
                <p className="text-sm mt-1">
                  {hasActivityFilters
                    ? "Try adjusting your filters"
                    : "Changes will appear here as they happen"}
                </p>
              </div>
            ) : (
              <div className="border rounded-lg">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-[140px]">User</TableHead>
                      <TableHead className="w-[100px]">Action</TableHead>
                      <TableHead className="w-[140px]">Type</TableHead>
                      <TableHead>Item</TableHead>
                      <TableHead className="hidden lg:table-cell">
                        Changes
                      </TableHead>
                      <TableHead className="w-[100px] text-right">
                        Time
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {activities.map((activity) => {
                      const ActionIcon =
                        ACTION_CONFIG[activity.action]?.icon || Pencil;
                      const EntityIcon =
                        ENTITY_ICONS[activity.entity_type] || CheckSquare;
                      const actionConfig = ACTION_CONFIG[activity.action];
                      const entityName = getEntityName(
                        activity.old_value,
                        activity.new_value,
                      );

                      return (
                        <TableRow key={activity.id}>
                          <TableCell className="font-medium">
                            <div className="flex items-center gap-2">
                              <div className="h-7 w-7 rounded-full bg-primary/10 flex items-center justify-center text-xs font-medium text-primary">
                                {activity.actor?.name
                                  ?.slice(0, 2)
                                  .toUpperCase() || "SY"}
                              </div>
                              <span className="truncate max-w-[80px]">
                                {activity.actor?.name || "System"}
                              </span>
                            </div>
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant="secondary"
                              className={`text-xs ${actionConfig?.color || ""}`}
                            >
                              <ActionIcon className="h-3 w-3 mr-1" />
                              {actionConfig?.label || activity.action}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-1.5 text-muted-foreground">
                              <EntityIcon className="h-4 w-4" />
                              <span className="text-sm">
                                {formatEntityType(activity.entity_type)}
                              </span>
                            </div>
                          </TableCell>
                          <TableCell>
                            <span className="text-sm">{entityName}</span>
                          </TableCell>
                          <TableCell className="hidden lg:table-cell">
                            <span className="text-xs text-muted-foreground">
                              {formatChanges(
                                activity.action,
                                activity.old_value,
                                activity.new_value,
                              )}
                            </span>
                          </TableCell>
                          <TableCell className="text-right text-xs text-muted-foreground">
                            {formatRelativeTime(activity.created_at)}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}

            <p className="text-xs text-muted-foreground text-center">
              Showing {activities.length} entries
            </p>
          </div>
        )}
      </div>
    </>
  );
}
