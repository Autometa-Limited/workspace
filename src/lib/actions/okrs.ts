"use server";

import { revalidatePath, unstable_cache, updateTag } from "next/cache";
import { createAdminClient } from "@/lib/supabase/server";
import { getServerContext } from "@/lib/core/context";
import { isOwner } from "@/lib/core/helpers/team-filtering";
import {
  CreateCompanyOkrSchema,
  UpdateCompanyOkrSchema,
  CreateTeamOkrSchema,
  UpdateTeamOkrSchema,
  AddKeyResultSchema,
  UpdateKeyResultSchema,
  CloseOKRSchema,
} from "@/lib/validations/okrs";
import {
  ActionResult,
  success,
  error,
  getPostgresErrorMessage,
} from "@/lib/types/actions";
import {
  getCompanyOKRsCore,
  getCompanyOKRByIdCore,
  createCompanyOKRCore,
  updateCompanyOKRCore,
  deleteCompanyOKRCore,
  closeCompanyOKRCore,
  getTeamOKRsCore,
  getTeamOKRByIdCore,
  createTeamOKRCore,
  updateTeamOKRCore,
  deleteTeamOKRCore,
  closeTeamOKRCore,
  addCompanyKeyResultCore,
  addTeamKeyResultCore,
  updateKeyResultCore,
  deleteKeyResultCore,
  getOKRByIdCore,
  type CloseOKRResult,
} from "@/lib/core/okrs";
import type { CompanyOKR, TeamOKR, KeyResult } from "@/lib/types/okrs";

// Helper to revalidate OKR pages across all org paths. The tag invalidation
// makes the cross-request unstable_cache layer below honour mutations the
// same way revalidatePath flushes the route cache.
function revalidateOkrPaths() {
  revalidatePath("/", "layout");
  updateTag("okrs");
}

// Cached raw fetches. Same trans-Pacific RTT problem as workspace —
// every OKR page nav was firing two big joined queries against
// ap-northeast-1 from iad1. Both queries are pure org-level (no
// per-user filtering inside the SELECT), so caching by orgId alone
// is safe; we apply the role / team-membership filter in JS after
// the cache returns.

const cachedCompanyOKRsByOrg = unstable_cache(
  async (orgId: string): Promise<CompanyOKR[]> => {
    const supabase = await createAdminClient();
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
      .eq("org_id", orgId)
      .is("archived_at", null)
      .is("key_results.archived_at", null)
      // tasks are archived when OKRs/sprints close — keep them visible in history
      .order("display_order", { ascending: true })
      .order("created_at", { ascending: false });
    if (error) {
      console.error("Error fetching company OKRs (cached):", error);
      return [];
    }
    return (data || []) as unknown as CompanyOKR[];
  },
  ["company-okrs"],
  { revalidate: 300, tags: ["okrs"] },
);

const cachedTeamOKRsByOrg = unstable_cache(
  async (orgId: string): Promise<TeamOKR[]> => {
    const supabase = await createAdminClient();
    const { data, error } = await supabase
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
      .eq("org_id", orgId)
      .eq("team.is_active", true)
      .is("archived_at", null)
      .is("key_results.archived_at", null)
      // tasks are archived when OKRs/sprints close — keep them visible in history
      .order("display_order", { ascending: true })
      .order("created_at", { ascending: false });
    if (error) {
      console.error("Error fetching team OKRs (cached):", error);
      return [];
    }
    return (data || []) as unknown as TeamOKR[];
  },
  ["team-okrs"],
  { revalidate: 300, tags: ["okrs"] },
);

export async function getCompanyOKRs(
  orgIdOverride?: string,
): Promise<CompanyOKR[]> {
  void orgIdOverride;

  const ctx = await getServerContext();
  if (!ctx) return [];

  // Members don't see company OKRs — return early without touching the
  // cache so we don't shape the result around a falsy gate. The original
  // behaviour was the same; we just kept the gate before the cache call.
  if (!isOwner(ctx)) return [];

  return cachedCompanyOKRsByOrg(ctx.orgId);
}

export async function getTeamOKRs(orgIdOverride?: string): Promise<TeamOKR[]> {
  void orgIdOverride;

  const ctx = await getServerContext();
  if (!ctx) return [];

  const all = await cachedTeamOKRsByOrg(ctx.orgId);

  // Owners see everything; non-owners only their own teams' OKRs.
  // Filtering in JS lets us share one cache entry across an org.
  if (isOwner(ctx)) return all;
  if (ctx.teamIds.length === 0) return [];
  const allowed = new Set(ctx.teamIds);
  return all.filter((okr) => allowed.has(okr.team_id));
}

export async function getCompanyOKRById(
  id: string,
): Promise<CompanyOKR | null> {
  const ctx = await getServerContext();
  if (!ctx) return null;

  const supabase = await createAdminClient();
  const result = await getCompanyOKRByIdCore(id, ctx, supabase);

  return result.ok ? result.data : null;
}

export async function getTeamOKRById(id: string): Promise<TeamOKR | null> {
  const ctx = await getServerContext();
  if (!ctx) return null;

  const supabase = await createAdminClient();
  const result = await getTeamOKRByIdCore(id, ctx, supabase);

  return result.ok ? result.data : null;
}

/**
 * Get an OKR by ID (checks both company and team tables)
 * Returns the OKR and its type
 */
