import { SupabaseClient } from "@supabase/supabase-js";
import {
  UserContext,
  ToolResult,
  ToolDefinition,
  ToolHandler,
  isOrgOwner,
} from "../types";

import {
  workspaceTools,
  listTeamspaces,
  createTeamspace,
  listWorkspacePages,
  getWorkspacePage,
  createWorkspacePage,
  updateWorkspacePage,
  archiveWorkspacePage,
  deleteWorkspacePage,
  moveWorkspacePage,
  resetWorkspaceRoom,
  searchWorkspace,
  listDatabaseProperties,
  createDatabaseProperty,
  updateDatabaseProperty,
  deleteDatabaseProperty,
  listDatabaseRows,
  createDatabaseRow,
  updateRowValue,
  getRelatedDatabaseRows,
  deleteDatabaseRow,
  listDatabaseViews,
  createDatabaseView,
  updateDatabaseView,
  deleteDatabaseView,
  listPageComments,
  createPageComment,
  resolvePageComment,
  deletePageComment,
  getPageCommentCount,
  updatePageComment,
  listTemplates,
  getTemplate,
  createTemplate,
  updateTemplate,
  deleteTemplate,
  createPageFromTemplate,
} from "./workspace";

// Combined tool definitions for GET /api/mcp. Workspace-only: this server
// drives the standalone workspace product (pages, databases, rows, comments,
// templates, teamspaces) — it intentionally exposes NONE of the OKR app's
// task/sprint/okr/kpi/etc. tools.
export const toolDefinitions: ToolDefinition[] = [...workspaceTools];

// Handler registry for tool dispatch
const toolHandlers: Record<string, ToolHandler> = {
  // Teamspaces
  list_teamspaces: listTeamspaces,
  create_teamspace: createTeamspace,

  // Pages
  list_workspace_pages: listWorkspacePages,
  get_workspace_page: getWorkspacePage,
  create_workspace_page: createWorkspacePage,
  update_workspace_page: updateWorkspacePage,
  archive_workspace_page: archiveWorkspacePage,
  delete_workspace_page: deleteWorkspacePage,
  move_workspace_page: moveWorkspacePage,
  reset_workspace_room: resetWorkspaceRoom,
  search_workspace: searchWorkspace,

  // Database properties
  list_database_properties: listDatabaseProperties,
  create_database_property: createDatabaseProperty,
  update_database_property: updateDatabaseProperty,
  delete_database_property: deleteDatabaseProperty,

  // Database rows & values
  list_database_rows: listDatabaseRows,
  create_database_row: createDatabaseRow,
  update_row_value: updateRowValue,
  get_related_database_rows: getRelatedDatabaseRows,
  delete_database_row: deleteDatabaseRow,

  // Views
  list_database_views: listDatabaseViews,
  create_database_view: createDatabaseView,
  update_database_view: updateDatabaseView,
  delete_database_view: deleteDatabaseView,

  // Comments
  list_page_comments: listPageComments,
  create_page_comment: createPageComment,
  update_page_comment: updatePageComment,
  resolve_page_comment: resolvePageComment,
  delete_page_comment: deletePageComment,
  get_page_comment_count: getPageCommentCount,

  // Templates
  list_templates: listTemplates,
  get_template: getTemplate,
  create_template: createTemplate,
  update_template: updateTemplate,
  delete_template: deleteTemplate,
  create_page_from_template: createPageFromTemplate,
};

// ── Role-based authorization ─────────────────────────────────────────
//
// Org_owners get full access. Members can call every workspace tool within
// their own org — org isolation is enforced by ctx.orgId gates inside each
// handler (the cross-org P0 fix), so a member with one org's key still can't
// reach into another. The exceptions (reset_workspace_room, author-gated
// archive/delete, author-gated comment edit/delete) are enforced inside the
// handlers themselves, so listing every workspace tool here is not a privilege
// bypass. The UI parity expectation is "if I can do it in the workspace UI, I
// can do it via MCP."
const MEMBER_ALLOWED = new Set<string>([
  // Reads
  "list_teamspaces",
  "list_workspace_pages",
  "get_workspace_page",
  "search_workspace",
  "list_database_properties",
  "list_database_rows",
  "list_database_views",
  "list_page_comments",
  "get_page_comment_count",
  "get_related_database_rows",
  "list_templates",
  "get_template",
  // Collaborative actions
  "resolve_page_comment",
  // Writes (org isolation enforced inside each handler via ctx.orgId)
  "create_teamspace",
  "create_workspace_page",
  "update_workspace_page",
  "archive_workspace_page",
  "delete_workspace_page",
  "move_workspace_page",
  "reset_workspace_room",
  "create_database_property",
  "update_database_property",
  "delete_database_property",
  "create_database_row",
  "update_row_value",
  "delete_database_row",
  "create_database_view",
  "update_database_view",
  "delete_database_view",
  "create_template",
  "update_template",
  "delete_template",
  "create_page_from_template",
  // Comments authored by the caller — ownership enforced in the handler
  // (insert forces author_id = ctx.personId by default; update/delete filter
  // on .eq("author_id", ctx.personId)).
  "create_page_comment",
  "update_page_comment",
  "delete_page_comment",
]);

// ── Tool read/write classification (for read-only scoped tokens) ─────────
//
// Reads are named list_* / get_* / search_*; everything else mutates.
const READ_TOOL_OVERRIDES = new Set<string>([]);
const WRITE_TOOL_OVERRIDES = new Set<string>([]);

