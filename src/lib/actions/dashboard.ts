"use server";

import { createAdminClient } from "@/lib/supabase/server";
import { getEffectiveOrgId } from "./organizations";
import {
  calculateKRProgressFromTasks,
  calculateOKRProgressFromKRs,
} from "@/lib/utils/progress-helpers";

export interface DashboardStats {
  okrProgress: number;
  openTasks: number;
  blockers: number;
  activeOKRs: number;
}

export interface DashboardOKR {
  id: string;
  objective: string;
  progress_percent: number;
  type: "company" | "team";
  team_id?: string;
  team_name?: string;
  key_results: {
    id: string;
    title: string;
    owner_name: string | null;
    progress: number;
    task_count: number;
    done_count: number;
  }[];
}

export interface TeamOverview {
  id: string;
  name: string;
  slug: string;
  type: string;
  okr_progress: number;
  okr_count: number;
  open_tasks: number;
  blocker_count: number;
  active_sprint: {
    id: string;
    name: string;
    start_date: string;
    end_date: string;
    progress: number;
    task_counts: {
      backlog: number;
      todo: number;
      in_progress: number;
      done: number;
    };
  } | null;
  member_count: number;
  standups_today: number;
}

export interface DashboardBlocker {
  id: string;
  title: string;
  priority: string;
  days_open: number;
  owner_name: string | null;
}

export interface StandupStatus {
  person_id: string;
  name: string;
  submitted: boolean;
  mood: number | null;
  team_ids: string[];
}

/**
 * Optimized: Fetch ALL dashboard data in a single function with batched queries
 */
