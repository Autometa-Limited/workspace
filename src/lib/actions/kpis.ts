"use server";

import { createClient, createAdminClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import type {
  Kpi,
  KpiWithRelations,
  KpiMeasurement,
} from "@/lib/types/kpis";
import {
  CreateKpiSchema,
  UpdateKpiSchema,
  RecordMeasurementSchema,
  UpdateMeasurementSchema,
} from "@/lib/validations/kpis";
import {
  type ActionResult,
  success,
  error,
  getPostgresErrorMessage,
} from "@/lib/types/actions";
import { getServerContext } from "@/lib/core/context";
import {
  getKpisCore,
  getKpiByIdCore,
  createKpiCore,
  updateKpiCore,
  deleteKpiCore,
  createMeasurementCore,
  deleteMeasurementCore,
} from "@/lib/core/kpis";

// ============ KPI CRUD ============

/**
 * Get all KPIs for the current organization
 * Non-owners only see KPIs for their teams
 */
export async function getKpis(): Promise<KpiWithRelations[]> {
  const ctx = await getServerContext();
  if (!ctx) return [];

  const supabase = await createAdminClient();
  const result = await getKpisCore(ctx, supabase);

  return result.ok ? result.data : [];
}

export async function getKpi(id: string): Promise<KpiWithRelations | null> {
  const ctx = await getServerContext();
  if (!ctx) return null;

  const supabase = await createAdminClient();
  const result = await getKpiByIdCore(id, ctx, supabase);

  return result.ok ? result.data : null;
}

export async function createKpi(input: unknown): Promise<ActionResult<Kpi>> {
  const parsed = CreateKpiSchema.safeParse(input);
  if (!parsed.success) {
    return error(parsed.error.issues[0].message);
  }

  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();
  const result = await createKpiCore(
    {
      name: parsed.data.name,
      description: parsed.data.description,
      team_id: parsed.data.team_id,
      owner_id: parsed.data.owner_id,
      target_value: parsed.data.target_value,
      unit: parsed.data.unit,
      frequency: parsed.data.frequency,
      direction: parsed.data.direction,
      source: parsed.data.source,
    },
    ctx,
    supabase
  );

  if (!result.ok) {
    return error(result.error);
  }

  revalidatePath("/kpis");
  return success(result.data);
}

export async function updateKpi(
  id: string,
  input: unknown
): Promise<ActionResult<Kpi>> {
  const parsed = UpdateKpiSchema.safeParse(input);
  if (!parsed.success) {
    return error(parsed.error.issues[0].message);
  }

  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();
  const result = await updateKpiCore(id, parsed.data, ctx, supabase);

  if (!result.ok) {
    return error(result.error);
  }

  revalidatePath("/kpis");
  return success(result.data);
}

export async function deleteKpi(id: string): Promise<ActionResult<void>> {
  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();
  const result = await deleteKpiCore(id, ctx, supabase);

  if (!result.ok) {
    return error(result.error);
  }

  revalidatePath("/kpis");
  return success(undefined);
}

// ============ KPI MEASUREMENTS CRUD ============

export async function getKpiMeasurements(
  kpiId: string,
  limit = 30
): Promise<KpiMeasurement[]> {
  const supabase = await createAdminClient();

  const { data, error: queryError } = await supabase
    .from("kpi_measurements")
    .select("*")
    .eq("kpi_id", kpiId)
    .order("date", { ascending: false })
    .limit(limit);

  if (queryError) {
    console.error("Error fetching measurements:", queryError);
    return [];
  }

  return data || [];
}

export async function createMeasurement(
  input: unknown
): Promise<ActionResult<KpiMeasurement>> {
  const parsed = RecordMeasurementSchema.safeParse(input);
  if (!parsed.success) {
    return error(parsed.error.issues[0].message);
  }

  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();
  const result = await createMeasurementCore(
    {
      kpi_id: parsed.data.kpi_id,
      value: parsed.data.value,
      date: parsed.data.date,
      notes: parsed.data.notes,
    },
    ctx,
    supabase
  );

  if (!result.ok) {
    return error(result.error);
  }

  revalidatePath("/kpis");
  return success(result.data);
}

export async function updateMeasurement(
  id: string,
  input: unknown
): Promise<ActionResult<KpiMeasurement>> {
  const parsed = UpdateMeasurementSchema.safeParse(input);
  if (!parsed.success) {
    return error(parsed.error.issues[0].message);
  }

  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();

  const { data, error: updateError } = await supabase
    .from("kpi_measurements")
    .update(parsed.data)
    .eq("id", id)
    .select()
    .single();

  if (updateError) {
    console.error("Error updating measurement:", updateError);
    return error(getPostgresErrorMessage(updateError.code, updateError.message));
  }

  revalidatePath("/kpis");
  return success(data);
}

export async function deleteMeasurement(id: string): Promise<ActionResult<void>> {
  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();
  const result = await deleteMeasurementCore(id, ctx, supabase);

  if (!result.ok) {
    return error(result.error);
  }

  revalidatePath("/kpis");
  return success(undefined);
}