export async function getOKRById(
  id: string,
): Promise<{ okr: CompanyOKR | TeamOKR; type: "company" | "team" } | null> {
  const ctx = await getServerContext();
  if (!ctx) return null;

  const supabase = await createAdminClient();
  const result = await getOKRByIdCore(id, ctx, supabase);

  return result.ok ? result.data : null;
}

export async function createCompanyOKR(
  input: unknown,
): Promise<ActionResult<CompanyOKR>> {
  const parsed = CreateCompanyOkrSchema.safeParse(input);
  if (!parsed.success) {
    return error(parsed.error.issues[0].message);
  }

  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();
  const result = await createCompanyOKRCore(parsed.data, ctx, supabase);

  if (!result.ok) {
    return error(result.error);
  }

  revalidateOkrPaths();
  return success(result.data);
}

export async function createTeamOKR(
  input: unknown,
): Promise<ActionResult<TeamOKR>> {
  const parsed = CreateTeamOkrSchema.safeParse(input);
  if (!parsed.success) {
    return error(parsed.error.issues[0].message);
  }

  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();
  const result = await createTeamOKRCore(parsed.data, ctx, supabase);

  if (!result.ok) {
    return error(result.error);
  }

  revalidateOkrPaths();
  return success(result.data);
}

export async function updateCompanyOKR(
  id: string,
  input: unknown,
): Promise<ActionResult<void>> {
  const parsed = UpdateCompanyOkrSchema.safeParse(input);
  if (!parsed.success) {
    return error(parsed.error.issues[0].message);
  }

  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();
  const result = await updateCompanyOKRCore(id, parsed.data, ctx, supabase);

  if (!result.ok) {
    return error(result.error);
  }

  revalidateOkrPaths();
  return success(undefined);
}

export async function updateTeamOKR(
  id: string,
  input: unknown,
): Promise<ActionResult<void>> {
  const parsed = UpdateTeamOkrSchema.safeParse(input);
  if (!parsed.success) {
    return error(parsed.error.issues[0].message);
  }

  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();
  const result = await updateTeamOKRCore(id, parsed.data, ctx, supabase);

  if (!result.ok) {
    return error(result.error);
  }

  revalidateOkrPaths();
  return success(undefined);
}

export async function deleteCompanyOKR(
  id: string,
): Promise<ActionResult<void>> {
  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();
  const result = await deleteCompanyOKRCore(id, ctx, supabase);

  if (!result.ok) {
    return error(result.error);
  }

  revalidateOkrPaths();
  return success(undefined);
}

export async function deleteTeamOKR(id: string): Promise<ActionResult<void>> {
  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();
  const result = await deleteTeamOKRCore(id, ctx, supabase);

  if (!result.ok) {
    return error(result.error);
  }

  revalidateOkrPaths();
  return success(undefined);
}

export async function closeCompanyOKR(
  id: string,
  input: unknown,
): Promise<ActionResult<CloseOKRResult>> {
  const parsed = CloseOKRSchema.safeParse(input);
  if (!parsed.success) {
    return error(parsed.error.issues[0].message);
  }

  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();
  const result = await closeCompanyOKRCore(id, parsed.data, ctx, supabase);

  if (!result.ok) {
    return error(result.error);
  }

  revalidateOkrPaths();
  return success(result.data);
}

export async function closeTeamOKR(
  id: string,
  input: unknown,
): Promise<ActionResult<CloseOKRResult>> {
  const parsed = CloseOKRSchema.safeParse(input);
  if (!parsed.success) {
    return error(parsed.error.issues[0].message);
  }

  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();
  const result = await closeTeamOKRCore(id, parsed.data, ctx, supabase);

  if (!result.ok) {
    return error(result.error);
  }

  revalidateOkrPaths();
  return success(result.data);
}

export async function addKeyResult(
  type: "company" | "team",
  okrId: string,
  input: unknown,
): Promise<ActionResult<KeyResult>> {
  const parsed = AddKeyResultSchema.safeParse(input);
  if (!parsed.success) {
    return error(parsed.error.issues[0].message);
  }

  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();

  const result =
    type === "company"
      ? await addCompanyKeyResultCore(okrId, parsed.data, ctx, supabase)
      : await addTeamKeyResultCore(okrId, parsed.data, ctx, supabase);

  if (!result.ok) {
    return error(result.error);
  }

  revalidateOkrPaths();
  return success(result.data);
}

export async function updateKeyResult(
  type: "company" | "team",
  id: string,
  input: unknown,
): Promise<ActionResult<void>> {
  const parsed = UpdateKeyResultSchema.safeParse(input);
  if (!parsed.success) {
    return error(parsed.error.issues[0].message);
  }

  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();
  const result = await updateKeyResultCore(
    type,
    id,
    parsed.data,
    ctx,
    supabase,
  );

  if (!result.ok) {
    return error(result.error);
  }

  revalidateOkrPaths();
  return success(undefined);
}

export async function deleteKeyResult(
  type: "company" | "team",
  id: string,
): Promise<ActionResult<void>> {
  const ctx = await getServerContext();
  if (!ctx) {
    return error("Not authenticated");
  }

  const supabase = await createAdminClient();
  const result = await deleteKeyResultCore(type, id, ctx, supabase);

  if (!result.ok) {
    return error(result.error);
  }

  revalidateOkrPaths();
  return success(undefined);
}
