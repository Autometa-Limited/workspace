import { SupabaseClient } from "@supabase/supabase-js";
import {
  UserContext,
  ToolResult,
  ToolDefinition,
  ToolHandler,
} from "../types";

import {
  workspaceTools,
  listTeamspaces,
  createTeamspace,
  updateTeamspace,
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
import { normalizeToolArgs } from "./normalize-args";

// Workspace-only MCP: pages, databases, rows, comments, templates, teamspaces.
// Intentionally exposes NONE of the OKR app's task/sprint/okr/kpi/etc. tools.
export const toolDefinitions: ToolDefinition[] = [...workspaceTools];

// Handler registry for tool dispatch.
const toolHandlers: Record<string, ToolHandler> = {
  // Teamspaces
  list_teamspaces: listTeamspaces,
  create_teamspace: createTeamspace,
  update_teamspace: updateTeamspace,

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

// A tool mutates unless it's a list_/get_/search_ read. Used to reject writes
// from a read-only scoped personal token before any org work happens.
export function isMutatingTool(tool: string): boolean {
  return !/^(list|get|search)_/.test(tool);
}

// Routing-hint arg names an agent may use to name the target org on a personal
// (multi-org) connection. Stripped before dispatch — never a real entity field.
const ORG_ARG_KEYS = ["org", "orgSlug", "org_slug", "org_id"] as const;

function readOrgArg(args: Record<string, unknown>): string | null {
  for (const k of ORG_ARG_KEYS) {
    const v = args[k];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return null;
}

// ── Personal access token: per-call org resolution ──────────────────────────
//
// A personal ("all orgs") token authenticates an IDENTITY (ctx.authUserId), not
// an org. The workspace is multi-tenant — one identity can belong to several
// orgs — so the server cannot guess which org a call targets. We resolve it,
// deliberately, WITHOUT ever silently defaulting a multi-org user:
//   • exactly ONE org           → use it (no ambiguity, nothing to ask).
//   • an org arg was provided   → resolve that org by slug or id.
//   • multiple orgs, none given → DON'T pick one. Return the org list so the
//     agent ASKS the user which org, then retries with `org`. This is the
//     guard that stops every page landing in the wrong (default) org.
export async function resolvePersonalOrgContext(
  authUserId: string,
  requested: string | null,
  supabase: SupabaseClient,
): Promise<
  | { ok: true; orgId: string; personId: string; role: string; teamIds: string[] }
  | { ok: false; error: string }
> {
  const { data: people } = await supabase
    .from("people")
    .select("id, role, org_id")
    .eq("auth_user_id", authUserId)
    .eq("is_active", true);

  const memberships = (people ?? []).filter((p) => p.org_id);
  if (memberships.length === 0) {
    return { ok: false, error: "This token has no active organization." };
  }

  // Attach org slug/name so the "ask the user" error can name each option.
  const orgIds = memberships.map((m) => m.org_id as string);
  const { data: orgs } = await supabase
    .from("organizations")
    .select("id, slug, name")
    .in("id", orgIds);
  const orgById = new Map((orgs ?? []).map((o) => [o.id, o]));
  const optionList = memberships
    .map((m) => {
      const o = orgById.get(m.org_id as string);
      return o ? `${o.slug} (${o.name})` : (m.org_id as string);
    })
    .join(", ");

  let chosen: (typeof memberships)[number] | undefined;
  if (requested) {
    const q = requested.toLowerCase();
    chosen = memberships.find((m) => {
      const o = orgById.get(m.org_id as string);
      return o?.slug?.toLowerCase() === q || m.org_id === requested;
    });
    if (!chosen) {
      return {
        ok: false,
        error: `No organization '${requested}' for this connection. Available: ${optionList}. Ask the user which one, then pass org=<slug>.`,
      };
    }
  } else if (memberships.length === 1) {
    chosen = memberships[0];
  } else {
    return {
      ok: false,
      error: `This connection spans ${memberships.length} organizations, so the org is ambiguous. Ask the user which one — ${optionList} — then call again with org=<slug>. (Reads and writes both need it; nothing is created until you choose.)`,
    };
  }

  const { data: teams } = await supabase
    .from("person_teams")
    .select("team_id")
    .eq("person_id", chosen.id)
    .is("left_team_at", null);

  return {
    ok: true,
    orgId: chosen.org_id as string,
    personId: chosen.id,
    role: chosen.role ?? "member",
    teamIds: (teams ?? []).map((t) => t.team_id),
  };
}

// Execute a tool by name.
//
// Org tokens are already org-scoped at validation time. Personal tokens carry
// only an identity here — we resolve the target org per call (see
// resolvePersonalOrgContext) so the agent picks/asks rather than defaulting.
// Data is then scoped to that org via `ctx.orgId` inside each handler.
export async function executeTool(
  tool: string,
  args: Record<string, unknown>,
  ctx: UserContext,
  supabase: SupabaseClient,
): Promise<ToolResult> {
  const handler = toolHandlers[tool];
  if (!handler) {
    return { error: `Unknown tool: ${tool}` };
  }

  // Personal (multi-org) token → resolve which org this call runs against, in
  // place, before the handler sees ctx. Org tokens skip this entirely.
  if (ctx.isPersonal) {
    if (!ctx.authUserId) {
      return { error: "Personal token is missing its identity." };
    }
    if (ctx.scopeLevel === "read_only" && isMutatingTool(tool)) {
      return {
        error: `This connection is read-only and can't call '${tool}'. Reconnect with read-write access to make changes.`,
      };
    }
    const resolved = await resolvePersonalOrgContext(
      ctx.authUserId,
      readOrgArg(args),
      supabase,
    );
    if (!resolved.ok) {
      return { error: resolved.error };
    }
    // Mutate ctx IN PLACE so route.ts (which reads the same object for the
    // audit log) attributes the call to the resolved org + actor.
    ctx.orgId = resolved.orgId;
    ctx.personId = resolved.personId;
    ctx.role = resolved.role;
    ctx.teamIds = resolved.teamIds;

    // Org-allowlist scope: this token may be restricted to a subset of orgs.
    if (
      ctx.scopedOrgIds &&
      ctx.scopedOrgIds.length > 0 &&
      !ctx.scopedOrgIds.includes(ctx.orgId)
    ) {
      return {
        error: "This connection is not scoped to that organization.",
      };
    }
  }

  // Routing hints (`org`, `orgSlug`, …) are never real entity fields — drop
  // them so tools that spread their args don't try to persist them as columns.
  for (const k of ORG_ARG_KEYS) {
    if (k in args) delete args[k];
  }

  // Central conversion boundary: whatever shape a client serialized JSON args
  // in (object vs JSON-encoded string), coerce them to the workspace-canonical
  // shape before the handler runs. See normalize-args.ts for the why + safety.
  const normalizedArgs = normalizeToolArgs(tool, args);
  return handler(normalizedArgs, ctx, supabase);
}
