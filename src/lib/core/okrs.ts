/**
 * Core OKR business logic
 * Shared between server actions and MCP tools
 */

import { SupabaseClient } from "@supabase/supabase-js";
import { CoreContext, CoreResult, ok, err } from "./types";
import { isOwner, canAccessTeam } from "./helpers/team-filtering";
import { logCreate, logUpdate, logDelete, toAuditContext } from "./audit";
import type {
  CompanyOKR,
  TeamOKR,
  KeyResult,
  CompanyOKRSummary,
  TeamOKRSummary,
  CreateCompanyOKRInput,
  CreateTeamOKRInput,
  UpdateCompanyOKRInput,
  UpdateTeamOKRInput,
  AddKeyResultInput,
  UpdateKeyResultInput,
  CloseOKRInput,
} from "@/lib/types/okrs";

// Re-export types
export type {
  CompanyOKR,
  TeamOKR,
  KeyResult,
  CompanyOKRSummary,
  TeamOKRSummary,
  CreateCompanyOKRInput,
  CreateTeamOKRInput,
  UpdateCompanyOKRInput,
  UpdateTeamOKRInput,
  AddKeyResultInput,
  UpdateKeyResultInput,
  CloseOKRInput,
};

// ============================================
// Company OKRs
// ============================================

/**
 * Get all company OKRs for the organization
 * Only org owners can view company OKRs
 */
export async function getCompanyOKRsCore(
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<CompanyOKR[]>> {
  // Only org owners can see company OKRs
  if (!isOwner(ctx)) {
    return ok([]);
  }

  const { data, error } = await supabase
    .from("company_okrs")
    .select(
      `
      *,
      owner:people!company_okrs_owner_id_fkey(name),
      key_results:company_key_results(
        *,
        owner:people!company_key_results_owner_id_fkey(name),
        tasks(
          id,
          title,
          status,
          priority,
          assignee:people!tasks_assignee_id_fkey(name)
        )
      )
    `,
    )
    .eq("org_id", ctx.orgId)
    .is("archived_at", null)
    .is("key_results.archived_at", null)
    // tasks are archived when OKRs/sprints close — keep them visible in history
    .order("display_order", { ascending: true })
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Error fetching company OKRs:", error);
    return err(error.message);
  }

  return ok(data || []);
}

/**
 * Get company OKRs summary (for MCP tools - lighter query)
 */
