"use server";

import { createClient, createAdminClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/data/common";
import { getEffectiveOrgId } from "./organizations";
import { revalidatePath } from "next/cache";
import type {
  Pipeline,
  PipelineStage,
  CustomFieldDefinition,
  TaskCustomFieldValue,
} from "@/lib/types/pipelines";

// ============================================================
// Pipelines (a team can have several named pipelines)
// ============================================================

function slugifyName(name: string): string {
  return (
    name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9\s-]/g, "")
      .replace(/\s+/g, "-")
      .replace(/-+/g, "-") || "pipeline"
  );
}

export async function getPipelines(teamId: string): Promise<Pipeline[]> {
  const supabase = await createAdminClient();
  const { data, error } = await supabase
    .from("pipelines")
    .select("*")
    .eq("team_id", teamId)
    .order("position", { ascending: true })
    .order("created_at", { ascending: true });

  if (error) {
    console.error("Error fetching pipelines:", error);
    return [];
  }
  return data || [];
}

/**
 * Return the team's first pipeline, creating a "Default" one if the team
 * has none yet. Used by the board (which shows a single pipeline) and as a
 * safe anchor when creating the very first stages for a team.
 */
export async function ensureDefaultPipeline(
  teamId: string,
): Promise<Pipeline | null> {
  const supabase = await createAdminClient();
  const { data: existing } = await supabase
    .from("pipelines")
    .select("*")
    .eq("team_id", teamId)
    .order("position", { ascending: true })
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (existing) return existing;

  const orgId = await getEffectiveOrgId();
  if (!orgId) return null;
  const { data: created, error } = await supabase
    .from("pipelines")
    .insert({
      org_id: orgId,
      team_id: teamId,
      name: "Default",
      slug: "default",
      position: 0,
    })
    .select()
    .single();
  if (error) {
    console.error("Error creating default pipeline:", error);
    return null;
  }
  return created;
}

export async function createPipeline(
  teamId: string,
  data: { name: string; description?: string },
): Promise<Pipeline | null> {
  const supabase = await createAdminClient();
  const orgId = await getEffectiveOrgId();
  if (!orgId) return null;

  // Next position + a unique slug within the team.
  const existing = await getPipelines(teamId);
  const position = existing.length;
  let slug = slugifyName(data.name);
  const taken = new Set(existing.map((p) => p.slug));
  if (taken.has(slug)) slug = `${slug}-${position + 1}`;

  const { data: pipeline, error } = await supabase
    .from("pipelines")
    .insert({
      org_id: orgId,
      team_id: teamId,
      name: data.name,
      slug,
      description: data.description ?? null,
      position,
    })
    .select()
    .single();

  if (error) {
    console.error("Error creating pipeline:", error);
    return null;
  }
  revalidatePath("/", "layout");
  return pipeline;
}

export async function updatePipeline(
  pipelineId: string,
  data: { name?: string; description?: string; position?: number },
): Promise<Pipeline | null> {
  const supabase = await createAdminClient();
  const { data: pipeline, error } = await supabase
    .from("pipelines")
    .update(data)
    .eq("id", pipelineId)
    .select()
    .single();
  if (error) {
    console.error("Error updating pipeline:", error);
    return null;
  }
  revalidatePath("/", "layout");
  return pipeline;
}

export async function deletePipeline(pipelineId: string): Promise<boolean> {
  const supabase = await createAdminClient();
  // Stages cascade via FK. Clear the FK on any tasks first so we don't
  // orphan a dangling pipeline_id.
  await supabase
    .from("tasks")
    .update({ pipeline_id: null })
    .eq("pipeline_id", pipelineId);
  const { error } = await supabase
    .from("pipelines")
    .delete()
    .eq("id", pipelineId);
  if (error) {
    console.error("Error deleting pipeline:", error);
    return false;
  }
  revalidatePath("/", "layout");
  return true;
}

