"use server";

/**
 * Page-level permission server actions backing the Share dialog and the
 * MCP tools. Mirrors Notion's per-page share semantics on top of the
 * existing teamspace ACL:
 *
 *   - `principal_type` is one of user / team / public (guest is in the
 *     schema for future use but not exposed by these actions yet).
 *   - `access` is one of admin / edit / comment / read / none. `none`
 *     is an explicit revoke that overrides any inherited or teamspace
 *     access.
 *   - Permissions inherit down the tree: an explicit grant on a parent
 *     extends to descendants unless a descendant overrides it. The
 *     read-path resolver lives in workspace.ts (getPagePermissionDecision).
 *
 * Authorisation: only org_owners or principals with `admin` on the page
 * (or an ancestor) may list / grant / update / revoke. Everyone else
 * gets a thrown error so the UI can surface a clear denial.
 */

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/data/common";

export type PrincipalType = "user" | "team" | "public";
export type PageAccess = "admin" | "edit" | "comment" | "read" | "none";

export interface PagePermissionRow {
  id: string;
  page_id: string;
  principal_type: PrincipalType;
  principal_id: string | null;
  access: PageAccess;
  granted_by: string | null;
  expires_at: string | null;
  created_at: string;
  // Joined display fields (best-effort — null if the principal disappeared)
  principal_name?: string | null;
  principal_avatar_url?: string | null;
}

// Ranks access levels so a higher grant on an ancestor beats a lower
// one on a parent (and admin everywhere implies manage rights).
const ACCESS_RANK: Record<PageAccess, number> = {
  none: -1,
  read: 0,
  comment: 1,
  edit: 2,
  admin: 3,
};

// Fetches the page + ancestor IDs in one round-trip via the
// get_page_ancestors recursive CTE (00121). Replaces the previous
// N+1 workspace_pages walk so resolveCallerAccess only needs 2
// queries (RPC + page_permissions) instead of up to 17.
async function walkAncestorChain(
  supabase: Awaited<ReturnType<typeof createAdminClient>>,
  pageId: string,
  orgId: string,
): Promise<string[]> {
  const { data } = await supabase.rpc("get_page_ancestors", {
    p_page_id: pageId,
    p_org_id: orgId,
  });
  const rows = (data as Array<{ id: string }> | null) ?? [];
  if (rows.length === 0) return [pageId];
  return rows.map((r) => r.id);
}

// Resolves the highest access the caller has on the page (page itself +
// ancestors). Org_owners always resolve to admin. Returns null if the
// caller has no matching grant anywhere.
async function resolveCallerAccess(
  supabase: Awaited<ReturnType<typeof createAdminClient>>,
  pageId: string,
  user: { id: string; role: string; team_ids?: string[]; org_id: string },
): Promise<PageAccess | null> {
  if (user.role === "org_owner") return "admin";

  const chain = await walkAncestorChain(supabase, pageId, user.org_id);
  const { data: rows } = await supabase
    .from("page_permissions")
    .select("page_id, principal_type, principal_id, access, expires_at")
    .in("page_id", chain);
  if (!rows || rows.length === 0) return null;

  const now = Date.now();
  const teamIds = user.team_ids ?? [];
  let best: PageAccess | null = null;
  for (const r of rows as Array<{
    page_id: string;
    principal_type: string;
    principal_id: string | null;
    access: string;
    expires_at: string | null;
  }>) {
    if (r.expires_at && new Date(r.expires_at).getTime() < now) continue;
    const matches =
      (r.principal_type === "user" && r.principal_id === user.id) ||
      (r.principal_type === "team" &&
        !!r.principal_id &&
        teamIds.includes(r.principal_id)) ||
      r.principal_type === "public";
    if (!matches) continue;
    const access = r.access as PageAccess;
    if (
      best === null ||
      ACCESS_RANK[access] > ACCESS_RANK[best]
    ) {
      best = access;
    }
  }
  return best;
}

async function requireAdminAccess(
  supabase: Awaited<ReturnType<typeof createAdminClient>>,
  pageId: string,
  user: { id: string; role: string; team_ids?: string[]; org_id: string },
): Promise<void> {
  const access = await resolveCallerAccess(supabase, pageId, user);
  if (access !== "admin") {
    throw new Error("Not authorised to manage permissions on this page");
  }
}

// Confirms the page exists and lives in the caller's org so the actions
// can't be coaxed into operating across tenants.
async function loadPageForOrg(
  supabase: Awaited<ReturnType<typeof createAdminClient>>,
  pageId: string,
  orgId: string,
): Promise<{ id: string; org_id: string } | null> {
  const { data } = await supabase
    .from("workspace_pages")
    .select("id, org_id")
    .eq("id", pageId)
    .eq("org_id", orgId)
    .maybeSingle();
  return (data as { id: string; org_id: string } | null) ?? null;
}

// ============================================================
// Public actions
// ============================================================

/**
 * Lists every permission row directly attached to the given page. Does
 * not walk ancestors — use this for the Share dialog "people with
 * access to this page" list. Inherited grants come back from the
 * read-path enforcement; the UI surfaces them separately so users can
 * see where access originated.
 */
