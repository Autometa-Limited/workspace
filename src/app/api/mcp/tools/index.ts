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

// Execute a tool by name.
//
// The standalone workspace has NO org / role / multi-org concept: a valid API
// key may run any workspace tool. Data is still scoped to the key's workspace
// via `ctx.orgId` inside each handler (internal isolation) — but there is no
// orgSlug argument, no role gating, and no personal-token org resolution on the
// MCP surface.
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
  // `orgSlug` is never a real entity field — drop any stray routing hint so
  // tools that spread their args don't try to persist it as a column.
  if ("orgSlug" in args) {
    delete args.orgSlug;
  }
  // Central conversion boundary: whatever shape a client serialized JSON args
  // in (object vs JSON-encoded string), coerce them to the workspace-canonical
  // shape before the handler runs. See normalize-args.ts for the why + safety.
  const normalizedArgs = normalizeToolArgs(tool, args);
  return handler(normalizedArgs, ctx, supabase);
}