export async function listCompanyOKRsCore(
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<CompanyOKRSummary[]>> {
  const { data, error } = await supabase
    .from("company_okrs")
    .select(
      `
      id, objective, description, status, progress_percent,
      key_results:company_key_results(id, title, target_value, current_value, unit, period_id)
    `,
    )
    .eq("org_id", ctx.orgId)
    .is("archived_at", null)
    .is("key_results.archived_at", null);

  if (error) {
    return err(error.message);
  }

  // Calculate progress for each OKR
  const withProgress = (data || []).map((okr) => {
    const krs = okr.key_results || [];
    const progress =
      krs.length > 0
        ? krs.reduce(
            (
              sum: number,
              kr: { target_value?: number; current_value?: number },
            ) => {
              if (!kr.target_value) return sum;
              return (
                sum +
                Math.min(100, ((kr.current_value || 0) / kr.target_value) * 100)
              );
            },
            0,
          ) / krs.length
        : 0;
    return { ...okr, progress: Math.round(progress) };
  });

  return ok(withProgress);
}

/**
 * Get a company OKR by ID
 */
export async function getCompanyOKRByIdCore(
  okrId: string,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<CompanyOKR | null>> {
  const { data, error } = await supabase
    .from("company_okrs")
    .select(
      `
      *,
      owner:people!company_okrs_owner_id_fkey(name),
      key_results:company_key_results(
        *,
        owner:people!company_key_results_owner_id_fkey(name),
        tasks(
          id,
          title,
          status,
          priority,
          due_date,
          assignee:people!tasks_assignee_id_fkey(id, name)
        )
      )
    `,
    )
    .eq("id", okrId)
    .eq("org_id", ctx.orgId)
    .is("archived_at", null)
    .is("key_results.archived_at", null)
    // tasks are archived when OKRs/sprints close — keep them visible in history
    .single();

  if (error) {
    // Not found is expected
    return ok(null);
  }

  return ok(data);
}

/**
 * Create a company OKR
 * Only org owners can create company OKRs
 */
export async function createCompanyOKRCore(
  input: CreateCompanyOKRInput,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<CompanyOKR>> {
  if (!isOwner(ctx)) {
    return err("Only org owners can create company OKRs");
  }

  const { data, error } = await supabase
    .from("company_okrs")
    .insert({
      org_id: ctx.orgId,
      objective: input.objective,
      description: input.description || null,
      owner_id: input.owner_id || null,
      period_id: input.period_id || null,
      status: input.status || "active",
    })
    .select()
    .single();

  if (error) {
    console.error("Error creating company OKR:", error);
    return err(error.message);
  }

  // Audit logging
  await logCreate(
    "company_okrs",
    { ...data, org_id: ctx.orgId },
    toAuditContext(ctx),
    supabase,
  );

  return ok({ ...data, key_results: [] });
}

/**
 * Update a company OKR
 * Only org owners can update company OKRs
 */
export async function updateCompanyOKRCore(
  okrId: string,
  input: UpdateCompanyOKRInput,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<CompanyOKR>> {
  if (!isOwner(ctx)) {
    return err("Only org owners can update company OKRs");
  }

  // Fetch existing for audit
  const { data: existing, error: fetchError } = await supabase
    .from("company_okrs")
    .select("*")
    .eq("id", okrId)
    .eq("org_id", ctx.orgId)
    .single();

  if (fetchError || !existing) {
    return err("OKR not found");
  }

  const { data, error } = await supabase
    .from("company_okrs")
    .update(input)
    .eq("id", okrId)
    .eq("org_id", ctx.orgId)
    .select()
    .single();

  if (error) {
    console.error("Error updating company OKR:", error);
    return err(error.message);
  }

  // Audit logging
  await logUpdate(
    "company_okrs",
    okrId,
    existing,
    data,
    toAuditContext(ctx),
    supabase,
  );

  return ok({ ...data, key_results: [] });
}

/**
 * Delete a company OKR
 * Only org owners can delete company OKRs
 */
export async function deleteCompanyOKRCore(
  okrId: string,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<void>> {
  if (!isOwner(ctx)) {
    return err("Only org owners can delete company OKRs");
  }

  // Fetch for audit before delete
  const { data: okr, error: fetchError } = await supabase
    .from("company_okrs")
    .select("*")
    .eq("id", okrId)
    .eq("org_id", ctx.orgId)
    .single();

  if (fetchError || !okr) {
    return err("OKR not found");
  }

  const nowIso = new Date().toISOString();

  // Archive tasks linked to KRs of this OKR
  const { data: krs } = await supabase
    .from("company_key_results")
    .select("id")
    .eq("okr_id", okrId);
  const krIds = (krs || []).map((k) => k.id);
  if (krIds.length > 0) {
    await supabase
      .from("tasks")
      .update({ archived_at: nowIso })
      .eq("org_id", ctx.orgId)
      .is("archived_at", null)
      .in("company_kr_id", krIds);
  }

  // Archive key results (cascade)
  await supabase
    .from("company_key_results")
    .update({ archived_at: nowIso })
    .eq("okr_id", okrId);

  // Archive the OKR (soft delete)
  const { error } = await supabase
    .from("company_okrs")
    .update({ archived_at: nowIso })
    .eq("id", okrId)
    .eq("org_id", ctx.orgId);

  if (error) {
    console.error("Error archiving company OKR:", error);
    return err(error.message);
  }

  // Audit logging
  await logDelete("company_okrs", okr, toAuditContext(ctx), supabase);

  return ok(undefined);
}

// ============================================
// Team OKRs
// ============================================

/**
 * Get all team OKRs for the organization
 * Non-owners only see OKRs from their teams
 */
export async function getTeamOKRsCore(
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<TeamOKR[]>> {
  let query = supabase
    .from("team_okrs")
    .select(
      `
      *,
      team:teams!inner(name, is_active),
      owner:people!team_okrs_owner_id_fkey(name),
      key_results:team_key_results(
        *,
        owner:people!team_key_results_owner_id_fkey(name),
        tasks(
          id,
          title,
          status,
          priority,
          assignee:people!tasks_assignee_id_fkey(name)
        )
      )
    `,
    )
    .eq("org_id", ctx.orgId)
    .eq("team.is_active", true)
    .is("archived_at", null)
    .is("key_results.archived_at", null)
    // tasks are archived when OKRs/sprints close — keep them visible in history;

  // Non-owners only see OKRs from their teams
  if (!isOwner(ctx)) {
    if (ctx.teamIds.length === 0) {
      return ok([]); // No team memberships, no access
    }
    query = query.in("team_id", ctx.teamIds);
  }

  const { data, error } = await query
    .order("display_order", { ascending: true })
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Error fetching team OKRs:", error);
    return err(error.message);
  }

  return ok(data || []);
}

/**
 * Get team OKRs summary (for MCP tools - lighter query)
 */
export async function listTeamOKRsCore(
  args: { team_id?: string },
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<TeamOKRSummary[]>> {
  let query = supabase
    .from("team_okrs")
    .select(
      `
      id, objective, description, team_id, status, progress_percent,
      team:teams(id, name),
      key_results:team_key_results(id, title, target_value, current_value, unit,
        tasks(id, status)
      )
    `,
    )
    .eq("org_id", ctx.orgId)
    .is("archived_at", null)
    .is("key_results.archived_at", null)
    // tasks are archived when OKRs/sprints close — keep them visible in history;

  if (args.team_id) {
    query = query.eq("team_id", args.team_id);
  }

  // Non-owners only see OKRs from their own teams
  if (!isOwner(ctx)) {
    if (ctx.teamIds.length === 0) {
      return ok([]);
    }
    query = query.in("team_id", ctx.teamIds);
  }

  const { data, error } = await query;

  if (error) {
    return err(error.message);
  }

  // Calculate progress and normalize team field for each OKR
  const withProgress = (data || []).map((okr) => {
    const krs = (okr.key_results || []) as {
      id: string;
      title: string;
      target_value?: number;
      current_value?: number;
      unit?: string;
      tasks?: { id: string; status: string }[];
    }[];

    const progress =
      krs.length > 0
        ? krs.reduce((sum: number, kr) => {
            const tasks = kr.tasks || [];
            // Use task-based progress if tasks are linked
            if (tasks.length > 0) {
              const done = tasks.filter((t) => t.status === "done").length;
              return sum + (done / tasks.length) * 100;
            }
            // Fall back to target/current values
            if (!kr.target_value) return sum;
            return (
              sum +
              Math.min(100, ((kr.current_value || 0) / kr.target_value) * 100)
            );
          }, 0) / krs.length
        : 0;

    // Add task counts to each key result for better display
    const enrichedKrs = krs.map((kr) => {
      const tasks = kr.tasks || [];
      const totalTasks = tasks.length;
      const doneTasks = tasks.filter((t) => t.status === "done").length;
      return {
        id: kr.id,
        title: kr.title,
        target_value: kr.target_value,
        current_value: kr.current_value,
        unit: kr.unit,
        total_tasks: totalTasks,
        done_tasks: doneTasks,
        progress:
          totalTasks > 0
            ? Math.round((doneTasks / totalTasks) * 100)
            : kr.target_value
              ? Math.round(
                  Math.min(
                    100,
                    ((kr.current_value || 0) / kr.target_value) * 100,
                  ),
                )
              : 0,
      };
    });

    // Normalize team from array to single object (Supabase returns array for joins)
    const team = Array.isArray(okr.team) ? okr.team[0] : okr.team;
    return {
      ...okr,
      key_results: enrichedKrs,
      team: team || null,
      progress: Math.round(progress),
    };
  });

  return ok(withProgress as TeamOKRSummary[]);
}

/**
 * Get a team OKR by ID
 */
export async function getTeamOKRByIdCore(
  okrId: string,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<TeamOKR | null>> {
  const { data, error } = await supabase
    .from("team_okrs")
    .select(
      `
      *,
      team:teams(id, name),
      owner:people!team_okrs_owner_id_fkey(name),
      parent_okr:company_okrs(id, objective),
      key_results:team_key_results(
        *,
        owner:people!team_key_results_owner_id_fkey(name),
        tasks(
          id,
          title,
          status,
          priority,
          due_date,
          assignee:people!tasks_assignee_id_fkey(id, name)
        )
      )
    `,
    )
    .eq("id", okrId)
    .eq("org_id", ctx.orgId)
    .is("archived_at", null)
    .is("key_results.archived_at", null)
    // tasks are archived when OKRs/sprints close — keep them visible in history
    .single();

  if (error) {
    // Not found is expected
    return ok(null);
  }

  return ok(data);
}

/**
 * Create a team OKR
 * User must be org owner or member of the team
 */
export async function createTeamOKRCore(
  input: CreateTeamOKRInput,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<TeamOKR>> {
  if (!canAccessTeam(ctx, input.team_id)) {
    return err("Not authorized to create OKRs for this team");
  }

  const { data, error } = await supabase
    .from("team_okrs")
    .insert({
      org_id: ctx.orgId,
      team_id: input.team_id,
      objective: input.objective,
      description: input.description || null,
      owner_id: input.owner_id || null,
      period_id: input.period_id || null,
      parent_okr_id: input.parent_okr_id || null,
      status: input.status || "active",
    })
    .select()
    .single();

  if (error) {
    console.error("Error creating team OKR:", error);
    return err(error.message);
  }

  // Audit logging
  await logCreate(
    "team_okrs",
    { ...data, org_id: ctx.orgId },
    toAuditContext(ctx),
    supabase,
  );

  return ok({ ...data, key_results: [] });
}

/**
 * Update a team OKR
 * User must be org owner or member of the team
 */
export async function updateTeamOKRCore(
  okrId: string,
  input: UpdateTeamOKRInput,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<TeamOKR>> {
  // First fetch the OKR to check team membership (fetch all for audit)
  const { data: existing } = await supabase
    .from("team_okrs")
    .select("*")
    .eq("id", okrId)
    .eq("org_id", ctx.orgId)
    .single();

  if (!existing) {
    return err("OKR not found");
  }

  if (!canAccessTeam(ctx, existing.team_id)) {
    return err("Not authorized to update this OKR");
  }

  const { data, error } = await supabase
    .from("team_okrs")
    .update(input)
    .eq("id", okrId)
    .eq("org_id", ctx.orgId)
    .select()
    .single();

  if (error) {
    console.error("Error updating team OKR:", error);
    return err(error.message);
  }

  // Audit logging
  await logUpdate(
    "team_okrs",
    okrId,
    existing,
    data,
    toAuditContext(ctx),
    supabase,
  );

  return ok({ ...data, key_results: [] });
}

/**
 * Delete a team OKR
 * User must be org owner or member of the team
 */
export async function deleteTeamOKRCore(
  okrId: string,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<void>> {
  // First fetch the OKR to check team membership (fetch all for audit)
  const { data: existing } = await supabase
    .from("team_okrs")
    .select("*")
    .eq("id", okrId)
    .eq("org_id", ctx.orgId)
    .single();

  if (!existing) {
    return err("OKR not found");
  }

  if (!canAccessTeam(ctx, existing.team_id)) {
    return err("Not authorized to delete this OKR");
  }

  const nowIso = new Date().toISOString();

  // Archive tasks linked to KRs of this OKR
  const { data: krs } = await supabase
    .from("team_key_results")
    .select("id")
    .eq("okr_id", okrId);
  const krIds = (krs || []).map((k) => k.id);
  if (krIds.length > 0) {
    await supabase
      .from("tasks")
      .update({ archived_at: nowIso })
      .eq("org_id", ctx.orgId)
      .is("archived_at", null)
      .in("team_kr_id", krIds);
  }

  // Archive key results (cascade)
  await supabase
    .from("team_key_results")
    .update({ archived_at: nowIso })
    .eq("okr_id", okrId);

  // Archive the OKR (soft delete)
  const { error } = await supabase
    .from("team_okrs")
    .update({ archived_at: nowIso })
    .eq("id", okrId)
    .eq("org_id", ctx.orgId);

  if (error) {
    console.error("Error archiving team OKR:", error);
    return err(error.message);
  }

  // Audit logging
  await logDelete("team_okrs", existing, toAuditContext(ctx), supabase);

  return ok(undefined);
}

// ============================================
// Key Results
// ============================================

/**
 * Add a key result to a company OKR
 * Only org owners can add company key results
 */
export async function addCompanyKeyResultCore(
  okrId: string,
  input: AddKeyResultInput,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<KeyResult>> {
  if (!isOwner(ctx)) {
    return err("Only org owners can add company key results");
  }

  // Verify OKR exists and belongs to org
  const { data: okr } = await supabase
    .from("company_okrs")
    .select("id")
    .eq("id", okrId)
    .eq("org_id", ctx.orgId)
    .single();

  if (!okr) {
    return err("OKR not found or not authorized");
  }

  const { data, error } = await supabase
    .from("company_key_results")
    .insert({
      okr_id: okrId,
      title: input.title,
      notes: input.notes || null,
      target_value: input.target_value ?? 100,
      current_value: input.current_value ?? 0,
      start_value: input.start_value ?? 0,
      unit: input.unit || "%",
      owner_id: input.owner_id || null,
      due_date: input.due_date || null,
      period_id: input.period_id || null,
    })
    .select()
    .single();

  if (error) {
    console.error("Error adding company key result:", error);
    return err(error.message);
  }

  // Audit logging
  await logCreate(
    "company_key_results",
    { ...data, org_id: ctx.orgId },
    toAuditContext(ctx),
    supabase,
  );

  return ok(data);
}

/**
 * Add a key result to a team OKR
 * User must be org owner or member of the team
 */
export async function addTeamKeyResultCore(
  okrId: string,
  input: AddKeyResultInput,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<KeyResult>> {
  // Verify OKR exists and check team membership
  const { data: okr } = await supabase
    .from("team_okrs")
    .select("team_id")
    .eq("id", okrId)
    .eq("org_id", ctx.orgId)
    .single();

  if (!okr) {
    return err("OKR not found");
  }

  if (!canAccessTeam(ctx, okr.team_id)) {
    return err("Not authorized to add key results to this OKR");
  }

  const { data, error } = await supabase
    .from("team_key_results")
    .insert({
      okr_id: okrId,
      title: input.title,
      notes: input.notes || null,
      target_value: input.target_value ?? 100,
      current_value: input.current_value ?? 0,
      start_value: input.start_value ?? 0,
      unit: input.unit || "%",
      owner_id: input.owner_id || null,
      due_date: input.due_date || null,
      period_id: input.period_id || null,
    })
    .select()
    .single();

  if (error) {
    console.error("Error adding team key result:", error);
    return err(error.message);
  }

  // Audit logging
  await logCreate(
    "team_key_results",
    { ...data, org_id: ctx.orgId },
    toAuditContext(ctx),
    supabase,
  );

  return ok(data);
}

/**
 * Update a key result
 * Permission rules:
 * - Company KRs: org_owner only
 * - Team KRs: org_owner can update anything, team members can only update current_value
 */
export async function updateKeyResultCore(
  krType: "company" | "team",
  krId: string,
  input: UpdateKeyResultInput,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<KeyResult>> {
  const table =
    krType === "company" ? "company_key_results" : "team_key_results";
  const okrTable = krType === "company" ? "company_okrs" : "team_okrs";

  // Fetch the key result (all fields for audit)
  const { data: kr } = await supabase
    .from(table)
    .select(`*`)
    .eq("id", krId)
    .single();

  if (!kr) {
    return err("Key result not found");
  }

  // Verify OKR belongs to org
  const { data: okr } = await supabase
    .from(okrTable)
    .select("id, org_id, team_id")
    .eq("id", kr.okr_id)
    .eq("org_id", ctx.orgId)
    .single();

  if (!okr) {
    return err("Not authorized to update this key result");
  }

  // Check permissions
  if (!isOwner(ctx)) {
    // Non-owners can't edit company key results at all
    if (krType === "company") {
      return err("Only organization owners can update company key results");
    }

    // Team KRs: must belong to the team
    const teamId = (okr as { team_id?: string }).team_id;
    if (!teamId || !canAccessTeam(ctx, teamId)) {
      return err("You can only update key results for your team");
    }
  }

  const { data, error } = await supabase
    .from(table)
    .update(input)
    .eq("id", krId)
    .select()
    .single();

  if (error) {
    console.error("Error updating key result:", error);
    return err(error.message);
  }

  // Audit logging
  await logUpdate(table, krId, kr, data, toAuditContext(ctx), supabase);

  return ok(data);
}

/**
 * Delete a key result
 * Permission rules:
 * - Company KRs: org_owner only
 * - Team KRs: org_owner or team member
 */
export async function deleteKeyResultCore(
  krType: "company" | "team",
  krId: string,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<void>> {
  const table =
    krType === "company" ? "company_key_results" : "team_key_results";
  const okrTable = krType === "company" ? "company_okrs" : "team_okrs";

  // Fetch the key result (all fields for audit)
  const { data: kr } = await supabase
    .from(table)
    .select(`*`)
    .eq("id", krId)
    .single();

  if (!kr) {
    return err("Key result not found");
  }

  // Verify OKR belongs to org
  const { data: okr } = await supabase
    .from(okrTable)
    .select("id, org_id, team_id")
    .eq("id", kr.okr_id)
    .eq("org_id", ctx.orgId)
    .single();

  if (!okr) {
    return err("Not authorized to delete this key result");
  }

  // Check permissions
  if (krType === "company" && !isOwner(ctx)) {
    return err("Only organization owners can delete company key results");
  }

  if (krType === "team" && !isOwner(ctx)) {
    const teamId = (okr as { team_id?: string }).team_id;
    if (!teamId || !canAccessTeam(ctx, teamId)) {
      return err("Not authorized to delete this key result");
    }
  }

  const nowIso = new Date().toISOString();

  const { error } = await supabase
    .from(table)
    .update({ archived_at: nowIso })
    .eq("id", krId);

  if (error) {
    console.error("Error archiving key result:", error);
    return err(error.message);
  }

  // Archive all tasks linked to this KR
  const taskFk = krType === "company" ? "company_kr_id" : "team_kr_id";
  await supabase
    .from("tasks")
    .update({ archived_at: nowIso })
    .eq("org_id", ctx.orgId)
    .eq(taskFk, krId)
    .is("archived_at", null);

  // Audit logging
  await logDelete(
    table,
    { ...kr, org_id: ctx.orgId },
    toAuditContext(ctx),
    supabase,
  );

  return ok(undefined);
}

// ============================================
// Close OKRs
// ============================================

export type CloseOKRResult = {
  unlinkedBlockers: {
    id: string;
    title: string;
    owner_id: string | null;
    reporter_id: string | null;
  }[];
};

/**
 * Close a company OKR — moves it to Documentation & Records
 */
export async function closeCompanyOKRCore(
  okrId: string,
  input: CloseOKRInput,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<CloseOKRResult>> {
  if (!isOwner(ctx)) {
    return err("Only org owners can close company OKRs");
  }

  const { data: existing, error: fetchError } = await supabase
    .from("company_okrs")
    .select("*")
    .eq("id", okrId)
    .eq("org_id", ctx.orgId)
    .single();

  if (fetchError || !existing) {
    return err("OKR not found");
  }

  const { data, error } = await supabase
    .from("company_okrs")
    .update({
      status: "closed",
      closing_remarks: input.closing_remarks || null,
      closed_at: new Date().toISOString(),
    })
    .eq("id", okrId)
    .eq("org_id", ctx.orgId)
    .select()
    .single();

  if (error) {
    console.error("Error closing company OKR:", error);
    return err(error.message);
  }

  // Archive tasks and close/unlink blockers tied to this OKR's KRs.
  // - Resolved/cancelled blockers are left alone (their history is done).
  // - Open/in-progress blockers are unlinked from this OKR/KR so they stay
  //   visible as active blockers that carry over into the next period.
  const now = new Date().toISOString();
  const { data: krs } = await supabase
    .from("company_key_results")
    .select("id")
    .eq("okr_id", okrId);
  const krIds = (krs || []).map((k) => k.id);
  let archivedTaskIds: string[] = [];
  if (krIds.length > 0) {
    const { data: archived } = await supabase
      .from("tasks")
      .update({ archived_at: now })
      .eq("org_id", ctx.orgId)
      .is("archived_at", null)
      .in("company_kr_id", krIds)
      .select("id");
    archivedTaskIds = (archived || []).map((t) => t.id as string);
  }

  const openStatuses = ["open", "in_progress"];

  // Find the open blockers that will be affected — we need to notify their
  // owners (fallback to reporters) after we unlink.
  const orParts: string[] = [`impacted_company_okr_id.eq.${okrId}`];
  if (krIds.length > 0) {
    orParts.push(`impacted_company_kr_id.in.(${krIds.join(",")})`);
  }
  if (archivedTaskIds.length > 0) {
    orParts.push(`task_id.in.(${archivedTaskIds.join(",")})`);
  }
  const { data: affectedBlockers } = await supabase
    .from("blockers")
    .select("id, title, owner_id, reporter_id")
    .eq("org_id", ctx.orgId)
    .in("status", openStatuses)
    .is("archived_at", null)
    .or(orParts.join(","));

  await Promise.all([
    supabase
      .from("blockers")
      .update({ impacted_company_okr_id: null })
      .eq("org_id", ctx.orgId)
      .eq("impacted_company_okr_id", okrId)
      .in("status", openStatuses)
      .is("archived_at", null),
    krIds.length > 0
      ? supabase
          .from("blockers")
          .update({ impacted_company_kr_id: null })
          .eq("org_id", ctx.orgId)
          .in("impacted_company_kr_id", krIds)
          .in("status", openStatuses)
          .is("archived_at", null)
      : Promise.resolve(null),
    archivedTaskIds.length > 0
      ? supabase
          .from("blockers")
          .update({ task_id: null })
          .eq("org_id", ctx.orgId)
          .in("task_id", archivedTaskIds)
          .in("status", openStatuses)
          .is("archived_at", null)
      : Promise.resolve(null),
  ]);

  const unlinkedBlockers = (affectedBlockers || []).map((b) => ({
    id: b.id as string,
    title: b.title as string,
    owner_id: (b.owner_id as string | null) ?? null,
    reporter_id: (b.reporter_id as string | null) ?? null,
  }));

  await logUpdate(
    "company_okrs",
    okrId,
    existing,
    data,
    toAuditContext(ctx),
    supabase,
  );

  return ok({ unlinkedBlockers });
}

/**
 * Close a team OKR — moves it to Documentation & Records
 */
export async function closeTeamOKRCore(
  okrId: string,
  input: CloseOKRInput,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<CoreResult<CloseOKRResult>> {
  const { data: existing, error: fetchError } = await supabase
    .from("team_okrs")
    .select("*")
    .eq("id", okrId)
    .eq("org_id", ctx.orgId)
    .single();

  if (fetchError || !existing) {
    return err("OKR not found");
  }

  if (!canAccessTeam(ctx, existing.team_id)) {
    return err("Not authorized to close this OKR");
  }

  const { data, error } = await supabase
    .from("team_okrs")
    .update({
      status: "closed",
      closing_remarks: input.closing_remarks || null,
      closed_at: new Date().toISOString(),
    })
    .eq("id", okrId)
    .eq("org_id", ctx.orgId)
    .select()
    .single();

  if (error) {
    console.error("Error closing team OKR:", error);
    return err(error.message);
  }

  // Archive tasks and close/unlink blockers tied to this OKR's KRs.
  // - Resolved/cancelled blockers are left alone (their history is done).
  // - Open/in-progress blockers are unlinked so they stay active and carry
  //   over into the next period. Each affected blocker's owner gets a
  //   notification asking them to relink it to an active OKR.
  const now = new Date().toISOString();
  const { data: krs } = await supabase
    .from("team_key_results")
    .select("id")
    .eq("okr_id", okrId);
  const krIds = (krs || []).map((k) => k.id);
  let archivedTaskIds: string[] = [];
  if (krIds.length > 0) {
    const { data: archived } = await supabase
      .from("tasks")
      .update({ archived_at: now })
      .eq("org_id", ctx.orgId)
      .is("archived_at", null)
      .in("team_kr_id", krIds)
      .select("id");
    archivedTaskIds = (archived || []).map((t) => t.id as string);
  }

  const openStatuses = ["open", "in_progress"];

  const orParts: string[] = [`impacted_team_okr_id.eq.${okrId}`];
  if (krIds.length > 0) {
    orParts.push(`impacted_team_kr_id.in.(${krIds.join(",")})`);
  }
  if (archivedTaskIds.length > 0) {
    orParts.push(`task_id.in.(${archivedTaskIds.join(",")})`);
  }
  const { data: affectedBlockers } = await supabase
    .from("blockers")
    .select("id, title, owner_id, reporter_id")
    .eq("org_id", ctx.orgId)
    .in("status", openStatuses)
    .is("archived_at", null)
    .or(orParts.join(","));

  await Promise.all([
    supabase
      .from("blockers")
      .update({ impacted_team_okr_id: null })
      .eq("org_id", ctx.orgId)
      .eq("impacted_team_okr_id", okrId)
      .in("status", openStatuses)
      .is("archived_at", null),
    krIds.length > 0
      ? supabase
          .from("blockers")
          .update({ impacted_team_kr_id: null })
          .eq("org_id", ctx.orgId)
          .in("impacted_team_kr_id", krIds)
          .in("status", openStatuses)
          .is("archived_at", null)
      : Promise.resolve(null),
    archivedTaskIds.length > 0
      ? supabase
          .from("blockers")
          .update({ task_id: null })
          .eq("org_id", ctx.orgId)
          .in("task_id", archivedTaskIds)
          .in("status", openStatuses)
          .is("archived_at", null)
      : Promise.resolve(null),
  ]);

  const unlinkedBlockers = (affectedBlockers || []).map((b) => ({
    id: b.id as string,
    title: b.title as string,
    owner_id: (b.owner_id as string | null) ?? null,
    reporter_id: (b.reporter_id as string | null) ?? null,
  }));

  await logUpdate(
    "team_okrs",
    okrId,
    existing,
    data,
    toAuditContext(ctx),
    supabase,
  );

  return ok({ unlinkedBlockers });
}

// ============================================
// Helper: Get OKR by ID (checks both tables)
// ============================================

/**
 * Get an OKR by ID, checking both company and team tables
 */
export async function getOKRByIdCore(
  okrId: string,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<
  CoreResult<{ okr: CompanyOKR | TeamOKR; type: "company" | "team" } | null>
> {
  // First try company OKR
  const companyResult = await getCompanyOKRByIdCore(okrId, ctx, supabase);
  if (companyResult.ok && companyResult.data) {
    return ok({ okr: companyResult.data, type: "company" });
  }

  // Then try team OKR
  const teamResult = await getTeamOKRByIdCore(okrId, ctx, supabase);
  if (teamResult.ok && teamResult.data) {
    return ok({ okr: teamResult.data, type: "team" });
  }

  return ok(null);
}