export async function listPagePermissions(
  pageId: string,
): Promise<PagePermissionRow[]> {
  const user = await getCurrentUser();
  if (!user) return [];
  const supabase = await createAdminClient();
  const page = await loadPageForOrg(supabase, pageId, user.org_id);
  if (!page) return [];

  // Anyone who can see the page can see who else has explicit access.
  // Restricting this to admins would block the natural "who's on this
  // page" affordance every Notion-like UI exposes.
  const { data, error } = await supabase
    .from("page_permissions")
    .select("id, page_id, principal_type, principal_id, access, granted_by, expires_at, created_at")
    .eq("page_id", pageId)
    .order("created_at", { ascending: true });
  if (error) {
    console.error("[listPagePermissions]", error);
    return [];
  }

  const rows = (data ?? []) as PagePermissionRow[];
  // Hydrate principal display fields in one batched query per type.
  const userIds = rows
    .filter((r) => r.principal_type === "user" && r.principal_id)
    .map((r) => r.principal_id as string);
  const teamIds = rows
    .filter((r) => r.principal_type === "team" && r.principal_id)
    .map((r) => r.principal_id as string);

  const [{ data: persons }, { data: teams }] = await Promise.all([
    userIds.length > 0
      ? supabase
          .from("people")
          .select("id, name, avatar_url")
          .in("id", userIds)
      : Promise.resolve({ data: [] as Array<{ id: string; name: string; avatar_url: string | null }> }),
    teamIds.length > 0
      ? supabase.from("teams").select("id, name").in("id", teamIds)
      : Promise.resolve({ data: [] as Array<{ id: string; name: string }> }),
  ]);

  const personIndex = new Map((persons ?? []).map((p) => [p.id, p]));
  const teamIndex = new Map((teams ?? []).map((t) => [t.id, t]));

  return rows.map((r) => {
    if (r.principal_type === "user" && r.principal_id) {
      const p = personIndex.get(r.principal_id);
      return {
        ...r,
        principal_name: p?.name ?? null,
        principal_avatar_url: p?.avatar_url ?? null,
      };
    }
    if (r.principal_type === "team" && r.principal_id) {
      const t = teamIndex.get(r.principal_id);
      return { ...r, principal_name: t?.name ?? null, principal_avatar_url: null };
    }
    return { ...r, principal_name: "Everyone in workspace", principal_avatar_url: null };
  });
}

export async function grantPagePermission(args: {
  pageId: string;
  principal_type: PrincipalType;
  principal_id: string | null; // null only when principal_type === "public"
  access: PageAccess;
  expires_at?: string | null;
}): Promise<PagePermissionRow> {
  const user = await getCurrentUser();
  if (!user) throw new Error("Not signed in");
  if (args.principal_type !== "public" && !args.principal_id) {
    throw new Error("principal_id is required for user/team principals");
  }
  const supabase = await createAdminClient();
  const page = await loadPageForOrg(supabase, args.pageId, user.org_id);
  if (!page) throw new Error("Page not found");
  await requireAdminAccess(supabase, args.pageId, user);

  // Upsert: a re-grant on the same (page, principal) updates access
  // in place rather than spawning duplicates. Backed by the two
  // partial unique indexes in 00120_page_permissions_unique
  // (NOT NULL principal_id vs the single public row per page).
  const principalId =
    args.principal_type === "public" ? null : args.principal_id;
  const query = supabase
    .from("page_permissions")
    .select("id")
    .eq("page_id", args.pageId)
    .eq("principal_type", args.principal_type);
  const { data: existing } = await (
    principalId === null
      ? query.is("principal_id", null)
      : query.eq("principal_id", principalId)
  ).maybeSingle();

  let row: PagePermissionRow;
  if (existing?.id) {
    const { data, error } = await supabase
      .from("page_permissions")
      .update({
        access: args.access,
        expires_at: args.expires_at ?? null,
        granted_by: user.id,
      })
      .eq("id", existing.id)
      .select("id, page_id, principal_type, principal_id, access, granted_by, expires_at, created_at")
      .single();
    if (error) throw new Error(error.message);
    row = data as PagePermissionRow;
  } else {
    const { data, error } = await supabase
      .from("page_permissions")
      .insert({
        org_id: page.org_id,
        page_id: args.pageId,
        principal_type: args.principal_type,
        principal_id: principalId,
        access: args.access,
        granted_by: user.id,
        expires_at: args.expires_at ?? null,
      })
      .select("id, page_id, principal_type, principal_id, access, granted_by, expires_at, created_at")
      .single();
    if (error) throw new Error(error.message);
    row = data as PagePermissionRow;
  }

  revalidatePath(`/org/[orgSlug]/workspace/${args.pageId}`, "page");
  return row;
}

