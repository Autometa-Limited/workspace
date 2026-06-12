"use server";

import { createAdminClient } from "@/lib/supabase/server";
import { getEffectiveOrgId } from "./organizations";
import { getCurrentUser } from "@/lib/data/common";
import { isOrgOwner } from "@/lib/permissions";

export interface AnalyticsData {
  overview: {
    total_tasks: number;
    completed_tasks: number;
    open_blockers: number;
    active_sprints: number;
    team_count: number;
    people_count: number;
  };
  task_status_breakdown: {
    status: string;
    count: number;
  }[];
  tasks_by_priority: {
    priority: string;
    count: number;
  }[];
  tasks_by_team: {
    team_name: string;
    count: number;
  }[];
  okr_progress: {
    type: "company" | "team";
    objective: string;
    progress: number;
    key_results_count: number;
  }[];
  blocker_trends: {
    date: string;
    opened: number;
    resolved: number;
  }[];
  sprint_velocity: {
    sprint_name: string;
    planned: number;
    completed: number;
    completion_rate: number;
  }[];
  standup_participation: {
    date: string;
    count: number;
    total_people: number;
  }[];
  kpi_summary: {
    name: string;
    current_value: number;
    target_value: number;
    progress: number;
    status: "on_track" | "at_risk" | "behind";
  }[];
}