/** All stages across every pipeline of a team (each row carries pipeline_id). */
export async function getAllStagesForTeam(
  teamId: string,
): Promise<PipelineStage[]> {
  const supabase = await createAdminClient();
  const { data, error } = await supabase
    .from("pipeline_stages")
    .select("*")
    .eq("team_id", teamId)
    .order("position", { ascending: true });
  if (error) {
    console.error("Error fetching team stages:", error);
    return [];
  }
  return data || [];
}

export async function getStagesForPipeline(
  pipelineId: string,
): Promise<PipelineStage[]> {
  const supabase = await createAdminClient();
  const { data, error } = await supabase
    .from("pipeline_stages")
    .select("*")
    .eq("pipeline_id", pipelineId)
    .order("position", { ascending: true });
  if (error) {
    console.error("Error fetching stages for pipeline:", error);
    return [];
  }
  return data || [];
}

// ============================================================
// Pipeline Stages
// ============================================================

export async function getPipelineStages(
  teamId: string,
): Promise<PipelineStage[]> {
  const supabase = await createAdminClient();
  // A team can now have several pipelines. The board renders a single
  // pipeline, so return the team's first one (by position). New pipelines
  // created in Settings -> Modules -> Pipelines don't change the board
  // until the board-side pipeline switcher lands (Phase 2).
  const { data: firstPipeline } = await supabase
    .from("pipelines")
    .select("id")
    .eq("team_id", teamId)
    .order("position", { ascending: true })
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (!firstPipeline) return [];

  const { data, error } = await supabase
    .from("pipeline_stages")
    .select("*")
    .eq("pipeline_id", firstPipeline.id)
    .order("position", { ascending: true });

  if (error) {
    console.error("Error fetching pipeline stages:", error);
    return [];
  }
  return data || [];
}

export async function getAllPipelineStages(
  orgId: string,
): Promise<PipelineStage[]> {
  const supabase = await createAdminClient();
  const { data, error } = await supabase
    .from("pipeline_stages")
    .select("*")
    .eq("org_id", orgId)
    .order("position", { ascending: true });

  if (error) {
    console.error("Error fetching all pipeline stages:", error);
    return [];
  }
  return data || [];
}

export async function createPipelineStage(
  teamId: string,
  data: {
    pipeline_id: string;
    name: string;
    slug: string;
    color?: string;
    position: number;
    is_done?: boolean;
    is_cancelled?: boolean;
    maps_to_status?: string;
  },
): Promise<PipelineStage | null> {
  const supabase = await createAdminClient();
  const orgId = await getEffectiveOrgId();
  if (!orgId) return null;

  const { data: stage, error } = await supabase
    .from("pipeline_stages")
    .insert({
      org_id: orgId,
      team_id: teamId,
      pipeline_id: data.pipeline_id,
      name: data.name,
      slug: data.slug,
      color: data.color || "gray",
      position: data.position,
      is_done: data.is_done || false,
      is_cancelled: data.is_cancelled || false,
      maps_to_status: data.maps_to_status,
    })
    .select()
    .single();

  if (error) {
    console.error("Error creating pipeline stage:", error);
    return null;
  }

  revalidatePath("/", "layout");
  return stage;
}

export async function updatePipelineStage(
  stageId: string,
  data: {
    name?: string;
    color?: string;
    position?: number;
    is_done?: boolean;
    is_cancelled?: boolean;
    maps_to_status?: string;
  },
): Promise<PipelineStage | null> {
  const supabase = await createAdminClient();

  const { data: stage, error } = await supabase
    .from("pipeline_stages")
    .update(data)
    .eq("id", stageId)
    .select()
    .single();

  if (error) {
    console.error("Error updating pipeline stage:", error);
    return null;
  }

  revalidatePath("/", "layout");
  return stage;
}

export async function deletePipelineStage(stageId: string): Promise<boolean> {
  const supabase = await createAdminClient();

  const { error } = await supabase
    .from("pipeline_stages")
    .delete()
    .eq("id", stageId);

  if (error) {
    console.error("Error deleting pipeline stage:", error);
    return false;
  }

  revalidatePath("/", "layout");
  return true;
}

