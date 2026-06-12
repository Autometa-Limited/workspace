/**
 * Cached workspace data accessors.
 *
 * Two-layer caching:
 *   1. React `cache()` — request-scoped memoization. Repeated calls within a
 *      single render hit the cache once.
 *   2. Next.js `unstable_cache` — cross-request persistent cache, tag-
 *      invalidated by mutations. This is the layer that eliminates the
 *      cross-region (Vercel iad1 → Supabase ap-northeast-1) round-trip on
 *      warm requests.
 *
 * Cache keys always include `orgId` — multi-tenant safety. User-scoped data
 * (favourites, ACL-filtered teamspaces) is split: the raw org-level query is
 * cached, the per-user filter runs outside the cache.
 */
import { cache } from "react";
import { unstable_cache } from "next/cache";
import {
  getWorkspaceTree as _getWorkspaceTree,
  getTeamspaces as _getTeamspaces,
  getFavoritePages as _getFavoritePages,
  getWorkspacePage as _getWorkspacePage,
  getWorkspaceNavTree as _getWorkspaceNavTree,
  getPageAncestors as _getPageAncestors,
  getDatabaseProperties as _getDatabaseProperties,
  getDatabaseViews as _getDatabaseViews,
  getDatabaseTemplates as _getDatabaseTemplates,
  getDatabaseRows as _getDatabaseRows,
  getWorkspaceChildren as _getWorkspaceChildren,
  getRowSubpages as _getRowSubpages,
  type WorkspaceTeamspace,
  type WorkspacePage,
  type DatabaseProperty,
  type DatabaseView,
  type DatabaseTemplate,
  type PageAncestor,
} from "@/lib/actions/workspace";
import { getPageCommentCount as _getPageCommentCount } from "@/lib/actions/comments";
import { createAdminClient } from "@/lib/supabase/server";
import { getCurrentUser, getCurrentUserForOrg } from "@/lib/data/common";
import type { SimplePerson } from "@/lib/types/people";

// ── Workspace tree (top-level pages per org) ────────────────────────────────
// Pure org-level query — no user filtering. Changes when a user creates,
// archives, restores, or deletes a top-level page. Tag-revalidated from
// those mutations; 60s TTL is the safety net for missed invalidations.

const cachedWorkspaceTree = unstable_cache(
  (orgId: string) => _getWorkspaceTree(orgId),
  ["workspace-tree"],
  { revalidate: 60, tags: ["workspace-tree"] },
);

export const getWorkspaceTree = cache((orgId: string) =>
  cachedWorkspaceTree(orgId),
);

// ── Teamspaces (visibility-filtered per user) ───────────────────────────────
// Two-layer split because the visibility filter depends on the calling user:
//   - cachedRawTeamspaces: org-level fetch, safe to share across users
//   - cachedUserMemberships: per-user fetch of "members"-mode joins, keyed
//     on (orgId, personId)
// The outer wrapper applies the visibility filter in JS — fast, uncached,
// and avoids the security bug where one user's filtered list would be
// served from cache to another user in the same org.

const cachedRawTeamspaces = unstable_cache(
  async (orgId: string) => {
    const supabase = await createAdminClient();
    const { data, error } = await supabase
      .from("workspace_teamspaces")
      .select("*")
      .eq("org_id", orgId)
      .order("position");
    if (error) {
      console.error("Error fetching raw teamspaces:", error);
      return [];
    }
    return data ?? [];
  },
  ["raw-teamspaces"],
  { revalidate: 300, tags: ["teamspaces"] },
);

const cachedUserMemberships = unstable_cache(
  async (orgId: string, personId: string) => {
    void orgId; // included in cache key for tenant isolation
    const supabase = await createAdminClient();
    const { data, error } = await supabase
      .from("workspace_teamspace_members")
      .select("teamspace_id")
      .eq("person_id", personId);
    if (error) return [] as string[];
    return (data ?? []).map((r) => r.teamspace_id as string);
  },
  ["user-teamspace-memberships"],
  { revalidate: 300, tags: ["teamspaces"] },
);

export const getTeamspaces = cache(
  async (orgId: string): Promise<WorkspaceTeamspace[]> => {
    const all = (await cachedRawTeamspaces(orgId)) as WorkspaceTeamspace[];

    let user: Awaited<ReturnType<typeof getCurrentUser>> = null;
    try {
      user = await getCurrentUser();
    } catch {
      user = null;
    }

    // Cookie-less calling context: fall through to fully-unfiltered list.
    // Matches the original _getTeamspaces fail-open behaviour.
    if (!user) return all;

    const memberIds = new Set(await cachedUserMemberships(orgId, user.id));
    const userTeamIds = new Set(user.team_ids ?? []);
    const isOwner = user.role === "org_owner";

    return all.filter((ts) => {
      if (isOwner) return true;
      if (ts.visibility === "public") return true;
      if (ts.visibility === "private") return ts.created_by === user.id;
      if (ts.visibility === "team")
        return !!ts.team_id && userTeamIds.has(ts.team_id);
      if (ts.visibility === "members") return memberIds.has(ts.id);
      return false;
    });
  },
);