export async function getAnalyticsData(): Promise<AnalyticsData | null> {
  const user = await getCurrentUser();
  if (!user || !isOrgOwner(user)) {
    return null;
  }

  const supabase = await createAdminClient();
  const orgId = await getEffectiveOrgId();

  if (!orgId) return null;

  // Fetch all data in parallel
  const [
    tasksResult,
    blockersResult,
    sprintsResult,
    teamsResult,
    peopleResult,
    companyOkrsResult,
    teamOkrsResult,
    kpisResult,
    standupsResult,
    measurementsResult,
  ] = await Promise.all([
    supabase
      .from("tasks")
      .select("id, status, priority, sprint_id")
      .eq("org_id", orgId)
      .is("archived_at", null),
    supabase
      .from("blockers")
      .select("id, status, created_at, resolved_at")
      .eq("org_id", orgId)
      .is("archived_at", null),
    supabase
      .from("sprints")
      .select("id, name, status, team_id")
      .eq("org_id", orgId)
      .is("archived_at", null),
    supabase
      .from("teams")
      .select("id, name")
      .eq("org_id", orgId)
      .eq("is_active", true),
    supabase
      .from("people")
      .select("id")
      .eq("org_id", orgId)
      .eq("is_active", true),
    supabase
      .from("company_okrs")
      .select("id, objective, company_key_results(current_value, target_value)")
      .eq("org_id", orgId)
      .is("archived_at", null),
    supabase
      .from("team_okrs")
      .select("id, objective, team_key_results(current_value, target_value)")
      .eq("org_id", orgId)
      .is("archived_at", null),
    supabase
      .from("kpis")
      .select("id, name, target_value, direction, is_active")
      .eq("org_id", orgId)
      .eq("is_active", true)
      .is("archived_at", null),
    supabase
      .from("standups")
      .select("id, date, person_id")
      .eq("org_id", orgId)
      .is("archived_at", null)
      .order("date", { ascending: false })
      .limit(100),
    supabase
      .from("kpi_measurements")
      .select("kpi_id, value, date")
      .order("date", { ascending: false }),
  ]);

  const tasks = tasksResult.data || [];
  const blockers = blockersResult.data || [];
  const sprints = sprintsResult.data || [];
  const teams = teamsResult.data || [];
  const people = peopleResult.data || [];
  const companyOkrs = companyOkrsResult.data || [];
  const teamOkrs = teamOkrsResult.data || [];
  const kpis = kpisResult.data || [];
  const standups = standupsResult.data || [];
  const measurements = measurementsResult.data || [];

  // Build a map of latest measurement per KPI
  const latestMeasurement = new Map<string, number>();
  for (const m of measurements) {
    if (!latestMeasurement.has(m.kpi_id)) {
      latestMeasurement.set(m.kpi_id, m.value);
    }
  }

  // Calculate overview
  const overview = {
    total_tasks: tasks.length,
    completed_tasks: tasks.filter((t) => t.status === "done").length,
    open_blockers: blockers.filter((b) => b.status !== "resolved").length,
    active_sprints: sprints.filter((s) => s.status === "active").length,
    team_count: teams.length,
    people_count: people.length,
  };

  // Task status breakdown
  const statusCounts = new Map<string, number>();
  for (const task of tasks) {
    statusCounts.set(task.status, (statusCounts.get(task.status) || 0) + 1);
  }
  const task_status_breakdown = Array.from(statusCounts.entries()).map(
    ([status, count]) => ({
      status,
      count,
    }),
  );

  // Tasks by priority
  const priorityCounts = new Map<string, number>();
  for (const task of tasks) {
    priorityCounts.set(
      task.priority,
      (priorityCounts.get(task.priority) || 0) + 1,
    );
  }
  const tasks_by_priority = Array.from(priorityCounts.entries()).map(
    ([priority, count]) => ({
      priority,
      count,
    }),
  );

  // Tasks by team (via sprint)
  const sprintTeamMap = new Map<string, string>();
  for (const sprint of sprints) {
    if (sprint.team_id) {
      const team = teams.find((t) => t.id === sprint.team_id);
      if (team) {
        sprintTeamMap.set(sprint.id, team.name);
      }
    }
  }
  const teamTaskCounts = new Map<string, number>();
  for (const task of tasks) {
    if (task.sprint_id) {
      const teamName = sprintTeamMap.get(task.sprint_id) || "Unassigned";
      teamTaskCounts.set(teamName, (teamTaskCounts.get(teamName) || 0) + 1);
    } else {
      teamTaskCounts.set(
        "No Sprint",
        (teamTaskCounts.get("No Sprint") || 0) + 1,
      );
    }
  }
  const tasks_by_team = Array.from(teamTaskCounts.entries())
    .map(([team_name, count]) => ({ team_name, count }))
    .sort((a, b) => b.count - a.count);

  // OKR progress
  const okr_progress: AnalyticsData["okr_progress"] = [];

  for (const okr of companyOkrs) {
    const krs =
      (okr.company_key_results as {
        current_value: number;
        target_value: number;
      }[]) || [];
    const avgProgress =
      krs.length > 0
        ? krs.reduce(
            (sum, kr) =>
              sum +
              (kr.target_value > 0
                ? (kr.current_value / kr.target_value) * 100
                : 0),
            0,
          ) / krs.length
        : 0;
    okr_progress.push({
      type: "company",
      objective: okr.objective,
      progress: Math.min(Math.round(avgProgress), 100),
      key_results_count: krs.length,
    });
  }

  for (const okr of teamOkrs) {
    const krs =
      (okr.team_key_results as {
        current_value: number;
        target_value: number;
      }[]) || [];
    const avgProgress =
      krs.length > 0
        ? krs.reduce(
            (sum, kr) =>
              sum +
              (kr.target_value > 0
                ? (kr.current_value / kr.target_value) * 100
                : 0),
            0,
          ) / krs.length
        : 0;
    okr_progress.push({
      type: "team",
      objective: okr.objective,
      progress: Math.min(Math.round(avgProgress), 100),
      key_results_count: krs.length,
    });
  }

  // Blocker trends (last 14 days)
  const blocker_trends: AnalyticsData["blocker_trends"] = [];
  const today = new Date();
  for (let i = 13; i >= 0; i--) {
    const date = new Date(today);
    date.setDate(date.getDate() - i);
    const dateStr = date.toISOString().split("T")[0];

    const opened = blockers.filter((b) =>
      b.created_at?.startsWith(dateStr),
    ).length;
    const resolved = blockers.filter((b) =>
      b.resolved_at?.startsWith(dateStr),
    ).length;

    blocker_trends.push({ date: dateStr, opened, resolved });
  }

  // Sprint velocity (completed sprints)
  const completedSprints = sprints.filter((s) => s.status === "completed");
  const sprint_velocity: AnalyticsData["sprint_velocity"] = [];

  for (const sprint of completedSprints.slice(0, 5)) {
    const sprintTasks = tasks.filter((t) => t.sprint_id === sprint.id);
    const completed = sprintTasks.filter((t) => t.status === "done").length;
    sprint_velocity.push({
      sprint_name: sprint.name,
      planned: sprintTasks.length,
      completed,
      completion_rate:
        sprintTasks.length > 0
          ? Math.round((completed / sprintTasks.length) * 100)
          : 0,
    });
  }

  // Standup participation (last 7 days)
  const standup_participation: AnalyticsData["standup_participation"] = [];
  for (let i = 6; i >= 0; i--) {
    const date = new Date(today);
    date.setDate(date.getDate() - i);
    const dateStr = date.toISOString().split("T")[0];

    const dayStandups = standups.filter((s) => s.date === dateStr);
    const uniquePeople = new Set(dayStandups.map((s) => s.person_id)).size;

    standup_participation.push({
      date: dateStr,
      count: uniquePeople,
      total_people: people.length,
    });
  }

  // KPI summary
  const kpi_summary: AnalyticsData["kpi_summary"] = kpis.map((kpi) => {
    const currentValue = latestMeasurement.get(kpi.id) || 0;
    const progress =
      kpi.target_value > 0
        ? Math.round((currentValue / kpi.target_value) * 100)
        : 0;

    let status: "on_track" | "at_risk" | "behind" = "on_track";
    if (progress < 50) status = "behind";
    else if (progress < 80) status = "at_risk";

    return {
      name: kpi.name,
      current_value: currentValue,
      target_value: kpi.target_value,
      progress: Math.min(progress, 100),
      status,
    };
  });

  return {
    overview,
    task_status_breakdown,
    tasks_by_priority,
    tasks_by_team,
    okr_progress,
    blocker_trends,
    sprint_velocity,
    standup_participation,
    kpi_summary,
  };
}
