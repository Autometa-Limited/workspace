"use server";

import { revalidatePath, unstable_cache, updateTag } from "next/cache";
import { createAdminClient } from "@/lib/supabase/server";
import { getEffectiveOrgId } from "./organizations";
import { getCurrentUser } from "@/lib/data/common";
import { getUserVisibleTeams } from "./teams";
import { isOrgOwner } from "@/lib/permissions";
import {
  CreateSprintSchema,
  UpdateSprintSchema,
} from "@/lib/validations/sprints";
import {
  type ActionResult,
  success,
  error,
  getPostgresErrorMessage,
} from "@/lib/types/actions";
import {
  Sprint,
  SprintWithRelations,
  SprintWithTasks,
  StatusCounts,
} from "@/lib/types/sprints";
import { TaskWithRelations, TaskStatus } from "@/lib/types/tasks";
import { userToCore } from "@/lib/core/context";
import {
  getSprintsCore,
  getSprintByIdCore,
  createSprintCore,
  updateSprintCore,
  startSprintCore,
  completeSprintCore,
  cancelSprintCore,
  deleteSprintCore,
} from "@/lib/core/sprints";
import { createNotification } from "./notifications";

// Org-level sprints cache. Sprint metadata (name, dates, status, team) and
// task counts are cached for 60s — short enough that task-mutation churn
// won't show wildly stale counts, long enough to skip the cross-region
// roundtrip on rapid page navigations between sprint pages.
//
// We cache the unfiltered fetch (one entry per (orgId, teamId)). Non-owner
// team-scoped filtering runs outside the cache, mirroring the OKR pattern.
const cachedSprintsByOrg = unstable_cache(
  async (
    orgId: string,
    teamId: string | null,
  ): Promise<SprintWithRelations[]> => {
    const supabase = await createAdminClient();
    // Replicate getSprintsCore's join/order without the role gate — that
    // gate runs in the wrapper below against the live ctx.
    let query = supabase
      .from("sprints")
      .select(
        `
        *,
        team:teams(id, name, slug)
      `,
      )
      .eq("org_id", orgId)
      .is("archived_at", null);
    if (teamId) query = query.eq("team_id", teamId);

    const { data: sprints, error } = await query.order("start_date", {
      ascending: false,
    });
    if (error || !sprints) return [];

    // Defer task counts to the original helper to avoid duplicating its
    // row-level state-machine logic (active vs historical).
    const { batchCalculateSprintTaskCounts } = await import(
      "@/lib/core/helpers/task-counting"
    );
    const taskCounts = await batchCalculateSprintTaskCounts(sprints, supabase);

    return sprints.map((s) => {
      const team = Array.isArray(s.team) ? s.team[0] : s.team;
      const counts = taskCounts[s.id] || { total: 0, completed: 0 };
      return {
        ...s,
        team: team || null,
        task_count: counts.total,
        completed_task_count: counts.completed,
      } as unknown as SprintWithRelations;
    });
  },
  ["sprints-by-org"],
  { revalidate: 60, tags: ["sprints"] },
);

/**
 * Get all sprints for a team (or all teams if teamId not provided)
 * Non-owners only see sprints from their teams
 */
export async function getSprints(
  teamId?: string,
  orgIdOverride?: string,
): Promise<SprintWithRelations[]> {
  const user = await getCurrentUser();
  if (!user) return [];

  const orgId = orgIdOverride || (await getEffectiveOrgId());
  if (!orgId) return [];

  const all = await cachedSprintsByOrg(orgId, teamId ?? null);

  // Non-owners only see sprints from their teams; owners see everything.
  // Filtering in JS lets us share one cache entry across users in an org.
  if (isOrgOwner(user)) return all;
  if (teamId) {
    // Team-scoped fetch was already filtered in the SQL — but only return if
    // the user is a member.
    const userTeamIds = new Set(user.team_ids ?? []);
    return userTeamIds.has(teamId) ? all : [];
  }
  const userTeamIds = new Set(user.team_ids ?? []);
  if (userTeamIds.size === 0) return [];
  return all.filter((s) => s.team_id && userTeamIds.has(s.team_id));
}