// ── Org people for mentions (org-level, no RBAC) ────────────────────────────
// Used by the workspace header's @mention dropdown — every member of the org
// is mentionable regardless of team membership, matching Notion's behaviour.
// Distinct from `getPeople()` (which still applies team-based RBAC for
// non-workspace surfaces). Cached by orgId only — safe because the result
// has no user-specific filtering.

const cachedOrgPeople = unstable_cache(
  async (orgId: string): Promise<SimplePerson[]> => {
    const supabase = await createAdminClient();
    const { data, error } = await supabase
      .from("people")
      .select("id, name, email, role")
      .eq("org_id", orgId)
      .eq("is_active", true)
      .order("name");
    if (error) {
      console.error("Error fetching org people:", error);
      return [];
    }
    return (data ?? []) as SimplePerson[];
  },
  ["org-people"],
  { revalidate: 300, tags: ["people"] },
);

export const getOrgPeople = cache((orgId: string) => cachedOrgPeople(orgId));

// ── Database schema (properties + views + templates) ────────────────────────
// These rarely change in normal use — schema edits are intentional, infrequent
// admin actions. Caching them eliminates 3 of 4 cross-region queries on every
// database page load (only getDatabaseRows still hits Postgres for fresh data).
//
// Tags are coarse on purpose. A schema/view/template mutation invalidates the
// cache for *every* database in the org, which is heavier than per-database
// invalidation but trivial to wire and impossible to silently miss. The hot
// path is the read; mutations cost nothing extra.

const cachedDatabaseProperties = unstable_cache(
  (databaseId: string) => _getDatabaseProperties(databaseId),
  ["db-properties"],
  { revalidate: 300, tags: ["db-schema"] },
);

export const getDatabaseProperties = cache(
  (databaseId: string): Promise<DatabaseProperty[]> =>
    cachedDatabaseProperties(databaseId),
);

const cachedDatabaseViews = unstable_cache(
  (databaseId: string) => _getDatabaseViews(databaseId),
  ["db-views"],
  { revalidate: 300, tags: ["db-views"] },
);

export const getDatabaseViews = cache(
  (databaseId: string): Promise<DatabaseView[]> =>
    cachedDatabaseViews(databaseId),
);

// Database rows are the only piece of database-page data still hitting
// Postgres on every render — schema is cached above, but rows + values
// + rollups always reload. On the AI Labs Pipeline page (155 rows × 12
// properties × rollup compute) that's the dominant TTFB cost, even from
// Tokyo Vercel ↔ Tokyo Supabase. Returning to the page after navigating
// away forced a full refetch with no benefit to the user — they were
// reading the same data they just read.
//
// 30 s TTL is short enough that another tab's row mutation surfaces
// within a tick, and tag-invalidation from createDatabaseRow /
// updateRowValue / deleteRow short-circuits even that wait — every
// mutation path calls updateTag("db-rows"), so the cache is fresh by
// the time the next read runs. The 30 s window is just the safety net
// for missed invalidations (e.g. mutations that bypass the cached
// path, like raw SQL fixes).
//
// Coarse "db-rows" tag invalidates every database in the org on any
// row change. Cheap to wire and impossible to silently miss; the
// alternative is a per-database tag which would require resolving the
// databaseId at every mutation site (updateRowValue only knows the
// rowId, so it'd need an extra lookup just to bust the right tag).

const cachedDatabaseRows = unstable_cache(
  (databaseId: string) => _getDatabaseRows(databaseId),
  ["db-rows"],
  { revalidate: 30, tags: ["db-rows"] },
);

export const getDatabaseRows = cache(
  (
    databaseId: string,
  ): Promise<{
    rows: WorkspacePage[];
    values: Record<string, Record<string, unknown>>;
  }> => cachedDatabaseRows(databaseId),
);

// Templates need an org check before the cached fetch — same pattern as
// teamspaces: auth runs uncached, the actual query is keyed by (dbId, orgId)
// and cached. Falling back through to the original (`_getDatabaseTemplates`)
// preserves the cookie-only path when no orgId is supplied.

const cachedDatabaseTemplatesRaw = unstable_cache(
  async (databaseId: string, orgId: string): Promise<DatabaseTemplate[]> => {
    const supabase = await createAdminClient();
    const { data, error } = await supabase
      .from("workspace_templates")
      .select("id, name, icon, is_default, child_pages")
      .eq("database_id", databaseId)
      .eq("org_id", orgId)
      .order("is_default", { ascending: false })
      .order("name", { ascending: true });
    if (error || !data) return [];
    return data.map((t) => ({
      id: t.id as string,
      name: t.name as string,
      icon: (t.icon as string | null) ?? null,
      is_default: (t.is_default as boolean) ?? false,
      child_pages_count: Array.isArray(t.child_pages)
        ? (t.child_pages as unknown[]).length
        : 0,
    }));
  },
  ["db-templates"],
  { revalidate: 300, tags: ["db-templates"] },
);

