/**
 * Workflow engine — the "handoff" layer of the delivery model.
 *
 * A workflow_rules row says: "when a task ENTERS trigger_stage_id, spawn a
 * linked task in target_pipeline_id (at target_stage_id) and notify". This
 * module reads the matching rules and applies them. It is fired from
 * moveTaskToStageCore on every stage entry.
 *
 * Contract: best-effort and idempotent. A failed (or duplicate) handoff must
 * never break the stage move that triggered it, so everything here is wrapped
 * and only ever logs — it never throws back into the caller.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { CoreContext } from "./types";
import type { Task } from "@/lib/types/tasks";
import type { WorkflowRule } from "@/lib/types/workflows";
import { renderWorkflowTitle } from "@/lib/types/workflows";
import { createNotification } from "@/lib/actions/notifications";

/**
 * Run any active workflow rules triggered by `task` entering `enteredStageId`.
 * For each match, spawn a linked task in the target pipeline and notify.
 */
export async function runWorkflowRulesForStageEntry(
  task: Task,
  enteredStageId: string,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<void> {
  try {
    const { data: rules, error } = await supabase
      .from("workflow_rules")
      .select("*")
      .eq("org_id", ctx.orgId)
      .eq("trigger_stage_id", enteredStageId)
      .eq("is_active", true);

    if (error) {
      console.error("workflow engine: rule lookup failed:", error.message);
      return;
    }
    if (!rules || rules.length === 0) return;

    for (const rule of rules as WorkflowRule[]) {
      await applyRule(rule, task, ctx, supabase);
    }
  } catch (e) {
    console.error("workflow engine: unexpected error:", e);
  }
}

/** Apply a single rule: dedup, spawn the linked task, notify. */
async function applyRule(
  rule: WorkflowRule,
  source: Task,
  ctx: CoreContext,
  supabase: SupabaseClient,
): Promise<void> {
  // Idempotency: if this source already links (via rule.link_type) to a task
  // in the target pipeline, the handoff already fired — don't spawn again.
  if (await alreadySpawned(rule, source, supabase)) return;

  // Resolve the spawned task's initial stage + the status it maps to.
  const { stageId, status } = await resolveTargetStage(rule, supabase);

  // The spawned task lives in the target pipeline's team.
  const { data: pipeline } = await supabase
    .from("pipelines")
    .select("team_id")
    .eq("id", rule.target_pipeline_id)
    .single();
  const teamId = pipeline?.team_id ?? source.team_id;
  if (!teamId) {
    console.error("workflow engine: no team for target pipeline", rule.id);
    return;
  }

  const title = renderWorkflowTitle(rule.title_template, source.title);
  const assigneeId = rule.copy_assignee ? source.assignee_id : null;

  const { data: spawned, error: insertError } = await supabase
    .from("tasks")
    .insert({
      org_id: ctx.orgId,
      team_id: teamId,
      title,
      status: status ?? "backlog",
      priority: source.priority,
      assignee_id: assigneeId,
      pipeline_id: rule.target_pipeline_id,
      pipeline_stage_id: stageId,
      created_by: ctx.personId,
    })
    .select()
    .single();

  if (insertError || !spawned) {
    console.error(
      "workflow engine: spawn failed:",
      insertError?.message ?? "no row",
    );
    return;
  }

  // Link source -> spawned so both sides show the handoff.
  const { error: linkError } = await supabase.from("task_links").insert({
    source_task_id: source.id,
    target_task_id: spawned.id,
    link_type: rule.link_type,
    created_by: ctx.personId,
  });
  if (linkError) {
    console.error("workflow engine: link failed:", linkError.message);
  }

  // Notify the spawned task's assignee (unless they triggered it themselves).
  if (rule.notify && assigneeId && assigneeId !== ctx.personId) {
    void createNotification(
      assigneeId,
      ctx.orgId,
      "task_assigned",
      `Workflow: ${title}`,
      `Auto-created from "${source.title}" by the ${rule.name} workflow.`,
      `/tasks/${spawned.id}`,
    );
  }
}

/** Has this rule already spawned a target-pipeline task off this source? */
async function alreadySpawned(
  rule: WorkflowRule,
  source: Task,
  supabase: SupabaseClient,
): Promise<boolean> {
  const { data: links } = await supabase
    .from("task_links")
    .select("target_task_id")
    .eq("source_task_id", source.id)
    .eq("link_type", rule.link_type);

  const targetIds = (links ?? []).map((l) => l.target_task_id);
  if (targetIds.length === 0) return false;

  const { data: existing } = await supabase
    .from("tasks")
    .select("id")
    .in("id", targetIds)
    .eq("pipeline_id", rule.target_pipeline_id)
    .limit(1);

  return (existing?.length ?? 0) > 0;
}

/** Resolve the initial stage for the spawned task (explicit, else first). */
async function resolveTargetStage(
  rule: WorkflowRule,
  supabase: SupabaseClient,
): Promise<{ stageId: string | null; status: string | null }> {
  if (rule.target_stage_id) {
    const { data: stage } = await supabase
      .from("pipeline_stages")
      .select("id, maps_to_status")
      .eq("id", rule.target_stage_id)
      .single();
    return {
      stageId: stage?.id ?? null,
      status: stage?.maps_to_status ?? null,
    };
  }

  const { data: first } = await supabase
    .from("pipeline_stages")
    .select("id, maps_to_status")
    .eq("pipeline_id", rule.target_pipeline_id)
    .order("position", { ascending: true })
    .limit(1)
    .maybeSingle();

  return {
    stageId: first?.id ?? null,
    status: first?.maps_to_status ?? null,
  };
}