/**
 * Get a single sprint by ID with team info
 */
export async function getSprintById(
  id: string,
): Promise<SprintWithRelations | null> {
  const supabase = await createAdminClient();

  // Use core function
  const result = await getSprintByIdCore(id, supabase);

  return result.ok ? result.data : null;
}

/**
 * Get all tasks in a sprint with relations
 */
export async function getTasksInSprint(
  sprintId: string,
): Promise<TaskWithRelations[]> {
  const supabase = await createAdminClient();

  const { data, error } = await supabase
    .from("tasks")
    .select(
      `
      *,
      assignee:people!tasks_assignee_id_fkey(id, name, avatar_url),
      sprint:sprints!tasks_sprint_id_fkey(id, name, team_id),
      team_kr:team_key_results(id, title, okr:team_okrs(id, objective, team:teams(id, name))),
      company_kr:company_key_results(id, title, okr:company_okrs(id, objective))
    `,
    )
    .eq("sprint_id", sprintId)
    .is("archived_at", null)
    .order("priority", { ascending: true })
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Error fetching sprint tasks:", error);
    return [];
  }

  return (data || []) as TaskWithRelations[];
}

/**
 * Get the active sprint for the current organization
 */
export async function getActiveSprint(): Promise<Sprint | null> {
  const supabase = await createAdminClient();
  const orgId = await getEffectiveOrgId();

  if (!orgId) return null;

  const { data, error: queryError } = await supabase
    .from("sprints")
    .select("*")
    .eq("org_id", orgId)
    .eq("status", "active")
    .is("archived_at", null)
    .order("start_date", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (queryError) {
    console.error("Error fetching active sprint:", queryError);
    return null;
  }

  return data;
}

/**
 * Get the next sprint number for a team
 */
export async function getNextSprintNumber(teamId: string): Promise<number> {
  const supabase = await createAdminClient();

  const { data } = await supabase
    .from("sprints")
    .select("number")
    .eq("team_id", teamId)
    .is("archived_at", null)
    .not("number", "is", null)
    .order("number", { ascending: false })
    .limit(1);

  const maxNumber = data?.[0]?.number || 0;
  return maxNumber + 1;
}

/**
 * Create a new sprint for a team
 */
export async function createSprint(
  input: unknown,
): Promise<ActionResult<Sprint>> {
  const parsed = CreateSprintSchema.safeParse(input);
  if (!parsed.success) {
    return error(parsed.error.issues[0].message);
  }

  const user = await getCurrentUser();
  if (!user) {
    return error("Not authenticated");
  }

  const orgId = await getEffectiveOrgId();
  if (!orgId) {
    return error("No organization context");
  }

  const supabase = await createAdminClient();
  const ctx = { ...userToCore(user), orgId };

  // Use core function
  const result = await createSprintCore(parsed.data, ctx, supabase);

  if (!result.ok) {
    return error(result.error);
  }

  revalidatePath("/sprints");
  updateTag("sprints");
  return success(result.data);
}

/**
 * Update an existing sprint
 */
export async function updateSprint(
  id: string,
  input: unknown,
): Promise<ActionResult<Sprint>> {
  const parsed = UpdateSprintSchema.safeParse(input);
  if (!parsed.success) {
    return error(parsed.error.issues[0].message);
  }

  const user = await getCurrentUser();
  if (!user) {
    return error("Not authenticated");
  }

  const orgId = await getEffectiveOrgId();
  if (!orgId) {
    return error("No organization context");
  }

  const supabase = await createAdminClient();
  const ctx = { ...userToCore(user), orgId };

  // Use core function
  const result = await updateSprintCore(id, parsed.data, ctx, supabase);

  if (!result.ok) {
    return error(result.error);
  }

  revalidatePath("/sprints");
  updateTag("sprints");
  return success(result.data);
}

/**
 * Delete a sprint
 */
export async function deleteSprint(id: string): Promise<ActionResult<void>> {
  const user = await getCurrentUser();
  if (!user) {
    return error("Not authenticated");
  }

  const orgId = await getEffectiveOrgId();
  if (!orgId) {
    return error("No organization context");
  }

  const supabase = await createAdminClient();
  const ctx = { ...userToCore(user), orgId };

  // Use core function
  const result = await deleteSprintCore(id, ctx, supabase);

  if (!result.ok) {
    return error(result.error);
  }

  revalidatePath("/sprints");
  updateTag("sprints");
  return success(undefined);
}

/**
 * Start a sprint (change status from planning to active)
 * Note: Each team can have one active sprint at a time
 */
export async function startSprint(id: string): Promise<ActionResult<Sprint>> {
  const user = await getCurrentUser();
  if (!user) {
    return error("Not authenticated");
  }

  const orgId = await getEffectiveOrgId();
  if (!orgId) {
    return error("No organization context");
  }

  const supabase = await createAdminClient();
  const ctx = { ...userToCore(user), orgId };

  // Use core function
  const result = await startSprintCore(id, ctx, supabase);

  if (!result.ok) {
    return error(result.error);
  }

  // Notify all team members that the sprint has started
  if (result.data.team_id) {
    const [{ data: teamMembers }, { data: team }, { data: taskCount }] =
      await Promise.all([
        supabase
          .from("person_teams")
          .select("person_id")
          .eq("team_id", result.data.team_id)
          .is("left_team_at", null),
        supabase
          .from("teams")
          .select("slug, name")
          .eq("id", result.data.team_id)
          .single(),
        supabase
          .from("tasks")
          .select("id", { count: "exact", head: true })
          .eq("sprint_id", id)
          .is("archived_at", null),
      ]);

    const boardLink = team?.slug
      ? `/team/${team.slug}/board`
      : `/sprints/${result.data.id}`;

    const bodyParts: string[] = [];
    if (team?.name) bodyParts.push(`Team: ${team.name}`);
    if (result.data.start_date && result.data.end_date)
      bodyParts.push(`${result.data.start_date} - ${result.data.end_date}`);
    if (taskCount !== null) bodyParts.push(`${taskCount} tasks`);

    if (teamMembers) {
      for (const member of teamMembers) {
        if (member.person_id !== ctx.personId) {
          createNotification(
            member.person_id,
            orgId,
            "sprint_starting",
            `Sprint started: ${result.data.name}`,
            bodyParts.length > 0 ? bodyParts.join(" | ") : undefined,
            boardLink,
          );
        }
      }
    }
  }

  revalidatePath("/sprints");
  updateTag("sprints");
  return success(result.data);
}

/**
 * Complete a sprint with auto-move of incomplete tasks
 */
export async function completeSprint(
  id: string,
  options?: {
    teams?: string[];
    moveIncompleteTasks?: boolean; // Default: true
    targetSprintId?: string | null; // null = auto-detect, undefined = use auto-detect
  },
): Promise<
  ActionResult<{
    sprint: Sprint;
    retroCount: number;
    movedTaskCount: number;
    targetSprintName: string | null;
    bouncingTasks: { id: string; title: string; sprintCount: number }[];
  }>
> {
  const user = await getCurrentUser();
  if (!user) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();
  const orgId = await getEffectiveOrgId();

  if (!orgId) {
    return error("No organization context");
  }

  // Use core function for main logic
  const ctx = { ...userToCore(user), orgId };
  const result = await completeSprintCore(
    id,
    {
      moveIncompleteTasks: options?.moveIncompleteTasks,
      targetSprintId: options?.targetSprintId,
    },
    ctx,
    supabase,
  );

  if (!result.ok) {
    return error(result.error);
  }

  // Create retros for specified teams (action-specific feature)
  let retroCount = 0;
  const teamsToCreateRetros = options?.teams || [];

  if (teamsToCreateRetros.length > 0) {
    for (const teamId of teamsToCreateRetros) {
      // Check if retro already exists
      const { data: existingRetro } = await supabase
        .from("sprint_retros")
        .select("id")
        .eq("sprint_id", id)
        .eq("team_id", teamId)
        .maybeSingle();

      if (!existingRetro) {
        // Create the retro
        const { error: retroError } = await supabase
          .from("sprint_retros")
          .insert({
            org_id: orgId,
            sprint_id: id,
            team_id: teamId,
            what_went_well: [],
            what_didnt_go_well: [],
            action_items: [],
            participants: [],
          });

        if (!retroError) {
          retroCount++;
        } else {
          console.error("Error creating retro for team:", teamId, retroError);
        }
      }
    }
  }

  // Notify team members that the sprint is completed
  const completedSprint = result.data.sprint;
  if (completedSprint.team_id) {
    const [{ data: teamMembers }, { data: team }] = await Promise.all([
      supabase
        .from("person_teams")
        .select("person_id")
        .eq("team_id", completedSprint.team_id)
        .is("left_team_at", null),
      supabase
        .from("teams")
        .select("slug, name")
        .eq("id", completedSprint.team_id)
        .single(),
    ]);

    const sprintLink = `/sprints/${completedSprint.id}`;
    const bodyParts: string[] = [];
    if (team?.name) bodyParts.push(`Team: ${team.name}`);
    if (result.data.movedTaskCount > 0)
      bodyParts.push(
        `${result.data.movedTaskCount} tasks moved${result.data.targetSprintName ? ` to ${result.data.targetSprintName}` : ""}`,
      );
    if (retroCount > 0) bodyParts.push(`${retroCount} retro(s) created`);

    if (teamMembers) {
      for (const member of teamMembers) {
        if (member.person_id !== ctx.personId) {
          createNotification(
            member.person_id,
            orgId,
            "sprint_completed",
            `Sprint completed: ${completedSprint.name}`,
            bodyParts.length > 0 ? bodyParts.join(" | ") : undefined,
            sprintLink,
          );
        }
      }
    }
  }

  revalidatePath("/sprints");
  updateTag("sprints");
  revalidatePath("/retros");
  revalidatePath("/tasks");

  return success({
    sprint: result.data.sprint,
    retroCount,
    movedTaskCount: result.data.movedTaskCount,
    targetSprintName: result.data.targetSprintName,
    bouncingTasks: result.data.bouncingTasks,
  });
}

/**
 * Cancel a sprint
 */
export async function cancelSprint(id: string): Promise<ActionResult<Sprint>> {
  const user = await getCurrentUser();
  if (!user) {
    return error("Not authenticated");
  }

  const orgId = await getEffectiveOrgId();
  if (!orgId) {
    return error("No organization context");
  }

  const supabase = await createAdminClient();
  const ctx = { ...userToCore(user), orgId };

  // Use core function
  const result = await cancelSprintCore(id, ctx, supabase);

  if (!result.ok) {
    return error(result.error);
  }

  revalidatePath("/sprints");
  updateTag("sprints");
  return success(result.data);
}

/**
 * Get teams that have tasks in a sprint
 */
export async function getTeamsWithTasksInSprint(
  sprintId: string,
): Promise<{ id: string; name: string; taskCount: number }[]> {
  const supabase = await createAdminClient();

  // Get tasks in this sprint that are linked to team KRs
  const { data: tasks } = await supabase
    .from("tasks")
    .select(
      `
      team_kr_id,
      team_kr:team_key_results(
        okr:team_okrs(
          team:teams(id, name)
        )
      )
    `,
    )
    .eq("sprint_id", sprintId)
    .not("team_kr_id", "is", null);

  // Get unique teams with their task counts
  const teamMap = new Map<
    string,
    { id: string; name: string; taskCount: number }
  >();

  tasks?.forEach((task) => {
    const teamKr = Array.isArray(task.team_kr) ? task.team_kr[0] : task.team_kr;
    if (!teamKr) return;

    const okr = Array.isArray(teamKr.okr) ? teamKr.okr[0] : teamKr.okr;
    if (!okr) return;

    const team = Array.isArray(okr.team) ? okr.team[0] : okr.team;
    if (!team) return;

    const existing = teamMap.get(team.id);
    if (existing) {
      existing.taskCount++;
    } else {
      teamMap.set(team.id, { id: team.id, name: team.name, taskCount: 1 });
    }
  });

  return Array.from(teamMap.values()).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
}

/**
 * Get the active sprint with its tasks for a team (for Board page)
 */
export async function getActiveSprintWithTasks(
  teamId: string,
  orgIdOverride?: string,
): Promise<{
  sprint: SprintWithRelations | null;
  tasks: TaskWithRelations[];
  assignees: { id: string; name: string; avatar_url?: string }[];
}> {
  const supabase = await createAdminClient();
  const orgId = orgIdOverride || (await getEffectiveOrgId());

  if (!orgId) return { sprint: null, tasks: [], assignees: [] };

  // Get active sprint for this team
  const { data: sprint, error: sprintError } = await supabase
    .from("sprints")
    .select(
      `
      *,
      team:teams(id, name, slug)
    `,
    )
    .eq("team_id", teamId)
    .eq("status", "active")
    .is("archived_at", null)
    .order("start_date", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (sprintError) {
    console.error("Error fetching active sprint:", sprintError);
    return { sprint: null, tasks: [], assignees: [] };
  }

  if (!sprint) {
    return { sprint: null, tasks: [], assignees: [] };
  }

  // Get tasks for this sprint with relations
  const { data: tasks, error: tasksError } = await supabase
    .from("tasks")
    .select(
      `
      *,
      assignee:people!tasks_assignee_id_fkey(id, name, avatar_url),
      sprint:sprints!tasks_sprint_id_fkey(id, name),
      team_kr:team_key_results(id, title, okr:team_okrs(id, objective, team:teams(id, name))),
      company_kr:company_key_results(id, title, okr:company_okrs(id, objective))
    `,
    )
    .eq("sprint_id", sprint.id)
    .neq("status", "cancelled")
    .is("archived_at", null)
    .order("priority", { ascending: true })
    .order("created_at", { ascending: false });

  if (tasksError) {
    console.error("Error fetching sprint tasks:", tasksError);
    return {
      sprint: { ...sprint, task_count: 0, completed_task_count: 0 },
      tasks: [],
      assignees: [],
    };
  }

  const taskList = tasks || [];
  const taskCount = taskList.length;
  const completedTaskCount = taskList.filter((t) => t.status === "done").length;

  // Get unique assignees from tasks
  const assigneeMap = new Map<
    string,
    { id: string; name: string; avatar_url?: string }
  >();
  taskList.forEach((task) => {
    if (task.assignee && !assigneeMap.has(task.assignee.id)) {
      assigneeMap.set(task.assignee.id, {
        id: task.assignee.id,
        name: task.assignee.name,
        avatar_url: task.assignee.avatar_url,
      });
    }
  });

  const team = sprint.team
    ? Array.isArray(sprint.team)
      ? sprint.team[0]
      : sprint.team
    : null;

  return {
    sprint: {
      ...sprint,
      team,
      task_count: taskCount,
      completed_task_count: completedTaskCount,
    },
    tasks: taskList as TaskWithRelations[],
    assignees: Array.from(assigneeMap.values()).sort((a, b) =>
      a.name.localeCompare(b.name),
    ),
  };
}

/**
 * Move tasks to a sprint (or remove from sprint)
 */
export async function moveTasksToSprint(
  taskIds: string[],
  sprintId: string | null,
): Promise<ActionResult<{ count: number }>> {
  if (taskIds.length === 0) {
    return error("No tasks selected");
  }

  const supabase = await createAdminClient();

  const { data, error: updateError } = await supabase
    .from("tasks")
    .update({ sprint_id: sprintId })
    .in("id", taskIds)
    .select("id");

  if (updateError) {
    console.error("Error moving tasks:", updateError);
    return error(
      getPostgresErrorMessage(updateError.code, updateError.message),
    );
  }

  revalidatePath("/board");
  revalidatePath("/backlog");
  revalidatePath("/tasks");
  revalidatePath("/sprints");
  updateTag("sprints");

  return success({ count: data?.length || 0 });
}

/**
 * Get all backlog data for a team (for Backlog page)
 */
export async function getBacklogData(
  teamId: string,
  orgIdOverride?: string,
): Promise<{
  activeSprint: SprintWithTasks | null;
  planningSprints: SprintWithTasks[];
  backlogTasks: TaskWithRelations[];
  teams: { id: string; name: string; slug: string }[];
  nextSprintNumber: number;
}> {
  const supabase = await createAdminClient();
  const orgId = orgIdOverride || (await getEffectiveOrgId());

  if (!orgId) {
    return {
      activeSprint: null,
      planningSprints: [],
      backlogTasks: [],
      teams: [],
      nextSprintNumber: 1,
    };
  }

  // Get all non-completed/cancelled sprints for this team
  const { data: sprints, error: sprintsError } = await supabase
    .from("sprints")
    .select(
      `
      *,
      team:teams(id, name, slug)
    `,
    )
    .eq("team_id", teamId)
    .is("archived_at", null)
    .in("status", ["active", "planning"])
    .order("status", { ascending: false }) // active first
    .order("start_date", { ascending: true });

  if (sprintsError) {
    console.error("Error fetching sprints:", sprintsError);
  }

  // Get all tasks for this team using the direct team_id on tasks
  const { data: allTasks, error: tasksError } = await supabase
    .from("tasks")
    .select(
      `
      *,
      assignee:people!tasks_assignee_id_fkey(id, name, avatar_url),
      team:teams!tasks_team_id_fkey(id, name),
      sprint:sprints!tasks_sprint_id_fkey(id, name, team_id),
      team_kr:team_key_results(id, title, okr:team_okrs(id, objective)),
      company_kr:company_key_results(id, title, okr:company_okrs(id, objective))
    `,
    )
    .eq("org_id", orgId)
    .eq("team_id", teamId)
    .is("archived_at", null)
    .not("status", "in", '("done","cancelled")')
    .order("priority", { ascending: true })
    .order("created_at", { ascending: false });

  if (tasksError) {
    console.error("Error fetching tasks:", tasksError);
  }

  const taskList = (allTasks || []) as TaskWithRelations[];

  // Group tasks by sprint
  const tasksBySprint = new Map<string | null, TaskWithRelations[]>();
  taskList.forEach((task) => {
    const key = task.sprint_id;
    if (!tasksBySprint.has(key)) {
      tasksBySprint.set(key, []);
    }
    tasksBySprint.get(key)!.push(task);
  });

  // Calculate status counts
  const calculateStatusCounts = (tasks: TaskWithRelations[]): StatusCounts => {
    const counts: StatusCounts = {
      backlog: 0,
      todo: 0,
      in_progress: 0,
      blocked: 0,
      in_review: 0,
      done: 0,
    };
    tasks.forEach((task) => {
      if (task.status in counts) {
        counts[task.status as keyof StatusCounts]++;
      }
    });
    return counts;
  };

  // Build sprint objects with tasks and stats
  const sprintsWithTasks: SprintWithTasks[] = (sprints || []).map((sprint) => {
    const tasks = tasksBySprint.get(sprint.id) || [];
    const team = sprint.team
      ? Array.isArray(sprint.team)
        ? sprint.team[0]
        : sprint.team
      : null;
    return {
      ...sprint,
      team,
      tasks,
      task_count: tasks.length,
      completed_task_count: tasks.filter((t) => t.status === "done").length,
      status_counts: calculateStatusCounts(tasks),
    };
  });

  // Get teams visible to current user (filtered by membership for non-owners)
  const teams = await getUserVisibleTeams();

  // Get next sprint number for this team
  const { data: maxSprintData } = await supabase
    .from("sprints")
    .select("number")
    .eq("team_id", teamId)
    .is("archived_at", null)
    .not("number", "is", null)
    .order("number", { ascending: false })
    .limit(1);

  const nextSprintNumber = (maxSprintData?.[0]?.number || 0) + 1;

  return {
    activeSprint: sprintsWithTasks.find((s) => s.status === "active") || null,
    planningSprints: sprintsWithTasks.filter((s) => s.status === "planning"),
    backlogTasks: tasksBySprint.get(null) || [],
    teams: teams || [],
    nextSprintNumber,
  };
}
