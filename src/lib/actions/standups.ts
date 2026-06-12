"use server";

import { createAdminClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { Standup, StandupWithTasksAndKpis } from "@/lib/types/standups";
import { StandupKpiWithRelations } from "@/lib/types/standup-tasks";
import {
  CreateStandupSchema,
  UpdateStandupSchema,
} from "@/lib/validations/standups";
import { type ActionResult, success, error } from "@/lib/types/actions";
import { getServerContext } from "@/lib/core/context";
import { notifyChannel } from "@/lib/notifications";
import {
  getStandupsCore,
  getStandupsByDateCore,
  getMyStandupCore,
  createStandupCore,
  updateStandupCore,
  deleteStandupCore,
  getStandupDatesCore,
} from "@/lib/core/standups";

// Transform nested Supabase KPI data to our typed format
function transformKpiMeasurements(
  standup: Record<string, unknown>,
): StandupKpiWithRelations[] {
  const rawMeasurements = standup.standup_kpi_measurements as
    | Array<Record<string, unknown>>
    | undefined;
  if (!rawMeasurements || !Array.isArray(rawMeasurements)) return [];

  return rawMeasurements
    .map((item) => {
      // Handle Supabase nested join returning array
      const measurementRaw = item.measurement;
      const measurement = Array.isArray(measurementRaw)
        ? measurementRaw[0]
        : measurementRaw;

      if (!measurement) return null;

      const kpiRaw = (measurement as Record<string, unknown>).kpi;
      const kpi = Array.isArray(kpiRaw) ? kpiRaw[0] : kpiRaw;

      return {
        id: item.id as string,
        kpi_measurement_id: item.kpi_measurement_id as string,
        measurement: {
          id: (measurement as Record<string, unknown>).id as string,
          value: (measurement as Record<string, unknown>).value as number,
          notes: (measurement as Record<string, unknown>).notes as
            | string
            | null,
          date: (measurement as Record<string, unknown>).date as string,
        },
        kpi: kpi
          ? {
              id: (kpi as Record<string, unknown>).id as string,
              name: (kpi as Record<string, unknown>).name as string,
              unit: (kpi as Record<string, unknown>).unit as string | null,
              target_value: (kpi as Record<string, unknown>)
                .target_value as number,
            }
          : { id: "", name: "Unknown", unit: null, target_value: 0 },
      };
    })
    .filter((item): item is StandupKpiWithRelations => item !== null);
}

// Transform standup data to include kpi_measurements
function transformStandupWithKpis(
  standup: Record<string, unknown>,
): StandupWithTasksAndKpis {
  return {
    ...standup,
    kpi_measurements: transformKpiMeasurements(standup),
  } as unknown as StandupWithTasksAndKpis;
}

export async function getStandups(options?: {
  limit?: number;
  personId?: string;
  date?: string;
  since?: string;
}): Promise<StandupWithTasksAndKpis[]> {
  const ctx = await getServerContext();
  if (!ctx) return [];

  const supabase = await createAdminClient();
  const result = await getStandupsCore(ctx, supabase, {
    limit: options?.limit,
    personId: options?.personId,
    date: options?.date,
    since: options?.since,
  });

  if (!result.ok) return [];

  // Transform the data to include properly typed kpi_measurements
  return result.data.map((s) =>
    transformStandupWithKpis(s as unknown as Record<string, unknown>),
  );
}

export async function getTodayStandup(): Promise<Standup | null> {
  const ctx = await getServerContext();
  if (!ctx) return null;

  const supabase = await createAdminClient();
  const result = await getMyStandupCore(ctx, supabase);

  return result.ok ? result.data : null;
}

export async function getStandupById(id: string): Promise<Standup | null> {
  const ctx = await getServerContext();
  if (!ctx) return null;

  const supabase = await createAdminClient();

  const { data, error: queryError } = await supabase
    .from("standups")
    .select(
      `
      *,
      person:people!person_id(id, name, avatar_url)
    `,
    )
    .eq("id", id)
    .eq("org_id", ctx.orgId)
    .single();

  if (queryError) {
    console.error("Error fetching standup:", queryError);
    return null;
  }

  return data;
}

export async function getStandupsByDate(
  date: string,
): Promise<StandupWithTasksAndKpis[]> {
  const ctx = await getServerContext();
  if (!ctx) return [];

  const supabase = await createAdminClient();
  const result = await getStandupsByDateCore(date, ctx, supabase);

  if (!result.ok) return [];

  // Transform the data to include properly typed kpi_measurements
  return result.data.map((s) =>
    transformStandupWithKpis(s as unknown as Record<string, unknown>),
  );
}

export async function createStandup(
  input: unknown,
): Promise<ActionResult<Standup>> {
  const parsed = CreateStandupSchema.safeParse(input);
  if (!parsed.success) {
    return error(parsed.error.issues[0].message);
  }

  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();
  const result = await createStandupCore(
    {
      date: parsed.data.date,
      yesterday: parsed.data.yesterday,
      today: parsed.data.today,
      notes: parsed.data.notes,
      mood: parsed.data.mood,
    },
    ctx,
    supabase,
  );

  if (!result.ok) {
    return error(result.error);
  }

  // Fire-and-forget channel notification
  const { data: person } = await supabase
    .from("people")
    .select("name")
    .eq("id", ctx.personId)
    .single();
  const name = person?.name || "Someone";
  const yesterday = parsed.data.yesterday
    ? `\nYesterday: ${parsed.data.yesterday.slice(0, 200)}`
    : "";
  const today = parsed.data.today
    ? `\nToday: ${parsed.data.today.slice(0, 200)}`
    : "";
  notifyChannel(supabase, ctx.orgId, `Standup by ${name}${yesterday}${today}`);

  revalidatePath("/standups");
  return success(result.data);
}

export async function updateStandup(
  id: string,
  input: unknown,
): Promise<ActionResult<Standup>> {
  const parsed = UpdateStandupSchema.safeParse(input);
  if (!parsed.success) {
    return error(parsed.error.issues[0].message);
  }

  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();
  const result = await updateStandupCore(id, parsed.data, ctx, supabase);

  if (!result.ok) {
    return error(result.error);
  }

  revalidatePath("/standups");
  return success(result.data);
}

export async function deleteStandup(id: string): Promise<ActionResult<void>> {
  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();
  const result = await deleteStandupCore(id, ctx, supabase);

  if (!result.ok) {
    return error(result.error);
  }

  revalidatePath("/standups");
  return success(undefined);
}

export async function getStandupDates(): Promise<string[]> {
  const ctx = await getServerContext();
  if (!ctx) return [];

  const supabase = await createAdminClient();
  const result = await getStandupDatesCore(ctx, supabase);

  return result.ok ? result.data : [];
}
