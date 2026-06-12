"use server";

import { createClient, createAdminClient } from "@/lib/supabase/server";
import { revalidatePath, unstable_cache, updateTag } from "next/cache";
import { Period } from "@/lib/types/periods";
import {
  CreatePeriodSchema,
  UpdatePeriodSchema,
} from "@/lib/validations/periods";
import {
  type ActionResult,
  success,
  error,
} from "@/lib/types/actions";
import { getServerContext } from "@/lib/core/context";
import {
  getPeriodsCore,
  getPeriodByIdCore,
  getParentPeriodsCore,
  createPeriodCore,
  updatePeriodCore,
  deletePeriodCore,
  type PeriodWithCounts,
} from "@/lib/core/periods";

// Periods are pure org-level lookups — every user in an org sees the same
// list, and they change rarely (admin creates a quarterly period maybe
// once every few months). Cache by orgId, tag-invalidated by mutations.
const cachedPeriodsByOrg = unstable_cache(
  async (orgId: string): Promise<PeriodWithCounts[]> => {
    const supabase = await createAdminClient();
    // Mirror getPeriodsCore but without the cookie-derived ctx — we already
    // have a verified orgId by the time we get here.
    const { data } = await supabase
      .from("periods")
      .select(
        `
        *,
        parent_period:periods!parent_period_id(id, name)
      `,
      )
      .eq("org_id", orgId)
      .is("archived_at", null)
      .order("start_date", { ascending: false, nullsFirst: false });

    if (!data || data.length === 0) return [];

    const periodIds = data.map((p) => p.id);
    const [companyKrs, teamKrs] = await Promise.all([
      supabase
        .from("company_key_results")
        .select("period_id")
        .in("period_id", periodIds),
      supabase
        .from("team_key_results")
        .select("period_id")
        .in("period_id", periodIds),
    ]);

    const companyCounts: Record<string, number> = {};
    const teamCounts: Record<string, number> = {};
    for (const kr of companyKrs.data ?? []) {
      if (kr.period_id) companyCounts[kr.period_id] = (companyCounts[kr.period_id] || 0) + 1;
    }
    for (const kr of teamKrs.data ?? []) {
      if (kr.period_id) teamCounts[kr.period_id] = (teamCounts[kr.period_id] || 0) + 1;
    }

    return data.map((p) => ({
      ...p,
      company_kr_count: companyCounts[p.id] || 0,
      team_kr_count: teamCounts[p.id] || 0,
    })) as PeriodWithCounts[];
  },
  ["periods"],
  { revalidate: 300, tags: ["periods"] },
);

export async function getPeriods(): Promise<PeriodWithCounts[]> {
  const ctx = await getServerContext();
  if (!ctx) return [];
  return cachedPeriodsByOrg(ctx.orgId);
}

export async function getPeriod(id: string): Promise<Period | null> {
  const ctx = await getServerContext();
  if (!ctx) return null;

  const supabase = await createAdminClient();
  const result = await getPeriodByIdCore(id, ctx, supabase);

  return result.ok ? result.data : null;
}

export async function getParentPeriods(): Promise<{ id: string; name: string }[]> {
  const ctx = await getServerContext();
  if (!ctx) return [];

  const supabase = await createAdminClient();
  const result = await getParentPeriodsCore(ctx, supabase);

  return result.ok ? result.data : [];
}

export async function createPeriod(input: unknown): Promise<ActionResult<Period>> {
  const parsed = CreatePeriodSchema.safeParse(input);
  if (!parsed.success) {
    return error(parsed.error.issues[0].message);
  }

  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();
  const result = await createPeriodCore(
    {
      name: parsed.data.name,
      type: parsed.data.type,
      start_date: parsed.data.start_date,
      end_date: parsed.data.end_date,
      status: parsed.data.status,
      goals: parsed.data.goals,
      parent_period_id: parsed.data.parent_period_id,
    },
    ctx,
    supabase
  );

  if (!result.ok) {
    return error(result.error);
  }

  revalidatePath("/periods");
  updateTag("periods");
  return success(result.data);
}

export async function updatePeriod(
  id: string,
  input: unknown
): Promise<ActionResult<Period>> {
  const parsed = UpdatePeriodSchema.safeParse(input);
  if (!parsed.success) {
    return error(parsed.error.issues[0].message);
  }

  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();
  const result = await updatePeriodCore(id, parsed.data, ctx, supabase);

  if (!result.ok) {
    return error(result.error);
  }

  revalidatePath("/periods");
  updateTag("periods");
  return success(result.data);
}

export async function deletePeriod(id: string): Promise<ActionResult<void>> {
  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();
  const result = await deletePeriodCore(id, ctx, supabase);

  if (!result.ok) {
    return error(result.error);
  }

  revalidatePath("/periods");
  updateTag("periods");
  return success(undefined);
}
