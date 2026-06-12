"use server";

import { createClient, createAdminClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { Retro, RetroColumn } from "@/lib/types/retros";
import {
  CreateRetroSchema,
  UpdateRetroSchema,
  AddRetroItemSchema,
  UpdateRetroItemSchema,
  RemoveRetroItemSchema,
  UpdateRetroScoresSchema,
} from "@/lib/validations/retros";
import { type ActionResult, success, error } from "@/lib/types/actions";
import { getServerContext } from "@/lib/core/context";
import {
  getRetrosCore,
  getRetroByIdCore,
  getRetroForSprintCore,
  createRetroCore,
  updateRetroCore,
  deleteRetroCore,
  addRetroItemCore,
  removeRetroItemCore,
  updateRetroItemCore,
  moveRetroItemCore,
  updateRetroScoresCore,
} from "@/lib/core/retros";

export async function getRetros(options?: {
  limit?: number;
  teamId?: string;
  sprintId?: string;
}): Promise<Retro[]> {
  const ctx = await getServerContext();
  if (!ctx) return [];

  const supabase = await createAdminClient();
  const result = await getRetrosCore(ctx, supabase, options);

  return result.ok ? result.data : [];
}

export async function getRetro(id: string): Promise<Retro | null> {
  const ctx = await getServerContext();
  if (!ctx) return null;

  const supabase = await createAdminClient();
  const result = await getRetroByIdCore(id, ctx, supabase);

  return result.ok ? result.data : null;
}

export async function getRetroForSprint(
  sprintId: string,
): Promise<Retro | null> {
  const ctx = await getServerContext();
  if (!ctx) return null;

  const supabase = await createAdminClient();
  const result = await getRetroForSprintCore(sprintId, ctx, supabase);

  return result.ok ? result.data : null;
}

export async function createRetro(
  input: unknown,
): Promise<ActionResult<Retro>> {
  const parsed = CreateRetroSchema.safeParse(input);
  if (!parsed.success) {
    return error(parsed.error.issues[0].message);
  }

  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();
  const result = await createRetroCore(
    {
      sprint_id: parsed.data.sprint_id,
      team_id: parsed.data.team_id,
      facilitator_id: parsed.data.facilitator_id,
    },
    ctx,
    supabase,
  );

  if (!result.ok) {
    return error(result.error);
  }

  revalidatePath("/retros");
  return success(result.data);
}

export async function updateRetro(
  id: string,
  input: unknown,
): Promise<ActionResult<Retro>> {
  const parsed = UpdateRetroSchema.safeParse(input);
  if (!parsed.success) {
    return error(parsed.error.issues[0].message);
  }

  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();
  const result = await updateRetroCore(id, parsed.data, ctx, supabase);

  if (!result.ok) {
    return error(result.error);
  }

  revalidatePath("/retros");
  revalidatePath(`/retros/${id}`);
  return success(result.data);
}

export async function deleteRetro(id: string): Promise<ActionResult<void>> {
  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();
  const result = await deleteRetroCore(id, ctx, supabase);

  if (!result.ok) {
    return error(result.error);
  }

  revalidatePath("/retros");
  return success(undefined);
}

export async function addRetroItem(
  retroId: string,
  input: unknown,
): Promise<ActionResult<void>> {
  const parsed = AddRetroItemSchema.safeParse(input);
  if (!parsed.success) {
    return error(parsed.error.issues[0].message);
  }

  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();
  const result = await addRetroItemCore(
    retroId,
    parsed.data.column as RetroColumn,
    parsed.data.item,
    ctx,
    supabase,
  );

  if (!result.ok) {
    return error(result.error);
  }

  revalidatePath("/", "layout");
  return success(undefined);
}

export async function removeRetroItem(
  retroId: string,
  input: unknown,
): Promise<ActionResult<void>> {
  const parsed = RemoveRetroItemSchema.safeParse(input);
  if (!parsed.success) {
    return error(parsed.error.issues[0].message);
  }

  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();
  const result = await removeRetroItemCore(
    retroId,
    parsed.data.column as RetroColumn,
    parsed.data.index,
    ctx,
    supabase,
  );

  if (!result.ok) {
    return error(result.error);
  }

  revalidatePath("/", "layout");
  return success(undefined);
}

export async function updateRetroItem(
  retroId: string,
  input: unknown,
): Promise<ActionResult<void>> {
  const parsed = UpdateRetroItemSchema.safeParse(input);
  if (!parsed.success) {
    return error(parsed.error.issues[0].message);
  }

  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();
  const result = await updateRetroItemCore(
    retroId,
    parsed.data.column as RetroColumn,
    parsed.data.index,
    parsed.data.newText,
    ctx,
    supabase,
  );

  if (!result.ok) {
    return error(result.error);
  }

  revalidatePath("/", "layout");
  return success(undefined);
}

export async function moveRetroItem(
  retroId: string,
  input: {
    fromColumn: RetroColumn;
    toColumn: RetroColumn;
    fromIndex: number;
  },
): Promise<ActionResult<void>> {
  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();
  const result = await moveRetroItemCore(
    retroId,
    input.fromColumn,
    input.toColumn,
    input.fromIndex,
    ctx,
    supabase,
  );

  if (!result.ok) {
    return error(result.error);
  }

  revalidatePath("/", "layout");
  return success(undefined);
}

export async function updateRetroScores(
  retroId: string,
  input: unknown,
): Promise<ActionResult<void>> {
  const parsed = UpdateRetroScoresSchema.safeParse(input);
  if (!parsed.success) {
    return error(parsed.error.issues[0].message);
  }

  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();
  const result = await updateRetroScoresCore(
    retroId,
    parsed.data,
    ctx,
    supabase,
  );

  if (!result.ok) {
    return error(result.error);
  }

  revalidatePath("/retros");
  revalidatePath(`/retros/${retroId}`);
  return success(undefined);
}

export async function getSprints(): Promise<
  { id: string; name: string; number: number }[]
> {
  const ctx = await getServerContext();
  if (!ctx) return [];

  const supabase = await createAdminClient();

  const { data, error: queryError } = await supabase
    .from("sprints")
    .select("id, name, number")
    .eq("org_id", ctx.orgId)
    .is("archived_at", null)
    .order("start_date", { ascending: false })
    .limit(20);

  if (queryError) {
    console.error("Error fetching sprints:", queryError);
    return [];
  }

  return data || [];
}