export async function getDashboardData(orgIdOverride?: string): Promise<{
  stats: DashboardStats;
  okrs: DashboardOKR[];
  blockers: DashboardBlocker[];
  standups: StandupStatus[];
  teamsOverview: TeamOverview[];
}> {
  const supabase = await createAdminClient();
  const orgId = orgIdOverride || (await getEffectiveOrgId());

  if (!orgId) {
    return {
      stats: { okrProgress: 0, openTasks: 0, blockers: 0, activeOKRs: 0 },
      okrs: [],
      blockers: [],
      standups: [],
      teamsOverview: [],
    };
  }

  const today = new Date().toISOString().split("T")[0];

  // Execute ALL queries in parallel - single batch
  const [
    teamsResult,
    companyOKRsResult,
    teamOKRsResult,
    sprintsResult,
    tasksResult,
    blockersResult,
    personTeamsResult,
    peopleResult,
    standupsResult,
    openTasksCountResult,
  ] = await Promise.all([
    // 1. All teams
    supabase
      .from("teams")
      .select("id, name, slug, type")
      .eq("org_id", orgId)
      .eq("is_active", true)
      .order("name"),

    // 2. Company OKRs with KRs and tasks
    supabase
      .from("company_okrs")
      .select(
        `
        id, objective,
        key_results:company_key_results(
          id, title,
          owner:people(name),
          tasks:tasks(status)
        )
      `,
      )
      .eq("org_id", orgId)
      .eq("status", "active")
      .is("archived_at", null),

    // 3. Team OKRs with KRs and tasks
    supabase
      .from("team_okrs")
      .select(
        `
        id, objective, team_id,
        team:teams(id, name),
        key_results:team_key_results(
          id, title,
          owner:people(name),
          tasks:tasks(status)
        )
      `,
      )
      .eq("org_id", orgId)
      .eq("status", "active")
      .is("archived_at", null),

    // 4. Only ACTIVE sprints (dashboard only needs these)
    supabase
      .from("sprints")
      .select("id, name, status, team_id, start_date, end_date")
      .eq("org_id", orgId)
      .eq("status", "active")
      .is("archived_at", null),

    // 5. Tasks — only ones tied to an active sprint, plus open backlog counts via aggregation
    //    below. Pulling the full 1000+ row list just to count statuses was the
    //    single biggest dashboard query, so we scope this down.
    supabase
      .from("tasks")
      .select("id, status, sprint_id, team_id")
      .eq("org_id", orgId)
      .is("archived_at", null)
      .not("sprint_id", "is", null),

    // 6. All blockers
    supabase
      .from("blockers")
      .select(
        `
        id, title, priority, created_at,
        blocked_team_id, blocking_team_id,
        owner:people(name)
      `,
      )
      .eq("org_id", orgId)
      .is("resolved_at", null)
      .is("archived_at", null)
      .order("priority", { ascending: true })
      .order("created_at", { ascending: true }),

    // 7. Person-team memberships
    supabase
      .from("person_teams")
      .select("person_id, team_id")
      .is("left_team_at", null),

    // 8. All active people
    supabase
      .from("people")
      .select("id, name")
      .eq("org_id", orgId)
      .eq("is_active", true)
      .order("name"),

    // 9. Today's standups
    supabase
      .from("standups")
      .select("person_id, mood")
      .eq("date", today)
      .is("archived_at", null),

    // 10. Open task count (head-only, DB aggregation — no rows shipped)
    supabase
      .from("tasks")
      .select("id", { count: "exact", head: true })
      .eq("org_id", orgId)
      .is("archived_at", null)
      .in("status", ["todo", "in_progress"]),
  ]);

  const teams = teamsResult.data || [];
  const companyOKRs = companyOKRsResult.data || [];
  const teamOKRs = teamOKRsResult.data || [];
  const sprints = sprintsResult.data || [];
  const tasks = tasksResult.data || [];
  const blockers = blockersResult.data || [];
  const personTeams = personTeamsResult.data || [];
  const people = peopleResult.data || [];
  const standups = standupsResult.data || [];

  // Build lookup maps for O(1) access
  const sprintsByTeam = new Map<string, typeof sprints>();
  sprints.forEach((s) => {
    const existing = sprintsByTeam.get(s.team_id) || [];
    existing.push(s);
    sprintsByTeam.set(s.team_id, existing);
  });

  const tasksBySprint = new Map<string, typeof tasks>();
  tasks.forEach((t) => {
    if (t.sprint_id) {
      const existing = tasksBySprint.get(t.sprint_id) || [];
      existing.push(t);
      tasksBySprint.set(t.sprint_id, existing);
    }
  });

  const membersByTeam = new Map<string, string[]>();
  const teamsByPerson = new Map<string, string[]>();
  personTeams.forEach((pt) => {
    const existing = membersByTeam.get(pt.team_id) || [];
    existing.push(pt.person_id);
    membersByTeam.set(pt.team_id, existing);

    const personTeamIds = teamsByPerson.get(pt.person_id) || [];
    personTeamIds.push(pt.team_id);
    teamsByPerson.set(pt.person_id, personTeamIds);
  });

  const standupMap = new Map(standups.map((s) => [s.person_id, s.mood]));

  // Helper to calculate OKR progress from KRs
  const calcOKRProgress = (krs: { tasks: { status: string }[] | null }[]) => {
    if (!krs || krs.length === 0) return 0;
    return calculateOKRProgressFromKRs(krs);
  };

  // ===== BUILD OKRS LIST =====
  const okrsList: DashboardOKR[] = [];

  // Company OKRs (limit 3 for display)
  companyOKRs.slice(0, 3).forEach((okr) => {
    const keyResults = (okr.key_results || []).map((kr) => {
      const owner = Array.isArray(kr.owner) ? kr.owner[0] : kr.owner;
      const krTasks = (kr.tasks as { status: string }[]) || [];
      const { progress, done, total } = calculateKRProgressFromTasks(krTasks);
      return {
        id: kr.id,
        title: kr.title,
        owner_name: owner?.name || null,
        progress,
        task_count: total,
        done_count: done,
      };
    });

    okrsList.push({
      id: okr.id,
      objective: okr.objective,
      progress_percent: calcOKRProgress(
        okr.key_results as { tasks: { status: string }[] }[],
      ),
      type: "company",
      key_results: keyResults,
    });
  });

  // Team OKRs (process all - client side filters by team)
  teamOKRs.forEach((okr) => {
    const team = Array.isArray(okr.team) ? okr.team[0] : okr.team;
    const keyResults = (okr.key_results || []).map((kr) => {
      const owner = Array.isArray(kr.owner) ? kr.owner[0] : kr.owner;
      const krTasks = (kr.tasks as { status: string }[]) || [];
      const { progress, done, total } = calculateKRProgressFromTasks(krTasks);
      return {
        id: kr.id,
        title: kr.title,
        owner_name: owner?.name || null,
        progress,
        task_count: total,
        done_count: done,
      };
    });

    okrsList.push({
      id: okr.id,
      objective: okr.objective,
      progress_percent: calcOKRProgress(
        okr.key_results as { tasks: { status: string }[] }[],
      ),
      type: "team",
      team_id: okr.team_id,
      team_name: team?.name || undefined,
      key_results: keyResults,
    });
  });

  // ===== BUILD STATS =====
  const allOKRProgress = [
    ...companyOKRs.map((o) =>
      calcOKRProgress(o.key_results as { tasks: { status: string }[] }[]),
    ),
    ...teamOKRs.map((o) =>
      calcOKRProgress(o.key_results as { tasks: { status: string }[] }[]),
    ),
  ];
  const avgOKRProgress =
    allOKRProgress.length > 0
      ? Math.round(
          allOKRProgress.reduce((sum, p) => sum + p, 0) / allOKRProgress.length,
        )
      : 0;

  const openTasksCount = openTasksCountResult.count || 0;

  const stats: DashboardStats = {
    okrProgress: avgOKRProgress,
    openTasks: openTasksCount,
    blockers: blockers.length,
    activeOKRs: companyOKRs.length + teamOKRs.length,
  };

  // ===== BUILD BLOCKERS LIST =====
  const blockersList: DashboardBlocker[] = blockers.slice(0, 5).map((b) => {
    const owner = Array.isArray(b.owner) ? b.owner[0] : b.owner;
    return {
      id: b.id,
      title: b.title,
      priority: b.priority,
      days_open: Math.floor(
        (Date.now() - new Date(b.created_at).getTime()) / (1000 * 60 * 60 * 24),
      ),
      owner_name: owner?.name || null,
    };
  });

  // ===== BUILD STANDUPS LIST =====
  const standupsList: StandupStatus[] = people.map((p) => ({
    person_id: p.id,
    name: p.name,
    submitted: standupMap.has(p.id),
    mood: standupMap.get(p.id) || null,
    team_ids: teamsByPerson.get(p.id) || [],
  }));

  // ===== BUILD TEAMS OVERVIEW =====
  const teamsOverview: TeamOverview[] = teams.map((team) => {
    // Team OKRs
    const teamOkrs = teamOKRs.filter((o) => o.team_id === team.id);
    let okrProgress = 0;
    if (teamOkrs.length > 0) {
      const progresses = teamOkrs.map((o) =>
        calcOKRProgress(o.key_results as { tasks: { status: string }[] }[]),
      );
      okrProgress = Math.round(
        progresses.reduce((sum, p) => sum + p, 0) / progresses.length,
      );
    }

    // Team sprints and tasks
    const teamSprints = sprintsByTeam.get(team.id) || [];
    const teamSprintIds = teamSprints.map((s) => s.id);
    let openTasks = 0;
    let activeSprint: TeamOverview["active_sprint"] = null;

    // Count tasks across all team sprints
    teamSprintIds.forEach((sprintId) => {
      const sprintTasks = tasksBySprint.get(sprintId) || [];
      openTasks += sprintTasks.filter(
        (t) => t.status === "todo" || t.status === "in_progress",
      ).length;
    });

    // Find active sprint
    const active = teamSprints.find((s) => s.status === "active");
    if (active) {
      const sprintTasks = tasksBySprint.get(active.id) || [];
      const taskCounts = { backlog: 0, todo: 0, in_progress: 0, done: 0 };
      sprintTasks.forEach((t) => {
        if (t.status in taskCounts) {
          taskCounts[t.status as keyof typeof taskCounts]++;
        }
      });
      const total = sprintTasks.length;
      const done = taskCounts.done;
      const progress = total > 0 ? Math.round((done / total) * 100) : 0;

      activeSprint = {
        id: active.id,
        name: active.name,
        start_date: active.start_date,
        end_date: active.end_date,
        progress,
        task_counts: taskCounts,
      };
    }

    // Blocker count
    const teamBlockerCount = blockers.filter(
      (b) => b.blocked_team_id === team.id || b.blocking_team_id === team.id,
    ).length;

    // Member count and standups
    const teamMemberIds = membersByTeam.get(team.id) || [];
    const standupsToday = teamMemberIds.filter((id) =>
      standupMap.has(id),
    ).length;

    return {
      id: team.id,
      name: team.name,
      slug: team.slug,
      type: team.type,
      okr_progress: okrProgress,
      okr_count: teamOkrs.length,
      open_tasks: openTasks,
      blocker_count: teamBlockerCount,
      active_sprint: activeSprint,
      member_count: teamMemberIds.length,
      standups_today: standupsToday,
    };
  });

  return {
    stats,
    okrs: okrsList,
    blockers: blockersList,
    standups: standupsList,
    teamsOverview,
  };
}