export const getDatabaseTemplates = cache(
  async (databaseId: string, orgId?: string): Promise<DatabaseTemplate[]> => {
    if (orgId) {
      const u = await getCurrentUserForOrg(orgId);
      if (!u) return [];
      return cachedDatabaseTemplatesRaw(databaseId, orgId);
    }
    // Cookie-only path — fall through to the original which derives orgId
    // from the auth cookie. Slower (no cache) but rare; most callers in
    // page.tsx pass orgId explicitly.
    return _getDatabaseTemplates(databaseId);
  },
);

// ── Page-level data (children, ancestors, backlinks, comment count) ────────
// All of these are pageId-keyed (no per-user filtering inside the query),
// so they're safe to cache by id alone. Tag invalidation is wired into the
// matching mutations.

const cachedPageAncestors = unstable_cache(
  (pageId: string, orgId: string) => _getPageAncestors(pageId, orgId),
  ["page-ancestors"],
  { revalidate: 300, tags: ["page-ancestors"] },
);
export const getPageAncestors = cache(
  (pageId: string, orgId: string): Promise<PageAncestor[]> =>
    cachedPageAncestors(pageId, orgId),
);

const cachedWorkspaceChildren = unstable_cache(
  (parentId: string) => _getWorkspaceChildren(parentId),
  ["workspace-children"],
  { revalidate: 60, tags: ["workspace-children"] },
);
export const getWorkspaceChildren = cache(
  (parentId: string): Promise<WorkspacePage[]> =>
    cachedWorkspaceChildren(parentId),
);

const cachedRowSubpages = unstable_cache(
  (rowId: string) => _getRowSubpages(rowId),
  ["row-subpages"],
  { revalidate: 60, tags: ["workspace-children"] },
);
export const getRowSubpages = cache(
  (rowId: string): Promise<WorkspacePage[]> => cachedRowSubpages(rowId),
);

const cachedPageCommentCount = unstable_cache(
  (pageId: string) => _getPageCommentCount(pageId),
  ["page-comment-count"],
  { revalidate: 60, tags: ["page-comment-count"] },
);
export const getPageCommentCount = cache(
  (pageId: string): Promise<number> => cachedPageCommentCount(pageId),
);

// Backlinks need an org-scoped query; the original derives orgId from
// the auth cookie. Split: cached raw query (pageId, orgId), uncached
// auth check on top.
const cachedPageBacklinks = unstable_cache(
  async (targetPageId: string, orgId: string): Promise<WorkspacePage[]> => {
    const supabase = await createAdminClient();
    const { data: refs, error: refsErr } = await supabase
      .from("block_references")
      .select(
        "source_block_id, workspace_blocks!block_references_source_block_id_fkey!inner(page_id)",
      )
      .eq("target_page_id", targetPageId)
      .eq("org_id", orgId)
      .eq("ref_type", "mention");
    if (refsErr || !refs) return [];

    const sourceIds = [
      ...new Set(
        refs
          .map((r) => {
            const wb = r.workspace_blocks as unknown as {
              page_id: string | null;
            } | null;
            return wb?.page_id ?? null;
          })
          .filter((id): id is string => !!id && id !== targetPageId),
      ),
    ];
    if (sourceIds.length === 0) return [];

    const { data: pages, error: pagesErr } = await supabase
      .from("workspace_pages")
      .select(
        "id, org_id, title, icon, cover_url, parent_id, page_type, position, is_archived, created_at, updated_at, created_by, teamspace_id",
      )
      .in("id", sourceIds)
      .eq("is_archived", false);
    if (pagesErr) return [];
    return (pages || []) as WorkspacePage[];
  },
  ["page-backlinks"],
  { revalidate: 60, tags: ["page-backlinks"] },
);

export const getPageBacklinks = cache(
  async (targetPageId: string): Promise<WorkspacePage[]> => {
    const user = await getCurrentUser();
    if (!user) return [];
    return cachedPageBacklinks(targetPageId, user.org_id);
  },
);

// ── Pass-through (request-scoped only) ──────────────────────────────────────
// These are kept on the per-render `cache()` layer only. Caching across
// requests is risky because:
//   - getWorkspacePage: ACL check is per-user; cached payload could leak
//   - getFavoritePages: per-user data
//   - getWorkspaceNavTree: composes the two cached fetches above already
// They still benefit from in-render dedup when the same page is fetched
// multiple times during a single SSR pass.

export const getFavoritePages = cache(_getFavoritePages);
export const getWorkspacePage = cache(_getWorkspacePage);
export const getWorkspaceNavTree = cache(_getWorkspaceNavTree);