export async function reorderPipelineStages(
  teamId: string,
  stageIds: string[],
): Promise<boolean> {
  const supabase = await createAdminClient();

  // Update each stage's position in order
  for (let i = 0; i < stageIds.length; i++) {
    const { error } = await supabase
      .from("pipeline_stages")
      .update({ position: i + 1 })
      .eq("id", stageIds[i])
      .eq("team_id", teamId);

    if (error) {
      console.error("Error reordering pipeline stages:", error);
      return false;
    }
  }

  revalidatePath("/", "layout");
  return true;
}

// ============================================================
// Custom Field Definitions
// ============================================================

export async function getCustomFieldDefinitions(
  teamId: string,
): Promise<CustomFieldDefinition[]> {
  const supabase = await createAdminClient();
  const { data, error } = await supabase
    .from("custom_field_definitions")
    .select("*")
    .eq("team_id", teamId)
    .order("position", { ascending: true });

  if (error) {
    console.error("Error fetching custom field definitions:", error);
    return [];
  }
  return data || [];
}

/**
 * Fields that apply to a given pipeline: the team's pipeline-agnostic fields
 * (pipeline_id IS NULL) plus the ones scoped to this pipeline. When the item
 * has no pipeline, only the team-wide fields apply. See migration 00144.
 */
export async function getCustomFieldDefinitionsForPipeline(
  teamId: string,
  pipelineId: string | null,
): Promise<CustomFieldDefinition[]> {
  const supabase = await createAdminClient();
  let query = supabase
    .from("custom_field_definitions")
    .select("*")
    .eq("team_id", teamId);

  if (pipelineId) {
    query = query.or(`pipeline_id.is.null,pipeline_id.eq.${pipelineId}`);
  } else {
    query = query.is("pipeline_id", null);
  }

  const { data, error } = await query.order("position", { ascending: true });
  if (error) {
    console.error("Error fetching pipeline custom field definitions:", error);
    return [];
  }
  return data || [];
}

export async function createCustomField(
  teamId: string,
  data: {
    name: string;
    slug: string;
    field_type: string;
    options?: string[];
    position: number;
    is_required?: boolean;
    show_on_card?: boolean;
    pipeline_id?: string | null;
  },
): Promise<CustomFieldDefinition | null> {
  const supabase = await createAdminClient();
  const orgId = await getEffectiveOrgId();
  if (!orgId) return null;

  const { data: field, error } = await supabase
    .from("custom_field_definitions")
    .insert({
      org_id: orgId,
      team_id: teamId,
      name: data.name,
      slug: data.slug,
      field_type: data.field_type,
      options: data.options ? data.options : null,
      position: data.position,
      is_required: data.is_required || false,
      show_on_card: data.show_on_card || false,
      pipeline_id: data.pipeline_id ?? null,
    })
    .select()
    .single();

  if (error) {
    console.error("Error creating custom field:", error);
    return null;
  }

  revalidatePath("/", "layout");
  return field;
}

export async function updateCustomField(
  fieldId: string,
  data: {
    name?: string;
    field_type?: string;
    options?: string[];
    position?: number;
    is_required?: boolean;
    show_on_card?: boolean;
    pipeline_id?: string | null;
  },
): Promise<CustomFieldDefinition | null> {
  const supabase = await createAdminClient();

  const updateData: Record<string, unknown> = {};
  if (data.name !== undefined) updateData.name = data.name;
  if (data.field_type !== undefined) updateData.field_type = data.field_type;
  if (data.options !== undefined) updateData.options = data.options;
  if (data.position !== undefined) updateData.position = data.position;
  if (data.is_required !== undefined) updateData.is_required = data.is_required;
  if (data.show_on_card !== undefined)
    updateData.show_on_card = data.show_on_card;
  if (data.pipeline_id !== undefined)
    updateData.pipeline_id = data.pipeline_id;

  const { data: field, error } = await supabase
    .from("custom_field_definitions")
    .update(updateData)
    .eq("id", fieldId)
    .select()
    .single();

  if (error) {
    console.error("Error updating custom field:", error);
    return null;
  }

  revalidatePath("/", "layout");
  return field;
}

