"use server";

import { createClient, createAdminClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { getEffectiveOrgId } from "./organizations";
import { getServerContext } from "@/lib/core/context";
import { createBlocker } from "./blockers";
import { updateTaskStatus } from "./tasks";
import {
  CreateStandupWithTasksSchema,
  StandupTaskInputSchema,
} from "@/lib/validations/standup-tasks";
import {
  type ActionResult,
  success,
  error,
  getPostgresErrorMessage,
} from "@/lib/types/actions";
import type { Standup, StandupWithTasks } from "@/lib/types/standups";
import type {
  StandupTaskWithRelations,
  AssignedTaskOption,
  KpiOption,
} from "@/lib/types/standup-tasks";
import { createMeasurementCore } from "@/lib/core/kpis";

/**
 * Get tasks assigned to current user for standup selection
 * @param overrideOrgId - Optional org ID to use instead of cookie
 */
export async function getMySprintTasks(
  overrideOrgId?: string,
): Promise<AssignedTaskOption[]> {
  const adminSupabase = await createAdminClient();

  const ctx = await getServerContext();
  if (!ctx) return [];

  const orgId = overrideOrgId || ctx.orgId;
  const person = { id: ctx.personId };

  // Get tasks assigned to user (except cancelled)
  let query = adminSupabase
    .from("tasks")
    .select(
      `
      id,
      title,
      status,
      priority,
      team_id,
      team_kr_id,
      company_kr_id,
      sprint:sprints!tasks_sprint_id_fkey(id, name, status),
      team_kr:team_key_results!tasks_team_kr_id_fkey(okr:team_okrs(status)),
      company_kr:company_key_results!tasks_company_kr_id_fkey(okr:company_okrs(status))
    `,
    )
    .eq("org_id", orgId)
    .eq("assignee_id", person.id)
    .neq("status", "cancelled")
    .is("archived_at", null);

  // Restrict to user's teams (org owners see everything assigned to them)
  if (ctx.role !== "org_owner" && ctx.teamIds.length > 0) {
    query = query.in("team_id", ctx.teamIds);
  }

  const { data, error: queryError } = await query
    .order("priority", { ascending: true })
    .order("created_at", { ascending: false });

  if (queryError) {
    console.error("Error fetching tasks:", queryError);
    return [];
  }

  const pickOne = <T>(v: T | T[] | null | undefined): T | null => {
    if (!v) return null;
    return Array.isArray(v) ? v[0] || null : v;
  };

  return (data || [])
    .filter((task) => {
      const teamKr = pickOne(task.team_kr) as { okr?: unknown } | null;
      const companyKr = pickOne(task.company_kr) as { okr?: unknown } | null;
      const teamOkr = pickOne(teamKr?.okr) as { status?: string } | null;
      const companyOkr = pickOne(companyKr?.okr) as { status?: string } | null;
      const hidden = (s?: string) => s === "closed" || s === "frozen";
      if (teamOkr && hidden(teamOkr.status)) return false;
      if (companyOkr && hidden(companyOkr.status)) return false;
      return true;
    })
    .map((task) => {
      const sprint = pickOne(task.sprint) as {
        name?: string;
        status?: string;
      } | null;
      return {
        id: task.id,
        title: task.title,
        status: task.status,
        priority: task.priority,
        sprint_name: sprint?.name || null,
        sprint_status: sprint?.status || null,
        team_id: task.team_id || null,
      };
    });
}

/**
 * Get KPIs available for current user to record
 * Returns KPIs the user owns + KPIs from their teams
 * @param overrideOrgId - Optional org ID to use instead of cookie
 */
export async function getMyKpis(overrideOrgId?: string): Promise<KpiOption[]> {
  const adminSupabase = await createAdminClient();

  const ctx = await getServerContext();
  if (!ctx) return [];

  const orgId = overrideOrgId || ctx.orgId;
  const person = { id: ctx.personId };

  // Only show KPIs owned by the current user
  const { data: kpis, error: queryError } = await adminSupabase
    .from("kpis")
    .select(
      `
      id,
      name,
      unit,
      target_value,
      frequency,
      direction,
      team:teams!kpis_team_id_fkey(id, name)
    `,
    )
    .eq("org_id", orgId)
    .eq("is_active", true)
    .eq("owner_id", person.id)
    .order("name");

  if (queryError) {
    console.error("Error fetching KPIs:", queryError);
    return [];
  }

  return (kpis || []).map((kpi) => {
    const team = kpi.team
      ? Array.isArray(kpi.team)
        ? kpi.team[0]
        : kpi.team
      : null;
    return {
      id: kpi.id,
      name: kpi.name,
      unit: kpi.unit,
      target_value: kpi.target_value,
      frequency: kpi.frequency,
      direction: kpi.direction,
      team_name: team?.name || null,
    };
  });
}

/**
 * Create standup with linked tasks
 */
export async function createStandupWithTasks(
  input: unknown,
): Promise<ActionResult<Standup>> {
  const parsed = CreateStandupWithTasksSchema.safeParse(input);
  if (!parsed.success) {
    return error(parsed.error.issues[0].message);
  }

  const adminSupabase = await createAdminClient();

  // Use getServerContext which respects the selected org from the URL/cookie
  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const person = { id: ctx.personId, org_id: ctx.orgId };

  const standupDate =
    parsed.data.date || new Date().toISOString().split("T")[0];
  const { tasks, new_blockers, kpi_measurements, ...standupData } = parsed.data;

  // If a row already exists for this (person, date) — including a previously
  // archived one — un-archive and update it instead of inserting. The unique
  // index doesn't exclude archived rows pre-migration 00109, so a soft-deleted
  // standup would otherwise raise a 23505 ("This record already exists") and
  // leave the user stuck.
  const { data: existing } = await adminSupabase
    .from("standups")
    .select("id, archived_at")
    .eq("org_id", person.org_id)
    .eq("person_id", person.id)
    .eq("date", standupDate)
    .maybeSingle();

  if (existing && !existing.archived_at) {
    return error(
      `Standup already exists for ${standupDate}. Edit the existing one instead.`,
    );
  }

  let standup: Standup;
  let standupError: { code?: string; message: string } | null = null;

  if (existing?.archived_at) {
    const { data, error: updateErr } = await adminSupabase
      .from("standups")
      .update({
        archived_at: null,
        yesterday: standupData.yesterday || null,
        today: standupData.today || null,
        notes: standupData.notes || null,
        mood: standupData.mood || null,
        submitted_at: new Date().toISOString(),
      })
      .eq("id", existing.id)
      .select(`*, person:people!person_id(id, name, avatar_url)`)
      .single();
    standup = data as Standup;
    standupError = updateErr;
    // Wipe any orphan task/KPI links left over from the archived standup —
    // the new submission replaces them.
    if (!updateErr) {
      await adminSupabase
        .from("standup_tasks")
        .delete()
        .eq("standup_id", existing.id);
      await adminSupabase
        .from("standup_kpi_measurements")
        .delete()
        .eq("standup_id", existing.id);
    }
  } else {
    const { data, error: insertErr } = await adminSupabase
      .from("standups")
      .insert({
        org_id: person.org_id,
        person_id: person.id,
        date: standupDate,
        yesterday: standupData.yesterday || null,
        today: standupData.today || null,
        notes: standupData.notes || null,
        mood: standupData.mood || null,
      })
      .select(`*, person:people!person_id(id, name, avatar_url)`)
      .single();
    standup = data as Standup;
    standupError = insertErr;
  }

  if (standupError) {
    console.error("Error creating standup:", standupError);
    return error(
      getPostgresErrorMessage(
        standupError.code ?? "",
        standupError.message,
      ),
    );
  }

  // 2. Process linked tasks
  if (tasks && tasks.length > 0) {
    for (const taskInput of tasks) {
      // Get current task status for audit
      const { data: currentTask } = await adminSupabase
        .from("tasks")
        .select("status")
        .eq("id", taskInput.task_id)
        .single();

      let blockerId: string | null = null;
      const statusBefore = currentTask?.status || null;
      let statusAfter = taskInput.new_status || null;

      // If marking as blocked, create blocker first
      if (taskInput.new_status === "blocked" && taskInput.blocker_title) {
        const blockerResult = await createBlocker({
          title: taskInput.blocker_title,
          description: taskInput.blocker_description || null,
          priority: taskInput.blocker_priority || "medium",
          task_id: taskInput.task_id,
        });

        if (blockerResult.success) {
          blockerId = blockerResult.data.id;
        }
      }

      // Update task status if changed
      if (taskInput.new_status && taskInput.new_status !== statusBefore) {
        await updateTaskStatus(taskInput.task_id, {
          status: taskInput.new_status,
        });
        statusAfter = taskInput.new_status;
      }

      // Create standup_task entry
      await adminSupabase.from("standup_tasks").insert({
        standup_id: standup.id,
        task_id: taskInput.task_id,
        worked_yesterday: taskInput.worked_yesterday,
        working_today: taskInput.working_today,
        comment: taskInput.comment || null,
        status_before: statusBefore,
        status_after: statusAfter,
        blocker_id: blockerId,
      });
    }
  }

  // 3. Create standalone blockers (not tied to tasks)
  if (new_blockers && new_blockers.length > 0) {
    for (const blockerInput of new_blockers) {
      const blockerResult = await createBlocker({
        title: blockerInput.title,
        description: blockerInput.description || null,
        priority: blockerInput.priority || "medium",
      });

      if (blockerResult.success) {
        // Link blocker to standup via standup_blockers
        await adminSupabase.from("standup_blockers").insert({
          standup_id: standup.id,
          blocker_id: blockerResult.data.id,
        });
      }
    }
  }

  // 4. Process KPI measurements (use core function directly with same ctx)
  if (kpi_measurements && kpi_measurements.length > 0) {
    for (const kpiInput of kpi_measurements) {
      const measurementResult = await createMeasurementCore(
        {
          kpi_id: kpiInput.kpi_id,
          value: kpiInput.value,
          date: standupDate,
          notes: kpiInput.notes || null,
        },
        ctx,
        adminSupabase,
      );

      if (measurementResult.ok) {
        await adminSupabase.from("standup_kpi_measurements").insert({
          standup_id: standup.id,
          kpi_measurement_id: measurementResult.data.id,
        });
      }
    }
  }

  revalidatePath("/", "layout");
  return success(standup);
}

/**
 * Get standup with all linked tasks
 */
export async function getStandupWithTasks(
  standupId: string,
): Promise<StandupTaskWithRelations[]> {
  const supabase = await createAdminClient();

  const { data, error: queryError } = await supabase
    .from("standup_tasks")
    .select(
      `
      *,
      task:tasks!standup_tasks_task_id_fkey(
        id, title, status, priority, team_id,
        sprint:sprints!tasks_sprint_id_fkey(id, name, status)
      ),
      blocker:blockers!standup_tasks_blocker_id_fkey(id, title, status)
    `,
    )
    .eq("standup_id", standupId)
    .order("created_at", { ascending: true });

  if (queryError) {
    console.error("Error fetching standup tasks:", queryError);
    return [];
  }

  return (data || []).map((st) => ({
    ...st,
    task: st.task || {
      id: "",
      title: "Unknown Task",
      status: "backlog",
      priority: "p2",
    },
    blocker: st.blocker || null,
  }));
}

/**
 * Get standups with task counts for display
 */
export async function getStandupsWithTaskCounts(options?: {
  limit?: number;
  date?: string;
}): Promise<StandupWithTasks[]> {
  const supabase = await createAdminClient();
  const ctx = await getServerContext();
  if (!ctx) return [];
  const orgId = ctx.orgId;

  let query = supabase
    .from("standups")
    .select(
      `
      *,
      person:people!person_id(id, name, avatar_url),
      standup_tasks(
        *,
        task:tasks!standup_tasks_task_id_fkey(
          id, title, status, priority,
          sprint:sprints!tasks_sprint_id_fkey(id, name, status)
        ),
        blocker:blockers!standup_tasks_blocker_id_fkey(id, title, status)
      )
    `,
    )
    .eq("org_id", orgId)
    .order("date", { ascending: false })
    .order("submitted_at", { ascending: false });

  if (options?.limit) {
    query = query.limit(options.limit);
  }

  if (options?.date) {
    query = query.eq("date", options.date);
  }

  const { data, error: queryError } = await query;

  if (queryError) {
    console.error("Error fetching standups with tasks:", queryError);
    return [];
  }

  return (data || []).map((standup) => ({
    ...standup,
    standup_tasks: (standup.standup_tasks || []).map(
      (st: Record<string, unknown>) => ({
        ...st,
        task: st.task || {
          id: "",
          title: "Unknown Task",
          status: "backlog",
          priority: "p2",
        },
        blocker: st.blocker || null,
      }),
    ),
  }));
}

/**
 * Add task to existing standup
 */
export async function addTaskToStandup(
  standupId: string,
  input: unknown,
): Promise<ActionResult<void>> {
  const parsed = StandupTaskInputSchema.safeParse(input);
  if (!parsed.success) {
    return error(parsed.error.issues[0].message);
  }

  const adminSupabase = await createAdminClient();

  // Get current task status
  const { data: currentTask } = await adminSupabase
    .from("tasks")
    .select("status")
    .eq("id", parsed.data.task_id)
    .single();

  let blockerId: string | null = null;
  const statusBefore = currentTask?.status || null;
  let statusAfter = parsed.data.new_status || null;

  // If marking as blocked, create blocker first
  if (parsed.data.new_status === "blocked" && parsed.data.blocker_title) {
    const blockerResult = await createBlocker({
      title: parsed.data.blocker_title,
      description: parsed.data.blocker_description || null,
      priority: parsed.data.blocker_priority || "medium",
      task_id: parsed.data.task_id,
    });

    if (blockerResult.success) {
      blockerId = blockerResult.data.id;
    }
  }

  // Update task status if changed
  if (parsed.data.new_status && parsed.data.new_status !== statusBefore) {
    await updateTaskStatus(parsed.data.task_id, {
      status: parsed.data.new_status,
    });
    statusAfter = parsed.data.new_status;
  }

  // Create standup_task entry
  const { error: insertError } = await adminSupabase
    .from("standup_tasks")
    .insert({
      standup_id: standupId,
      task_id: parsed.data.task_id,
      worked_yesterday: parsed.data.worked_yesterday,
      working_today: parsed.data.working_today,
      comment: parsed.data.comment || null,
      status_before: statusBefore,
      status_after: statusAfter,
      blocker_id: blockerId,
    });

  if (insertError) {
    console.error("Error adding task to standup:", insertError);
    return error(
      getPostgresErrorMessage(insertError.code, insertError.message),
    );
  }

  revalidatePath("/", "layout");
  return success(undefined);
}

/**
 * Remove task from standup
 */
export async function removeTaskFromStandup(
  standupTaskId: string,
): Promise<ActionResult<void>> {
  const supabase = await createAdminClient();

  const { error: deleteError } = await supabase
    .from("standup_tasks")
    .delete()
    .eq("id", standupTaskId);

  if (deleteError) {
    console.error("Error removing task from standup:", deleteError);
    return error(
      getPostgresErrorMessage(deleteError.code, deleteError.message),
    );
  }

  revalidatePath("/", "layout");
  return success(undefined);
}

/**
 * Update a standup task entry
 */
export async function updateStandupTask(
  standupTaskId: string,
  input: Partial<{
    worked_yesterday: boolean;
    working_today: boolean;
    comment: string | null;
  }>,
): Promise<ActionResult<void>> {
  const supabase = await createAdminClient();

  const { error: updateError } = await supabase
    .from("standup_tasks")
    .update(input)
    .eq("id", standupTaskId);

  if (updateError) {
    console.error("Error updating standup task:", updateError);
    return error(
      getPostgresErrorMessage(updateError.code, updateError.message),
    );
  }

  revalidatePath("/", "layout");
  return success(undefined);
}

/**
 * Get standup data for editing (includes linked tasks and KPIs)
 */
export async function getStandupForEdit(standupId: string): Promise<{
  standup: Standup;
  linkedTasks: Array<{
    standupTaskId: string;
    task: AssignedTaskOption;
    worked_yesterday: boolean;
    working_today: boolean;
    comment: string | null;
    status_before: string | null;
    status_after: string | null;
  }>;
  linkedKpis: Array<{
    standupKpiId: string;
    kpi: KpiOption;
    value: number;
    notes: string | null;
    measurementId: string;
  }>;
} | null> {
  const adminSupabase = await createAdminClient();

  const ctx = await getServerContext();
  if (!ctx) return null;

  const person = { id: ctx.personId };

  // Get the standup
  const { data: standup, error: standupError } = await adminSupabase
    .from("standups")
    .select(
      `
      *,
      person:people!person_id(id, name, avatar_url)
    `,
    )
    .eq("id", standupId)
    .eq("org_id", ctx.orgId)
    .single();

  if (standupError || !standup) {
    console.error("Error fetching standup:", standupError);
    return null;
  }

  // Verify ownership
  if (standup.person_id !== person.id) {
    return null;
  }

  // Get linked tasks
  const { data: standupTasks } = await adminSupabase
    .from("standup_tasks")
    .select(
      `
      id,
      task_id,
      worked_yesterday,
      working_today,
      comment,
      status_before,
      status_after,
      task:tasks!standup_tasks_task_id_fkey(
        id, title, status, priority, team_id,
        sprint:sprints!tasks_sprint_id_fkey(id, name, status)
      )
    `,
    )
    .eq("standup_id", standupId);

  // Get linked KPIs
  const { data: standupKpis } = await adminSupabase
    .from("standup_kpi_measurements")
    .select(
      `
      id,
      kpi_measurement_id,
      measurement:kpi_measurements!standup_kpi_measurements_kpi_measurement_id_fkey(
        id,
        value,
        notes,
        kpi:kpis!kpi_measurements_kpi_id_fkey(
          id, name, unit, target_value, frequency, direction,
          team:teams!kpis_team_id_fkey(id, name)
        )
      )
    `,
    )
    .eq("standup_id", standupId);

  // Transform linked tasks
  const linkedTasks = (standupTasks || []).map((st) => {
    const task = st.task
      ? Array.isArray(st.task)
        ? st.task[0]
        : st.task
      : null;
    const sprint = task?.sprint
      ? Array.isArray(task.sprint)
        ? task.sprint[0]
        : task.sprint
      : null;
    return {
      standupTaskId: st.id,
      task: {
        id: task?.id || "",
        title: task?.title || "Unknown Task",
        status: task?.status || "backlog",
        priority: task?.priority || "p2",
        sprint_name: sprint?.name || null,
        sprint_status: sprint?.status || null,
        team_id: task?.team_id || null,
      },
      worked_yesterday: st.worked_yesterday,
      working_today: st.working_today,
      comment: st.comment,
      status_before: st.status_before,
      status_after: st.status_after,
    };
  });

  // Transform linked KPIs
  const linkedKpis = (standupKpis || []).map((sk) => {
    const measurement = sk.measurement
      ? Array.isArray(sk.measurement)
        ? sk.measurement[0]
        : sk.measurement
      : null;
    const kpi = measurement?.kpi
      ? Array.isArray(measurement.kpi)
        ? measurement.kpi[0]
        : measurement.kpi
      : null;
    const team = kpi?.team
      ? Array.isArray(kpi.team)
        ? kpi.team[0]
        : kpi.team
      : null;
    return {
      standupKpiId: sk.id,
      kpi: {
        id: kpi?.id || "",
        name: kpi?.name || "Unknown KPI",
        unit: kpi?.unit || null,
        target_value: kpi?.target_value || 0,
        frequency: kpi?.frequency || "daily",
        direction: kpi?.direction || "increase",
        team_name: team?.name || null,
      },
      value: measurement?.value || 0,
      notes: measurement?.notes || null,
      measurementId: measurement?.id || "",
    };
  });

  return {
    standup,
    linkedTasks,
    linkedKpis,
  };
}

/**
 * Update standup with tasks and KPIs
 */
export async function updateStandupWithTasks(
  standupId: string,
  input: unknown,
): Promise<ActionResult<Standup>> {
  const parsed = CreateStandupWithTasksSchema.safeParse(input);
  if (!parsed.success) {
    return error(parsed.error.issues[0].message);
  }

  const adminSupabase = await createAdminClient();

  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const person = { id: ctx.personId, org_id: ctx.orgId };

  // Verify ownership
  const { data: existingStandup } = await adminSupabase
    .from("standups")
    .select("id, person_id, date")
    .eq("id", standupId)
    .eq("org_id", person.org_id)
    .single();

  if (!existingStandup || existingStandup.person_id !== person.id) {
    return error("You can only edit your own standups");
  }

  const { tasks, kpi_measurements, ...standupData } = parsed.data;

  // 1. Update the standup basic fields
  const { data: standup, error: standupError } = await adminSupabase
    .from("standups")
    .update({
      yesterday: standupData.yesterday || null,
      today: standupData.today || null,
      notes: standupData.notes || null,
      mood: standupData.mood || null,
    })
    .eq("id", standupId)
    .select(`*, person:people!person_id(id, name, avatar_url)`)
    .single();

  if (standupError) {
    console.error("Error updating standup:", standupError);
    return error(
      getPostgresErrorMessage(standupError.code, standupError.message),
    );
  }

  // 2. Delete existing standup_tasks and re-create (simpler than diffing)
  await adminSupabase
    .from("standup_tasks")
    .delete()
    .eq("standup_id", standupId);

  // 3. Delete existing KPI links (but not the measurements themselves)
  await adminSupabase
    .from("standup_kpi_measurements")
    .delete()
    .eq("standup_id", standupId);

  // 4. Re-create linked tasks
  if (tasks && tasks.length > 0) {
    for (const taskInput of tasks) {
      // Get current task status
      const { data: currentTask } = await adminSupabase
        .from("tasks")
        .select("status")
        .eq("id", taskInput.task_id)
        .single();

      let blockerId: string | null = null;
      const statusBefore = currentTask?.status || null;
      let statusAfter = taskInput.new_status || null;

      // If marking as blocked, create blocker
      if (taskInput.new_status === "blocked" && taskInput.blocker_title) {
        const blockerResult = await createBlocker({
          title: taskInput.blocker_title,
          description: taskInput.blocker_description || null,
          priority: taskInput.blocker_priority || "medium",
          task_id: taskInput.task_id,
        });

        if (blockerResult.success) {
          blockerId = blockerResult.data.id;
        }
      }

      // Update task status if changed
      if (taskInput.new_status && taskInput.new_status !== statusBefore) {
        await updateTaskStatus(taskInput.task_id, {
          status: taskInput.new_status,
        });
        statusAfter = taskInput.new_status;
      }

      // Create standup_task entry
      await adminSupabase.from("standup_tasks").insert({
        standup_id: standupId,
        task_id: taskInput.task_id,
        worked_yesterday: taskInput.worked_yesterday,
        working_today: taskInput.working_today,
        comment: taskInput.comment || null,
        status_before: statusBefore,
        status_after: statusAfter,
        blocker_id: blockerId,
      });
    }
  }

  // 5. Upsert KPI measurements and re-link to standup
  if (kpi_measurements && kpi_measurements.length > 0) {
    for (const kpiInput of kpi_measurements) {
      // Check if measurement already exists for same KPI + date + person
      const { data: existing } = await adminSupabase
        .from("kpi_measurements")
        .select("id")
        .eq("kpi_id", kpiInput.kpi_id)
        .eq("date", existingStandup.date)
        .eq("recorded_by", ctx.personId)
        .single();

      let measurementId: string | null = null;

      if (existing) {
        // Update existing measurement value
        const { error: updateErr } = await adminSupabase
          .from("kpi_measurements")
          .update({ value: kpiInput.value, notes: kpiInput.notes || null })
          .eq("id", existing.id);
        if (!updateErr) measurementId = existing.id;
      } else {
        // Create new measurement
        const result = await createMeasurementCore(
          {
            kpi_id: kpiInput.kpi_id,
            value: kpiInput.value,
            date: existingStandup.date,
            notes: kpiInput.notes || null,
          },
          ctx,
          adminSupabase,
        );
        if (result.ok) measurementId = result.data.id;
      }

      if (measurementId) {
        await adminSupabase.from("standup_kpi_measurements").insert({
          standup_id: standupId,
          kpi_measurement_id: measurementId,
        });
      }
    }
  }

  revalidatePath("/", "layout");
  return success(standup);
}