// Keep these for backwards compatibility / individual use
export async function getDashboardStats(
  orgIdOverride?: string,
): Promise<DashboardStats> {
  const data = await getDashboardData(orgIdOverride);
  return data.stats;
}

export async function getDashboardOKRs(
  orgIdOverride?: string,
): Promise<DashboardOKR[]> {
  const data = await getDashboardData(orgIdOverride);
  return data.okrs;
}

export async function getDashboardBlockers(
  orgIdOverride?: string,
): Promise<DashboardBlocker[]> {
  const data = await getDashboardData(orgIdOverride);
  return data.blockers;
}

export async function getTodayStandups(
  orgIdOverride?: string,
): Promise<StandupStatus[]> {
  const data = await getDashboardData(orgIdOverride);
  return data.standups;
}

export async function getTeamsOverview(
  orgIdOverride?: string,
): Promise<TeamOverview[]> {
  const data = await getDashboardData(orgIdOverride);
  return data.teamsOverview;
}

// This is no longer needed - sprint data is included in teamsOverview
export async function getTeamActiveSprint(
  teamId: string,
): Promise<TeamOverview["active_sprint"]> {
  // For backwards compatibility, but should use getDashboardData instead
  const supabase = await createAdminClient();

  const { data: sprint } = await supabase
    .from("sprints")
    .select("id, name, start_date, end_date")
    .eq("team_id", teamId)
    .eq("status", "active")
    .is("archived_at", null)
    .single();

  if (!sprint) return null;

  const { data: tasks } = await supabase
    .from("tasks")
    .select("status")
    .eq("sprint_id", sprint.id)
    .is("archived_at", null);

  const taskCounts = { backlog: 0, todo: 0, in_progress: 0, done: 0 };
  (tasks || []).forEach((t) => {
    if (t.status in taskCounts) {
      taskCounts[t.status as keyof typeof taskCounts]++;
    }
  });

  const total = (tasks || []).length;
  const progress = total > 0 ? Math.round((taskCounts.done / total) * 100) : 0;

  return {
    id: sprint.id,
    name: sprint.name,
    start_date: sprint.start_date,
    end_date: sprint.end_date,
    progress,
    task_counts: taskCounts,
  };
}