export async function updatePagePermission(
  permissionId: string,
  access: PageAccess,
): Promise<PagePermissionRow> {
  const user = await getCurrentUser();
  if (!user) throw new Error("Not signed in");
  const supabase = await createAdminClient();

  const { data: existing } = await supabase
    .from("page_permissions")
    .select("id, page_id, org_id")
    .eq("id", permissionId)
    .maybeSingle();
  if (!existing || existing.org_id !== user.org_id) {
    throw new Error("Permission not found");
  }
  await requireAdminAccess(supabase, existing.page_id as string, user);

  const { data, error } = await supabase
    .from("page_permissions")
    .update({ access, granted_by: user.id })
    .eq("id", permissionId)
    .select("id, page_id, principal_type, principal_id, access, granted_by, expires_at, created_at")
    .single();
  if (error) throw new Error(error.message);

  revalidatePath(`/org/[orgSlug]/workspace/${existing.page_id}`, "page");
  return data as PagePermissionRow;
}

/**
 * Bundles the Share dialog's bootstrap data — existing grants, list
 * of org people, list of teams, and whether the caller can manage
 * permissions on this page. ONE server action so the client doesn't
 * run two parallel actions that both call getCurrentUser() — Next.js
 * 16 Turbopack panics on overlapping cookie reads (see the comment
 * on canAccessTeamspaceForPage in workspace.ts).
 */
export async function getShareDialogBootstrap(
  pageId: string,
): Promise<{
  canManage: boolean;
  permissions: PagePermissionRow[];
  people: Array<{ id: string; name: string; avatar_url: string | null }>;
  teams: Array<{ id: string; name: string }>;
}> {
  const user = await getCurrentUser();
  if (!user) {
    return { canManage: false, permissions: [], people: [], teams: [] };
  }
  const supabase = await createAdminClient();
  const page = await loadPageForOrg(supabase, pageId, user.org_id);
  if (!page) {
    return { canManage: false, permissions: [], people: [], teams: [] };
  }

  // Safe to parallelize now: only one getCurrentUser call has already
  // run above, and these four queries don't touch cookies.
  const [callerAccess, permsRes, peopleRes, teamsRes] = await Promise.all([
    resolveCallerAccess(supabase, pageId, user),
    supabase
      .from("page_permissions")
      .select("id, page_id, principal_type, principal_id, access, granted_by, expires_at, created_at")
      .eq("page_id", pageId)
      .order("created_at", { ascending: true }),
    supabase
      .from("people")
      .select("id, name, avatar_url")
      .eq("org_id", user.org_id)
      .eq("is_active", true)
      .order("name"),
    supabase
      .from("teams")
      .select("id, name")
      .eq("org_id", user.org_id)
      .order("name"),
  ]);

  // Hydrate principal display fields in one batched query per type.
  const permRows = (permsRes.data ?? []) as PagePermissionRow[];
  const userIds = permRows
    .filter((r) => r.principal_type === "user" && r.principal_id)
    .map((r) => r.principal_id as string);
  const teamIds = permRows
    .filter((r) => r.principal_type === "team" && r.principal_id)
    .map((r) => r.principal_id as string);

  const [personLookup, teamLookup] = await Promise.all([
    userIds.length > 0
      ? supabase.from("people").select("id, name, avatar_url").in("id", userIds)
      : Promise.resolve({ data: [] as Array<{ id: string; name: string; avatar_url: string | null }> }),
    teamIds.length > 0
      ? supabase.from("teams").select("id, name").in("id", teamIds)
      : Promise.resolve({ data: [] as Array<{ id: string; name: string }> }),
  ]);

  const personIndex = new Map((personLookup.data ?? []).map((p) => [p.id, p]));
  const teamIndex = new Map((teamLookup.data ?? []).map((t) => [t.id, t]));

  const hydrated = permRows.map((r) => {
    if (r.principal_type === "user" && r.principal_id) {
      const p = personIndex.get(r.principal_id);
      return {
        ...r,
        principal_name: p?.name ?? null,
        principal_avatar_url: p?.avatar_url ?? null,
      };
    }
    if (r.principal_type === "team" && r.principal_id) {
      const t = teamIndex.get(r.principal_id);
      return { ...r, principal_name: t?.name ?? null, principal_avatar_url: null };
    }
    return {
      ...r,
      principal_name: "Everyone in workspace",
      principal_avatar_url: null,
    };
  });

  return {
    canManage: callerAccess === "admin",
    permissions: hydrated,
    people: (peopleRes.data ?? []) as Array<{
      id: string;
      name: string;
      avatar_url: string | null;
    }>,
    teams: (teamsRes.data ?? []) as Array<{ id: string; name: string }>,
  };
}

export async function revokePagePermission(
  permissionId: string,
): Promise<void> {
  const user = await getCurrentUser();
  if (!user) throw new Error("Not signed in");
  const supabase = await createAdminClient();

  const { data: existing } = await supabase
    .from("page_permissions")
    .select("id, page_id, org_id")
    .eq("id", permissionId)
    .maybeSingle();
  if (!existing || existing.org_id !== user.org_id) {
    throw new Error("Permission not found");
  }
  await requireAdminAccess(supabase, existing.page_id as string, user);

  const { error } = await supabase
    .from("page_permissions")
    .delete()
    .eq("id", permissionId);
  if (error) throw new Error(error.message);

  revalidatePath(`/org/[orgSlug]/workspace/${existing.page_id}`, "page");
}