export async function deleteCustomField(fieldId: string): Promise<boolean> {
  const supabase = await createAdminClient();

  // Delete all values first (CASCADE should handle this, but be safe)
  await supabase
    .from("task_custom_field_values")
    .delete()
    .eq("field_id", fieldId);

  const { error } = await supabase
    .from("custom_field_definitions")
    .delete()
    .eq("id", fieldId);

  if (error) {
    console.error("Error deleting custom field:", error);
    return false;
  }

  revalidatePath("/", "layout");
  return true;
}

// ============================================================
// Task Custom Field Values
// ============================================================

export async function getTaskCustomFieldValues(
  taskId: string,
): Promise<TaskCustomFieldValue[]> {
  const supabase = await createAdminClient();
  const { data, error } = await supabase
    .from("task_custom_field_values")
    .select("*")
    .eq("task_id", taskId);

  if (error) {
    console.error("Error fetching task custom field values:", error);
    return [];
  }
  return data || [];
}

export async function setTaskCustomFieldValue(
  taskId: string,
  fieldId: string,
  value: string | null,
): Promise<boolean> {
  const supabase = await createAdminClient();

  const { error } = await supabase.from("task_custom_field_values").upsert(
    {
      task_id: taskId,
      field_id: fieldId,
      value: value,
    },
    { onConflict: "task_id,field_id" },
  );

  if (error) {
    console.error("Error setting task custom field value:", error);
    return false;
  }

  revalidatePath("/", "layout");
  return true;
}

export async function bulkSetTaskCustomFieldValues(
  taskId: string,
  values: { fieldId: string; value: string | null }[],
): Promise<boolean> {
  const supabase = await createAdminClient();

  const rows = values.map((v) => ({
    task_id: taskId,
    field_id: v.fieldId,
    value: v.value,
  }));

  const { error } = await supabase
    .from("task_custom_field_values")
    .upsert(rows, { onConflict: "task_id,field_id" });

  if (error) {
    console.error("Error bulk setting task custom field values:", error);
    return false;
  }

  revalidatePath("/", "layout");
  return true;
}

// ============================================================
// Task Pipeline Stage
// ============================================================

export async function moveTaskToStage(
  taskId: string,
  stageId: string | null,
): Promise<boolean> {
  const supabase = await createAdminClient();

  const { error } = await supabase
    .from("tasks")
    .update({ pipeline_stage_id: stageId })
    .eq("id", taskId);

  if (error) {
    console.error("Error moving task to stage:", error);
    return false;
  }

  revalidatePath("/", "layout");
  return true;
}

/**
 * Auto-assign tasks to pipeline stages based on their current status.
 * Called after saving pipeline stages to map existing tasks to columns.
 */
export async function autoAssignTasksToStages(
  teamId: string,
): Promise<boolean> {
  const supabase = await createAdminClient();

  const { data: stages } = await supabase
    .from("pipeline_stages")
    .select("id, maps_to_status")
    .eq("team_id", teamId);

  if (!stages || stages.length === 0) return false;

  // Build status -> stage_id map (first match wins)
  const statusToStage: Record<string, string> = {};
  for (const stage of stages) {
    if (stage.maps_to_status && !statusToStage[stage.maps_to_status]) {
      statusToStage[stage.maps_to_status] = stage.id;
    }
  }

  // Assign tasks that have no pipeline_stage_id
  for (const [status, stageId] of Object.entries(statusToStage)) {
    await supabase
      .from("tasks")
      .update({ pipeline_stage_id: stageId })
      .eq("team_id", teamId)
      .eq("status", status)
      .is("pipeline_stage_id", null);
  }

  revalidatePath("/", "layout");
  return true;
}