export function isMutatingTool(tool: string): boolean {
  if (WRITE_TOOL_OVERRIDES.has(tool)) return true;
  if (READ_TOOL_OVERRIDES.has(tool)) return false;
  return !/^(list|get|search)_/.test(tool);
}

// ── Personal access token: per-call org resolution ──────────────────────
//
// A personal token authenticates an identity (ctx.authUserId) but not an org.
// The AI picks the target org by passing `orgSlug` in the tool args. We resolve
// that to a concrete, org-scoped UserContext (personId + role + teamIds for THAT
// org) so every downstream authorization check works unchanged.
export async function resolvePersonalOrgContext(
  authUserId: string,
  orgSlug: string,
  supabase: SupabaseClient,
): Promise<
  | { ok: true; ctx: UserContext; orgSlug: string; orgName: string }
  | { ok: false; error: string }
> {
  const { data: org } = await supabase
    .from("organizations")
    .select("id, name, slug")
    .eq("slug", orgSlug)
    .eq("is_active", true)
    .maybeSingle();

  if (!org) {
    return {
      ok: false,
      error: `No organization with slug '${orgSlug}'.`,
    };
  }

  const { data: person } = await supabase
    .from("people")
    .select("id, role")
    .eq("auth_user_id", authUserId)
    .eq("org_id", org.id)
    .eq("is_active", true)
    .maybeSingle();

  if (!person) {
    return {
      ok: false,
      error: `This token has no access to '${orgSlug}'.`,
    };
  }

  const { data: teams } = await supabase
    .from("person_teams")
    .select("team_id")
    .eq("person_id", person.id)
    .is("left_team_at", null);

  return {
    ok: true,
    orgSlug: org.slug,
    orgName: org.name,
    ctx: {
      orgId: org.id,
      personId: person.id,
      role: person.role,
      teamIds: (teams || []).map((t) => t.team_id),
    },
  };
}

// Execute a tool by name
export async function executeTool(
  tool: string,
  args: Record<string, unknown>,
  ctx: UserContext,
  supabase: SupabaseClient,
): Promise<ToolResult> {
  // Personal token: resolve the per-call org into a concrete ctx before any
  // authorization runs.
  let personalOrg: { slug: string; name: string } | null = null;
  if (ctx.isPersonal) {
    // Read-only scope: reject mutating tools up front.
    if (ctx.scopeLevel === "read_only" && isMutatingTool(tool)) {
      return {
        error: `This token is read-only and can't call '${tool}'. Mint a read-write token to make changes.`,
      };
    }

    const orgSlug =
      typeof args.orgSlug === "string" ? args.orgSlug.trim() : undefined;
    if (!orgSlug) {
      return {
        error:
          'This is a personal access token. Include `orgSlug` in the arguments (e.g. orgSlug: "acme").',
      };
    }
    if (!ctx.authUserId) {
      return { error: "Personal token is missing its identity." };
    }
    const resolved = await resolvePersonalOrgContext(
      ctx.authUserId,
      orgSlug,
      supabase,
    );
    if (!resolved.ok) {
      return { error: resolved.error };
    }
    // Mutate the caller's ctx object IN PLACE so the resolved org/person is
    // visible to route.ts (which reads the same ctx when writing the audit log).
    Object.assign(ctx, resolved.ctx);

    // Org-allowlist scope: even though the identity IS a member of this org,
    // this particular token may be restricted to a subset of orgs.
    if (
      ctx.scopedOrgIds &&
      ctx.scopedOrgIds.length > 0 &&
      !ctx.scopedOrgIds.includes(ctx.orgId)
    ) {
      return {
        error: `This token is not scoped to '${orgSlug}'.`,
      };
    }

    personalOrg = { slug: resolved.orgSlug, name: resolved.orgName };
  }

  // orgSlug is a personal-token routing hint — never a real field on any
  // entity. Strip it before dispatch so tools that spread their args don't try
  // to persist it as a column.
  if ("orgSlug" in args) {
    delete args.orgSlug;
  }

  const result = await dispatchAuthorized(tool, args, ctx, supabase);

  // Echo the resolved org on personal-token object results so a wrong-org
  // action is immediately visible in the response.
  if (
    personalOrg &&
    !result.error &&
    result.data &&
    typeof result.data === "object" &&
    !Array.isArray(result.data)
  ) {
    result.data = { ...result.data, _org: personalOrg };
  }

  return result;
}

// Authorize + dispatch a tool against an already-resolved, org-scoped ctx.
async function dispatchAuthorized(
  tool: string,
  args: Record<string, unknown>,
  ctx: UserContext,
  supabase: SupabaseClient,
): Promise<ToolResult> {
  const handler = toolHandlers[tool];
  if (!handler) {
    return { error: `Unknown tool: ${tool}` };
  }

  // Org owners — full access, skip checks
  if (isOrgOwner(ctx)) {
    return handler(args, ctx, supabase);
  }

  // Members — every workspace tool is allowed within their own org (org
  // isolation + author/admin gates enforced inside each handler).
  if (MEMBER_ALLOWED.has(tool)) {
    return handler(args, ctx, supabase);
  }

  return {
    error: "Permission denied. Only owners can perform this action.",
  };
}
