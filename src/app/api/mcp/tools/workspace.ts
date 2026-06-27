import { SupabaseClient } from "@supabase/supabase-js";
import { UserContext, ToolResult, ToolDefinition } from "../types";
import { isFlagEnabled, trackMigrationCall } from "@/lib/migration-flags";
import { deleteLiveblocksRoomsForPage } from "@/lib/workspace/liveblocks-rooms";
import { recordStray } from "@/lib/workspace/strays";
import { broadcastPageUpdate } from "@/lib/realtime/broadcast";
import { getViewerAccessForPage } from "@/lib/actions/workspace";
// Shared with the central normalize-args boundary layer (see normalize-args.ts).
// Kept in use here as defense-in-depth and to also normalize values READ BACK
// from the DB (e.g. createPageFromTemplate reading a stored template), which
// the boundary layer — which only sees inbound tool args — cannot reach.
import { coerceJsonObject, coerceJsonArray } from "./normalize-args";

// ── Teamspace ACL for the MCP surface ───────────────────────────────────────
// MCP keys can be created by ANY active member (not just org_owners), so the
// org gate (ctx.orgId) alone would let a member read pages in private/members/
// team teamspaces they don't belong to — a leak the UI prevents. These helpers
// apply the SAME teamspace ACL the UI enforces (getViewerAccessForPage /
// canAccessTeamspaceForPage) to MCP reads. Org_owners short-circuit (admin).

// Single page/row/database: deny unless the caller can view it. Reuses the
// canonical UI resolver (ancestor-walk → governing teamspace → visibility).
async function ctxCanViewPage(
  ctx: UserContext,
  pageId: string,
): Promise<boolean> {
  if (ctx.role === "org_owner") return true;
  const access = await getViewerAccessForPage(pageId, {
    id: ctx.personId,
    role: ctx.role,
    team_ids: ctx.teamIds,
    org_id: ctx.orgId,
  });
  return access !== "none";
}

// Batch filter for list results: resolves each page's governing teamspace
// in-memory (one org-wide page map + teamspaces + the caller's memberships)
// so we don't fire an ancestor RPC per row. Mirrors canAccessTeamspaceForPage.
async function filterPagesByTeamspaceAccess<
  T extends { id: string },
>(
  supabase: SupabaseClient,
  ctx: UserContext,
  pages: T[],
): Promise<T[]> {
  if (ctx.role === "org_owner" || pages.length === 0) return pages;
  const userId = ctx.personId;

  const [{ data: allPages }, { data: tsRows }, { data: memberRows }] =
    await Promise.all([
      supabase
        .from("workspace_pages")
        .select("id, parent_id, teamspace_id, created_by")
        .eq("org_id", ctx.orgId),
      supabase
        .from("workspace_teamspaces")
        .select("id, visibility, team_id, created_by")
        .eq("org_id", ctx.orgId),
      supabase
        .from("workspace_teamspace_members")
        .select("teamspace_id")
        .eq("person_id", userId),
    ]);

  const pageMap = new Map<
    string,
    { parent_id: string | null; teamspace_id: string | null; created_by: string | null }
  >();
  for (const p of allPages ?? []) {
    pageMap.set(p.id as string, {
      parent_id: (p.parent_id as string | null) ?? null,
      teamspace_id: (p.teamspace_id as string | null) ?? null,
      created_by: (p.created_by as string | null) ?? null,
    });
  }
  const tsMap = new Map<
    string,
    { visibility: string; team_id: string | null; created_by: string | null }
  >();
  for (const t of tsRows ?? []) {
    tsMap.set(t.id as string, {
      visibility: t.visibility as string,
      team_id: (t.team_id as string | null) ?? null,
      created_by: (t.created_by as string | null) ?? null,
    });
  }
  const memberSet = new Set(
    (memberRows ?? []).map((r) => r.teamspace_id as string),
  );
  const teamSet = new Set(ctx.teamIds ?? []);

  // Walk to the first ancestor carrying a teamspace_id (the governing one),
  // tracking the root creator for the no-teamspace (Private) case.
  const resolve = (
    pageId: string,
  ): { teamspaceId: string | null; rootCreatedBy: string | null } => {
    let cur = pageMap.get(pageId);
    let rootCreatedBy = cur?.created_by ?? null;
    let guard = 0;
    while (cur && guard++ < 32) {
      rootCreatedBy = cur.created_by ?? rootCreatedBy;
      if (cur.teamspace_id) {
        return { teamspaceId: cur.teamspace_id, rootCreatedBy };
      }
      if (!cur.parent_id) break;
      cur = pageMap.get(cur.parent_id);
    }
    return { teamspaceId: null, rootCreatedBy };
  };

  const canView = (pageId: string): boolean => {
    const { teamspaceId, rootCreatedBy } = resolve(pageId);
    if (!teamspaceId) return rootCreatedBy === userId; // Private section
    const ts = tsMap.get(teamspaceId);
    if (!ts) return true; // unresolved → fail open (matches the UI)
    if (ts.visibility === "public") return true;
    if (ts.visibility === "private") return ts.created_by === userId;
    if (ts.visibility === "team")
      return !!ts.team_id && teamSet.has(ts.team_id);
    if (ts.visibility === "members") return memberSet.has(teamspaceId);
    return false;
  };

  return pages.filter((p) => canView(p.id));
}

// Apply the same teamspace ACL that list/get use to a set of search results.
// Search results are heterogeneous (page vs row) and key the workspace_pages
// id under `page_id` (rows are mirrored into workspace_pages, so a row id
// resolves up to its database page's teamspace). We reuse
// filterPagesByTeamspaceAccess verbatim — no separate ACL logic — by running
// it over just the ids, then keeping the originals whose id was allowed.
async function filterSearchResultsByAccess<T>(
  supabase: SupabaseClient,
  ctx: UserContext,
  results: T[],
  getId: (r: T) => string | null | undefined,
): Promise<T[]> {
  if (ctx.role === "org_owner" || results.length === 0) return results;
  const idObjs = results
    .map((r) => getId(r))
    .filter((id): id is string => typeof id === "string" && id.length > 0)
    .map((id) => ({ id }));
  const allowed = await filterPagesByTeamspaceAccess(supabase, ctx, idObjs);
  const allowedSet = new Set(allowed.map((a) => a.id));
  return results.filter((r) => {
    const id = getId(r);
    return typeof id === "string" && allowedSet.has(id);
  });
}

// Push a realtime "changed" event for a database row AND its parent database,
// so anonymous /share viewers of either update live when an MCP agent edits.
// Best-effort; never throws into the tool result.
async function broadcastRowAndParent(
  supabase: SupabaseClient,
  rowId: string,
): Promise<void> {
  const { data } = await supabase
    .from("workspace_pages")
    .select("parent_id")
    .eq("id", rowId)
    .maybeSingle();
  await Promise.all([
    broadcastPageUpdate(rowId),
    (data as { parent_id?: string } | null)?.parent_id
      ? broadcastPageUpdate((data as { parent_id: string }).parent_id)
      : Promise.resolve(),
  ]);
}

/**
 * Normalise page/template block content into the structured array the editor
 * re-seeds from. The `content` column is JSONB and MUST hold an array of
 * BlockNote blocks. Some MCP clients send the array JSON-encoded as a *string*
 * ("[{...}]") instead of a real array; stored verbatim, that string can't be
 * parsed on re-seed and the page falls back to a single empty paragraph.
 *
 * Returns the array on success, or an `error` string for non-array,
 * non-parseable input so the tool fails loudly instead of silently wiping a
 * page. An empty string normalises to an empty document.
 */
// A BlockNote block the editor can actually load needs an `id`, a full `props`
// object (with the common textColor/textAlignment/backgroundColor + any
// type-specific prop), and a `children` array. MCP clients (e.g. a Notion
// import) often send minimal blocks — `{ type, content }` or
// `{ type, props: { level } }` — with none of those. Stored verbatim into a
// database_row's `content` (which is read back directly when the page-blocks
// read flag is off), the editor can't render them and the page shows blank.
// Normalize every block (recursively) so it's a valid BlockNote block.
// Every block type the workspace editor's schema (mention.tsx) can render:
// BlockNote defaults MINUS audio/file (file re-added as FileBlockEnhanced),
// plus the custom blocks and multi-column. Any type NOT here makes BlockNote
// throw "Error creating document from blocks" and blanks the whole page, so
// normalizeBlock degrades an unknown type to a paragraph (keeping its text)
// rather than letting an LLM/MCP client's invented type break the editor.
// KEEP IN SYNC with mention.tsx baseSchema when adding a block to the schema.
const KNOWN_BLOCK_TYPES = new Set<string>([
  "paragraph", "heading", "quote", "bulletListItem", "numberedListItem",
  "checkListItem", "toggleListItem", "codeBlock", "table", "image", "video",
  "file", "divider", "column", "columnList",
  "databaseEmbed", "callout", "pdfEmbed", "webBookmark", "numberChart",
  "tableOfContents", "formBlock", "barChart", "lineChart", "donutChart",
  "linkedView", "pageLink", "syncedBlock", "embed", "breadcrumb",
  "actionButton", "equation",
]);

export function normalizeBlock(raw: unknown): Record<string, unknown> {
  const b =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  let type = typeof b.type === "string" ? b.type : "paragraph";
  // LLM/MCP clients routinely emit non-canonical heading types like
  // "heading1" / "h2" / "header3". BlockNote's schema has a SINGLE "heading"
  // block with a `level` prop (1-3) — an unknown type such as "heading1" makes
  // the editor reject the block, so the page renders blank in the editor even
  // though the content sits in the DB (the "MCP content not on the editor
  // lines" bug). Map the common aliases to canonical { type: "heading", level }.
  let aliasLevel: number | undefined;
  const headingAlias = /^(?:heading|h|header)[\s_-]*([123])$/i.exec(type);
  if (headingAlias) {
    aliasLevel = Number(headingAlias[1]);
    type = "heading";
  } else {
    // Other non-canonical block types LLM/MCP clients commonly emit. Mapping
    // them to BlockNote's real type names stops the editor rejecting the whole
    // document ("Error creating document from blocks") on any of them. Keyed by
    // a case/space/underscore/dash-insensitive form; only known aliases are
    // remapped, so canonical types and custom blocks (databaseEmbed, callout,
    // …) pass through untouched.
    const key = type.toLowerCase().replace(/[\s_-]+/g, "");
    const TYPE_ALIASES: Record<string, string> = {
      bulletlist: "bulletListItem",
      bullet: "bulletListItem",
      ul: "bulletListItem",
      unorderedlist: "bulletListItem",
      unordered: "bulletListItem",
      listitem: "bulletListItem",
      li: "bulletListItem",
      numberedlist: "numberedListItem",
      orderedlist: "numberedListItem",
      ol: "numberedListItem",
      numbered: "numberedListItem",
      ordered: "numberedListItem",
      todo: "checkListItem",
      task: "checkListItem",
      checkbox: "checkListItem",
      checklist: "checkListItem",
      code: "codeBlock",
      codeblock: "codeBlock",
      pre: "codeBlock",
      blockquote: "quote",
      img: "image",
    };
    if (TYPE_ALIASES[key]) type = TYPE_ALIASES[key];
  }
  // Final whitelist guard: after alias-mapping, ANY type the editor schema
  // doesn't know is degraded to a paragraph (its text is preserved by the
  // content handling below). This is the catch-all that keeps a never-seen
  // LLM block type from blanking the page — validation for "any case".
  if (!KNOWN_BLOCK_TYPES.has(type)) type = "paragraph";
  const existingProps =
    b.props && typeof b.props === "object"
      ? (b.props as Record<string, unknown>)
      : {};
  const props: Record<string, unknown> = {
    textColor: "default",
    backgroundColor: "default",
    textAlignment: "left",
    ...existingProps,
  };
  if (type === "heading") {
    if (aliasLevel != null) props.level = aliasLevel;
    else if (props.level == null) props.level = 1;
  }
  if (type === "checkListItem" && props.checked == null) props.checked = false;

  // Inline content. Most blocks carry an inline array; BlockNote *table*
  // blocks instead carry a structured object ({ type: "tableContent",
  // rows: [...] }). Preserve such objects verbatim — emptying them to []
  // silently wipes the entire table body. Only a string gets wrapped into a
  // single text run.
  let content: unknown;
  if (Array.isArray(b.content)) {
    // Self-heal a bad inline page-link href shape seen in imported content:
    // `/workspace/page/<id>` is a dead route (the page route is
    // `/workspace/<id>`) and 404s on click. Rewrite it so imported links
    // resolve.
    content = (b.content as unknown[]).map((inline) => {
      if (inline && typeof inline === "object") {
        const it = inline as Record<string, unknown>;
        if (
          it.type === "link" &&
          typeof it.href === "string" &&
          it.href.includes("/workspace/page/")
        ) {
          return {
            ...it,
            href: it.href.replace("/workspace/page/", "/workspace/"),
          };
        }
      }
      return inline;
    });
  } else if (typeof b.content === "string") {
    content = b.content
      ? [{ type: "text", text: b.content, styles: {} }]
      : [];
  } else if (b.content && typeof b.content === "object") {
    // Structured non-array content (e.g. a table) — keep it intact.
    content = b.content;
  } else {
    content = [];
  }

  const children = Array.isArray(b.children)
    ? (b.children as unknown[]).map(normalizeBlock)
    : [];

  return {
    id: typeof b.id === "string" && b.id ? b.id : crypto.randomUUID(),
    type,
    props,
    content,
    children,
  };
}

export function normalizeBlockContent(
  content: unknown,
): { blocks: unknown[] } | { error: string } {
  if (Array.isArray(content)) return { blocks: content.map(normalizeBlock) };
  if (typeof content === "string") {
    const trimmed = content.trim();
    if (trimmed === "") return { blocks: [] };
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return {
        error:
          "content must be an array of blocks (or a JSON string of that array); received an unparseable string",
      };
    }
    if (Array.isArray(parsed)) return { blocks: parsed.map(normalizeBlock) };
    return {
      error:
        "content must be an array of blocks; the provided JSON string parsed to a non-array",
    };
  }
  return { error: "content must be an array of blocks" };
}

export const workspaceTools: ToolDefinition[] = [
  // Teamspaces
  {
    name: "list_teamspaces",
    category: "Workspace",
    description:
      "List all teamspaces in the org. Teamspaces are Notion-style top-level grouping containers for pages (e.g. 'AI Labs - Production', 'AI Labs - BD'). Pages reference a teamspace via workspace_pages.teamspace_id (nullable; null = org-level / outside any teamspace).",
  },
  {
    name: "create_teamspace",
    category: "Workspace",
    description:
      "Create a new top-level teamspace grouping (name required, optional: icon). Use to set up a new section in the sidebar — pages can then be created with this teamspace_id.",
  },
  {
    name: "update_teamspace",
    category: "Workspace",
    description:
      "Update a teamspace's display fields only (teamspace_id required, optional: name, icon). " +
      "icon is the stored icon string: an emoji ('📦'), an uploaded image ('image:<url>'), or " +
      "a built-in icon as 'icon:Name[:color[:weight]]' where color ∈ default|gray|brown|orange|yellow|green|blue|purple|pink|red and weight ∈ fill (solid, default) | regular (outline). " +
      "Pass icon:null to clear it. Does NOT change visibility, members, or access — those are managed by humans in the UI only.",
  },

  // Pages
  {
    name: "list_workspace_pages",
    category: "Workspace",
    description:
      "List workspace pages. Optional filters: teamspace_id (scope to a single teamspace), parent_id (children of a specific page), page_type ('page' or 'database'), include_archived (default false). To list all top-level pages in a teamspace, pass teamspace_id without parent_id.",
  },
  {
    name: "get_workspace_page",
    category: "Workspace",
    description:
      "Get a workspace page by ID, including content and child pages",
  },
  {
    name: "create_workspace_page",
    category: "Workspace",
    description:
      "Create a new page (title required; optional: parent_id, page_type 'page'|'database', teamspace_id). " +
      "PLACEMENT — decide WHERE it lives before creating: pass parent_id for a nested child page (teamspace is inherited from the parent), OR teamspace_id for a top-level page inside a teamspace, OR neither ONLY for a deliberate org-level page. " +
      "IMPORTANT (ask first): if the user hasn't said where it should go, do NOT guess — FIRST call list_teamspaces, then ASK the user which teamspace (or confirm 'org-level / no teamspace'). Never send an empty parent_id/teamspace_id: a page with NO parent AND NO teamspace becomes an unfiled top-level 'stray' that's hard to find. ORG — the org comes from your connection; do NOT invent an org id. If your connection covers multiple orgs the call returns the list of orgs: ASK the user which one and retry with org=<slug> (never default to the first one).",
  },
  {
    name: "update_workspace_page",
    category: "Workspace",
    description:
      "Update a page (id required, optional: title, icon, content as an ARRAY of BlockNote blocks — a JSON string of that array is also accepted and parsed). Content must not be a plain string of text.",
  },
  {
    name: "archive_workspace_page",
    category: "Workspace",
    description: "Archive a page (id required)",
  },
  {
    name: "delete_workspace_page",
    category: "Workspace",
    description: "Permanently delete a page and all its children (id required)",
  },
  {
    name: "move_workspace_page",
    category: "Workspace",
    description:
      "Move a page to a different parent (id required, new_parent_id or null for top-level)",
  },
  {
    name: "search_workspace",
    category: "Workspace",
    description:
      "Full-text search across the entire workspace (query required, optional: limit default 20). " +
      "Searches three sources in one call: (1) page/database titles via ILIKE, (2) database row titles via ILIKE, " +
      "(3) page block content via full-text search (existing GIN index). " +
      "Each result has result_type ('page' | 'row' | 'content'), page_id, page_title, page_icon, page_type, and snippet " +
      "(for content matches: the matching block's plain text up to 150 chars; for row matches: the parent database name). " +
      "Use to find a page ID before linking as a relation value, or to locate where a topic is discussed.",
  },

  // Comments
  {
    name: "list_page_comments",
    category: "Workspace",
    description:
      "List comments on a workspace page and its child pages (page_id required). Returned rows are from block_comments — each carries block_id (nullable for page-level comments), and Notion-style anchor range start_offset/end_offset (nullable; character indices within the block's plain text). quoted_text is the snippet at comment time and is the fallback when offsets are null.",
  },
  {
    name: "create_page_comment",
    category: "Workspace",
    description:
      "Add a comment to a workspace page (page_id, content required, optional: quoted_text, parent_comment_id for replies, notion_user_id to auto-map author from Notion, author_id to override author). For inline/anchored comments pass block_id (a workspace_blocks id on this page) plus optional start_offset/end_offset (character range within that block's plain text) — this recreates 'comment on this text' fidelity for imports. Omit block_id for a page-level comment.",
  },
  {
    name: "resolve_page_comment",
    category: "Workspace",
    description:
      "Resolve or re-open a comment (comment_id required, resolved boolean required)",
  },
  {
    name: "delete_page_comment",
    category: "Workspace",
    description:
      "Delete a comment (comment_id required, must be comment author)",
  },
  {
    name: "get_page_comment_count",
    category: "Workspace",
    description: "Get comment count for a workspace page (page_id required)",
  },
  {
    name: "update_page_comment",
    category: "Workspace",
    description:
      "Update a comment's content (comment_id, content required, must be comment author)",
  },

  // Templates
  {
    name: "list_templates",
    category: "Workspace",
    description:
      "List all page templates for a database (database_id required)",
  },
  {
    name: "get_template",
    category: "Workspace",
    description:
      "Get a template's content and default properties (template_id required)",
  },
  {
    name: "create_template",
    category: "Workspace",
    description:
      "Create a page template for a database (database_id, name required, optional: content as array of blocks, default_properties as JSON object, child_pages as array of {title, content})",
  },
  {
    name: "update_template",
    category: "Workspace",
    description:
      "Update a template (template_id required, optional: name, content, default_properties, child_pages)",
  },
  {
    name: "delete_template",
    category: "Workspace",
    description: "Delete a template (template_id required)",
  },
  {
    name: "create_page_from_template",
    category: "Workspace",
    description:
      "Create a new database row using a template (template_id required, optional: title to override, property_overrides as JSON object)",
  },

  // Admin escape hatches
  {
    name: "reset_workspace_room",
    category: "Workspace",
    description:
      "Admin-only: delete the Liveblocks Yjs rooms backing a workspace page so the next editor open re-seeds from the database content. Use when a page renders empty in the editor even though workspace_blocks / page.content has real text — usually because an earlier broken sync populated the room with empty paragraphs. Args: page_id (required). Org_owner only.",
  },

  // Database Properties
  {
    name: "list_database_properties",
    category: "Workspace",
    description:
      "List all properties/columns of a database (database_id required)",
  },
  {
    name: "create_database_property",
    category: "Workspace",
    description:
      "Add a property/column to a database (database_id, name, type required). " +
      "Types: text, number, select, status, multi_select, date, person, checkbox, email, phone, url, file, created_time, last_edited_time, created_by, last_edited_by, relation, rollup. " +
      "Auto types (created_time, last_edited_time, created_by, last_edited_by) are read-only, resolved from row metadata. " +
      "For select/status/multi_select pass options: {options:[{label,color}]}. " +
      "For relation pass options: {related_database_id, related_database_title, is_bidirectional:true} — creates forward + reverse property automatically. " +
      "For rollup pass options: {relation_property_id, target_property_id, aggregation} where aggregation is one of: show_original, count_all, count_values, count_unique, sum, average, min, max, median, range, percent_empty, percent_not_empty.",
  },
  {
    name: "update_database_property",
    category: "Workspace",
    description:
      "Update a database property (property_id required, optional: name, type, options)",
  },
  {
    name: "delete_database_property",
    category: "Workspace",
    description: "Delete a database property/column (property_id required)",
  },

  // Database Rows & Values
  {
    name: "list_database_rows",
    category: "Workspace",
    description:
      "List rows in a database with their values (database_id required). " +
      "Paginated: optional limit (default 100, max 500) and offset (default 0). " +
      "The response includes has_more — when true, fetch the next page with " +
      "offset += limit.",
  },
  {
    name: "create_database_row",
    category: "Workspace",
    description:
      "Create a new row in a database (database_id, title required, optional: " +
      "values as [{property_id, value}]). " +
      "database_id is REQUIRED — if you're not sure which database, list candidates " +
      "(list_workspace_pages with page_type 'database') and ASK the user; don't guess " +
      "or send a blank id. ORG — comes from your connection; never invent an org id. If " +
      "your connection covers multiple orgs the call returns the org list: ASK the user " +
      "which one and retry with org=<slug>, never defaulting to the first. " +
      "Optional client_token: pass a unique " +
      "token to make the call idempotent — a retry with the same token returns " +
      "the original row instead of creating a duplicate.",
  },
  {
    name: "update_row_value",
    category: "Workspace",
    description:
      "Set a cell value in a database row (row_id, property_id, value required). " +
      "Value format by type: text/email/phone/url → string, number → number, checkbox → boolean, " +
      "select/status → string (option label), multi_select/person → string[], date → ISO date string, " +
      "relation → string[] of linked page/row IDs (use get_related_database_rows to find IDs). " +
      "Rollup, auto types (created_time etc.) are computed/read-only — setting them has no effect.",
  },
  {
    name: "get_related_database_rows",
    category: "Workspace",
    description:
      "List rows available to link in a relation property. Pass database_id (the related database configured on the relation property) to get its rows as [{id, title}]. " +
      "Use the returned IDs as values when calling update_row_value on a relation property. " +
      "To find the related database_id, call list_database_properties and read options.related_database_id from the relation property.",
  },
  {
    name: "delete_database_row",
    category: "Workspace",
    description: "Delete a database row (row_id required)",
  },

  // Views
  {
    name: "list_database_views",
    category: "Workspace",
    description: "List all views of a database (database_id required)",
  },
  {
    name: "create_database_view",
    category: "Workspace",
    description:
      "Create a database view (database_id, name, type required. Types: table, board, calendar. Optional: config object)",
  },
  {
    name: "update_database_view",
    category: "Workspace",
    description:
      "Update a database view (view_id required, optional: name, type, config)",
  },
  {
    name: "delete_database_view",
    category: "Workspace",
    description: "Delete a database view (view_id required)",
  },
];

// ============================================================
// Cross-org gates
// ============================================================
//
// The MCP database tools take entity ids (database_id / row_id /
// view_id) and look up the row. Without an explicit org check, an
// API key for org A could pass an entity id from org B and the
// tool would happily read / write it (verified 2026-05-17: list_
// database_rows leaked 168 AI Labs rows to an Autometa API key).
//
// These helpers return false when the entity doesn't exist OR
// doesn't belong to the caller's org — caller short-circuits with
// a "Database not found" error (intentionally generic, doesn't
// confirm existence cross-tenant).

async function isDatabaseInOrg(
  supabase: SupabaseClient,
  databaseId: string,
  orgId: string,
): Promise<boolean> {
  const { data } = await supabase
    .from("workspace_pages")
    .select("org_id")
    .eq("id", databaseId)
    .maybeSingle();
  return !!data && (data as { org_id: string }).org_id === orgId;
}

async function isRowInOrg(
  supabase: SupabaseClient,
  rowId: string,
  orgId: string,
): Promise<boolean> {
  // Row may live in either the new database_rows OR the legacy
  // workspace_pages (page_type='database_row'). Check both so this
  // gate works across the partial-migration state.
  const { data: newRow } = await supabase
    .from("database_rows")
    .select("org_id")
    .eq("id", rowId)
    .maybeSingle();
  if (newRow) return (newRow as { org_id: string }).org_id === orgId;

  const { data: legacyRow } = await supabase
    .from("workspace_pages")
    .select("org_id, page_type")
    .eq("id", rowId)
    .maybeSingle();
  return (
    !!legacyRow &&
    (legacyRow as { org_id: string; page_type: string }).page_type ===
      "database_row" &&
    (legacyRow as { org_id: string }).org_id === orgId
  );
}

async function isViewInOrg(
  supabase: SupabaseClient,
  viewId: string,
  orgId: string,
): Promise<boolean> {
  // Resolve the owning database via workspace_database_id — that column IS the
  // workspace_databases.id (NOT NULL). NOTE: database_views.database_id is the
  // database PAGE id, NOT workspace_databases.id, so joining on it always
  // missed and this gate returned false for every view (bricking update/delete).
  const { data: view } = await supabase
    .from("database_views")
    .select("workspace_database_id")
    .eq("id", viewId)
    .maybeSingle();
  if (!view) return false;
  const { data: wsdb } = await supabase
    .from("workspace_databases")
    .select("org_id")
    .eq("id", (view as { workspace_database_id: string }).workspace_database_id)
    .maybeSingle();
  return !!wsdb && (wsdb as { org_id: string }).org_id === orgId;
}

async function isPropertyInOrg(
  supabase: SupabaseClient,
  propertyId: string,
  orgId: string,
): Promise<boolean> {
  // Same fix as isViewInOrg: gate via workspace_database_id (the real
  // workspace_databases.id), not database_id (which is the database PAGE id).
  const { data: prop } = await supabase
    .from("database_properties")
    .select("workspace_database_id")
    .eq("id", propertyId)
    .maybeSingle();
  if (!prop) return false;
  const { data: wsdb } = await supabase
    .from("workspace_databases")
    .select("org_id")
    .eq("id", (prop as { workspace_database_id: string }).workspace_database_id)
    .maybeSingle();
  return !!wsdb && (wsdb as { org_id: string }).org_id === orgId;
}

const ORG_GATE_ERROR = "Database not found or not accessible";
const AUTHOR_GATE_ERROR =
  "Only the page's author or an org owner can delete this page";

// Authorship gate (MCP twin of canMutatePageByAuthor in actions/workspace.ts).
// Members cannot archive/delete a page whose author is an org_owner.
// Owners always pass. Legacy rows with NULL created_by are allowed.
async function canMutatePageByAuthor(
  supabase: SupabaseClient,
  pageId: string,
  ctx: UserContext,
): Promise<boolean> {
  if (ctx.role === "org_owner") return true;
  const { data: page } = await supabase
    .from("workspace_pages")
    .select("created_by")
    .eq("id", pageId)
    .maybeSingle();
  const authorId =
    ((page as { created_by: string | null } | null)?.created_by as
      | string
      | null
      | undefined) ?? null;
  if (!authorId) return true;
  const { data: author } = await supabase
    .from("people")
    .select("role")
    .eq("id", authorId)
    .maybeSingle();
  return (author as { role: string } | null)?.role !== "org_owner";
}

// ============================================================
// Teamspaces
// ============================================================

export async function listTeamspaces(
  args: Record<string, unknown>,
  ctx: UserContext,
  supabase: SupabaseClient,
): Promise<ToolResult> {
  const { data, error } = await supabase
    .from("workspace_teamspaces")
    .select("*")
    .eq("org_id", ctx.orgId)
    .order("position");
  if (error) return { error: error.message };
  return { data };
}

export async function createTeamspace(
  args: Record<string, unknown>,
  ctx: UserContext,
  supabase: SupabaseClient,
): Promise<ToolResult> {
  if (!args.name) return { error: "Missing name" };

  // Get max position
  const { data: existing } = await supabase
    .from("workspace_teamspaces")
    .select("position")
    .eq("org_id", ctx.orgId)
    .order("position", { ascending: false })
    .limit(1);
  const position = (existing?.[0]?.position ?? -1) + 1;

  const { data, error } = await supabase
    .from("workspace_teamspaces")
    .insert({
      org_id: ctx.orgId,
      name: args.name as string,
      icon: (args.icon as string) || null,
      position,
      created_by: ctx.personId ?? null,
    })
    .select()
    .single();
  if (error) return { error: error.message };
  return { data };
}

export async function updateTeamspace(
  args: Record<string, unknown>,
  ctx: UserContext,
  supabase: SupabaseClient,
): Promise<ToolResult> {
  const teamspaceId = (args.teamspace_id ?? args.id) as string | undefined;
  if (!teamspaceId) return { error: "Missing teamspace_id" };

  // Display fields ONLY. visibility / team_id / membership are deliberately
  // not accepted here — access control is a human-only surface (UI), never an
  // MCP mutation, so an injected agent can't widen who can see a teamspace.
  const patch: Record<string, unknown> = {};
  if (typeof args.name === "string" && args.name.trim()) {
    patch.name = args.name.trim();
  }
  // icon is a scalar string ('📦' | 'image:<url>' | 'icon:Name:color:weight')
  // — never JSON — so it bypasses the normalize-args converter untouched and
  // is stored verbatim. `null` explicitly clears it.
  if ("icon" in args) {
    patch.icon = args.icon === null ? null : (args.icon as string) || null;
  }
  if (Object.keys(patch).length === 0) {
    return { error: "Nothing to update (provide name and/or icon)" };
  }

  const { data, error } = await supabase
    .from("workspace_teamspaces")
    .update(patch)
    .eq("id", teamspaceId)
    .eq("org_id", ctx.orgId) // workspace isolation: can't touch another org's
    .select()
    .single();
  if (error) return { error: error.message };
  if (!data) return { error: "Teamspace not found" };
  return { data };
}

// ============================================================
// Pages
// ============================================================

export async function listWorkspacePages(
  args: Record<string, unknown>,
  ctx: UserContext,
  supabase: SupabaseClient,
): Promise<ToolResult> {
  let query = supabase
    .from("workspace_pages")
    .select(
      "id, title, page_type, parent_id, teamspace_id, icon, is_archived, position, created_at, updated_at",
    )
    .eq("org_id", ctx.orgId);

  if (!args.include_archived) {
    query = query.eq("is_archived", false);
  }
  if (args.teamspace_id) {
    query = query.eq("teamspace_id", args.teamspace_id as string);
  }
  if (args.parent_id) {
    query = query.eq("parent_id", args.parent_id as string);
  } else if (args.parent_id === null) {
    query = query.is("parent_id", null);
  }
  if (args.page_type) {
    query = query.eq("page_type", args.page_type as string);
  }

  const { data, error } = await query.order("position");
  if (error) return { error: error.message };
  // Teamspace ACL: a non-owner only sees pages whose governing teamspace they
  // can access (same rule as the UI sidebar). Org_owners pass through.
  const visible = await filterPagesByTeamspaceAccess(supabase, ctx, data ?? []);
  return { data: visible };
}

export async function getWorkspacePage(
  args: Record<string, unknown>,
  ctx: UserContext,
  supabase: SupabaseClient,
): Promise<ToolResult> {
  if (!args.id) return { error: "Missing id" };

  const { data: page, error } = await supabase
    .from("workspace_pages")
    .select("*")
    .eq("id", args.id as string)
    .eq("org_id", ctx.orgId)
    .single();
  if (error) return { error: error.message };

  // Teamspace ACL: deny a non-owner who can't view this page's governing
  // teamspace, even though it's in their org.
  if (!(await ctxCanViewPage(ctx, args.id as string))) {
    return { error: "Not authorized to access this page" };
  }

  // Get children
  const { data: children } = await supabase
    .from("workspace_pages")
    .select("id, title, page_type, icon")
    .eq("parent_id", args.id as string)
    .eq("is_archived", false)
    .order("position");

  return { data: { ...page, children: children || [] } };
}

export async function createWorkspacePage(
  args: Record<string, unknown>,
  ctx: UserContext,
  supabase: SupabaseClient,
): Promise<ToolResult> {
  if (!args.title) return { error: "Missing title" };

  const pageType = (args.page_type as string) || "page";
  const parentId = (args.parent_id as string) || null;
  const teamspaceId = (args.teamspace_id as string) || null;

  // Get max position
  const posQuery = supabase
    .from("workspace_pages")
    .select("position")
    .eq("org_id", ctx.orgId)
    .order("position", { ascending: false })
    .limit(1);
  if (parentId) {
    posQuery.eq("parent_id", parentId);
  } else {
    posQuery.is("parent_id", null);
  }
  const { data: posData } = await posQuery;
  const position = (posData?.[0]?.position ?? -1) + 1;

  const { data, error } = await supabase
    .from("workspace_pages")
    .insert({
      org_id: ctx.orgId,
      title: args.title as string,
      page_type: pageType,
      parent_id: parentId,
      teamspace_id: teamspaceId,
      position,
      content: [],
    })
    .select()
    .single();
  if (error) return { error: error.message };

  // If database, create default Title property and Table view.
  // Both inserts need workspace_database_id (NOT NULL) — pull it from the
  // mirror row that trg_workspace_pages_mirror_insert just created from
  // page_type='database'. Without this resolution the inserts errored
  // silently (the previous code didn't capture .error) and the database
  // came up with zero properties / zero views, rendering as a blank
  // titled page in the UI.
  if (pageType === "database" && data) {
    const { data: wsdb } = await supabase
      .from("workspace_databases")
      .select("id")
      .eq("page_id", data.id)
      .maybeSingle();
    if (wsdb) {
      await supabase.from("database_properties").insert({
        database_id: data.id,
        workspace_database_id: wsdb.id,
        name: "Title",
        type: "title",
        options: {},
        position: 0,
      });
      await supabase.from("database_views").insert({
        database_id: data.id,
        workspace_database_id: wsdb.id,
        name: "Table",
        type: "table",
        config: {},
        position: 0,
      });
    }
  }

  // Stray instrumentation: a top-level page with neither a parent NOR a
  // teamspace can't resolve a governing teamspace and 404s on open. Record it
  // (non-destructive) so the UI can nudge the user instead of leaving dead
  // data around. Best-effort; never blocks the create.
  if (data && !parentId && !teamspaceId && (pageType === "page" || pageType === "database")) {
    await recordStray(supabase, {
      orgId: ctx.orgId,
      pageId: data.id as string,
      entityType: pageType,
      reason: "orphan_no_parent",
      detail: { title: (args.title as string) ?? null },
      source: "mcp",
    });
  }

  return { data };
}

export async function updateWorkspacePage(
  args: Record<string, unknown>,
  ctx: UserContext,
  supabase: SupabaseClient,
): Promise<ToolResult> {
  if (!args.id) return { error: "Missing id" };

  const updates: Record<string, unknown> = {};
  if (args.title !== undefined) updates.title = args.title;
  if (args.icon !== undefined) updates.icon = args.icon;
  if (args.content !== undefined) {
    const normalized = normalizeBlockContent(args.content);
    if ("error" in normalized) return { error: normalized.error };
    updates.content = normalized.blocks;
  }

  if (Object.keys(updates).length === 0) {
    return { error: "No fields to update" };
  }

  const { data, error } = await supabase
    .from("workspace_pages")
    .update(updates)
    .eq("id", args.id as string)
    .eq("org_id", ctx.orgId)
    .select()
    .single();
  if (error) return { error: error.message };

  // Content writes: two-pronged so the editor actually shows this write.
  let roomReset: { deleted: string[]; skipped_active: string[] } | undefined;
  if (args.content !== undefined) {
    // (a) Bump a monotonic content revision. The editor records the rev it
    //     last seeded its Yjs room from; on its next mount it sees the DB rev
    //     is newer and force-reseeds from page.content — this is what makes an
    //     MCP edit win even when the room flush below is skipped (a live
    //     editor) OR the client's IndexedDB-cached Yjs doc resurrects on
    //     reload (which a server-side room delete cannot evict). Isolated +
    //     best-effort: a missing column (migration 00013 not yet applied) must
    //     NOT fail the content write that already succeeded above.
    const { error: revErr } = await supabase
      .from("workspace_pages")
      .update({ content_external_rev: Date.now() })
      .eq("id", args.id as string)
      .eq("org_id", ctx.orgId);
    if (revErr) {
      console.warn(
        "[update_workspace_page] content_external_rev bump skipped:",
        revErr.message,
      );
    }

    // (b) Flush the Liveblocks room so a NON-cached next viewer cold-starts
    //     from page.content. Safe-by-default — skipped if anyone is editing.
    roomReset = await deleteLiveblocksRoomsForPage(args.id as string);
  }
  // Realtime push so /share viewers of this page update live on MCP edits.
  await broadcastPageUpdate(args.id as string);
  return { data: { ...data, ...(roomReset ? { room_reset: roomReset } : {}) } };
}

export async function archiveWorkspacePage(
  args: Record<string, unknown>,
  ctx: UserContext,
  supabase: SupabaseClient,
): Promise<ToolResult> {
  if (!args.id) return { error: "Missing id" };

  if (!(await canMutatePageByAuthor(supabase, args.id as string, ctx))) {
    return { error: AUTHOR_GATE_ERROR };
  }

  const { error } = await supabase
    .from("workspace_pages")
    .update({
      is_archived: true,
      archived_at: new Date().toISOString(),
      archived_by: ctx.personId ?? null,
    })
    .eq("id", args.id as string)
    .eq("org_id", ctx.orgId);
  if (error) return { error: error.message };
  return { data: { archived: true } };
}

export async function deleteWorkspacePage(
  args: Record<string, unknown>,
  ctx: UserContext,
  supabase: SupabaseClient,
): Promise<ToolResult> {
  if (!args.id) return { error: "Missing id" };

  if (!(await canMutatePageByAuthor(supabase, args.id as string, ctx))) {
    return { error: AUTHOR_GATE_ERROR };
  }

  // Delete cascade: children, properties, values, views
  const { error } = await supabase
    .from("workspace_pages")
    .delete()
    .eq("id", args.id as string)
    .eq("org_id", ctx.orgId);
  if (error) return { error: error.message };
  return { data: { deleted: true } };
}

// Admin escape hatch — delete the Liveblocks Yjs rooms backing a page
// so the next editor open re-seeds from server-side initialContent.
// Used when a room is stuck holding empty paragraphs (the 2026-05-07
// dual-write defect was the original prompt). Org_owner only; we
// double-check the page belongs to the caller's org so role alone
// isn't the sole gate.
export async function resetWorkspaceRoom(
  args: Record<string, unknown>,
  ctx: UserContext,
  supabase: SupabaseClient,
): Promise<ToolResult> {
  if (!args.page_id) return { error: "Missing page_id" };
  if (ctx.role !== "org_owner") {
    return { error: "Only the org owner can reset a Liveblocks room" };
  }

  const pageId = args.page_id as string;
  const { data: page } = await supabase
    .from("workspace_pages")
    .select("id, org_id")
    .eq("id", pageId)
    .single();
  if (!page || page.org_id !== ctx.orgId) {
    return { error: "Page not found in your org" };
  }

  const secret = process.env.LIVEBLOCKS_SECRET_KEY;
  if (!secret) {
    return { error: "LIVEBLOCKS_SECRET_KEY env var missing on the server" };
  }

  const { Liveblocks } = await import("@liveblocks/node");
  const liveblocks = new Liveblocks({ secret });

  const roomIds = [`workspace-${pageId}`, `workspace-${pageId}-after`];
  const deleted: string[] = [];
  for (const roomId of roomIds) {
    try {
      await liveblocks.deleteRoom(roomId);
      deleted.push(roomId);
    } catch (err) {
      // 404 is fine — the `-after` room only exists on pages that
      // host an inline DB. Surface other errors but don't bail.
      const message = err instanceof Error ? err.message : "unknown";
      if (!/not.found|404/i.test(message)) {
        console.error(
          `[reset_workspace_room] failed deleting ${roomId}:`,
          message,
        );
      }
    }
  }

  if (deleted.length === 0) {
    return {
      error:
        "No rooms deleted — they may not exist (room is already fresh) or Liveblocks errored. Check server logs.",
    };
  }
  return {
    data: {
      reset: true,
      page_id: pageId,
      rooms_deleted: deleted,
      next: "Reload the page in any open browser tab; the editor will re-seed from server-side content.",
    },
  };
}

export async function moveWorkspacePage(
  args: Record<string, unknown>,
  ctx: UserContext,
  supabase: SupabaseClient,
): Promise<ToolResult> {
  if (!args.id) return { error: "Missing id" };
  const pageId = args.id as string;

  const newParentId =
    args.new_parent_id === null || args.new_parent_id === undefined
      ? null
      : (args.new_parent_id as string);

  if (newParentId === pageId) {
    return { error: "Cannot move a page under itself" };
  }

  const update: Record<string, unknown> = { parent_id: newParentId };

  if (newParentId) {
    // The new parent must be in the caller's org. Inherit its teamspace_id so
    // the moved subtree doesn't keep a stale (possibly more-private) teamspace
    // — otherwise a page moved into a team/private teamspace would still report
    // its old teamspace and leak through sidebar/ACL filters.
    const { data: parent } = await supabase
      .from("workspace_pages")
      .select("teamspace_id, org_id, parent_id")
      .eq("id", newParentId)
      .maybeSingle();
    const p = parent as {
      teamspace_id: string | null;
      org_id: string;
      parent_id: string | null;
    } | null;
    if (!p || p.org_id !== ctx.orgId) {
      return { error: "New parent page not found in your org" };
    }
    // Cycle guard: walk up from the new parent; reaching the moved page means
    // the move would create a loop (and corrupt the path triggers).
    let cursor: string | null = p.parent_id;
    for (let i = 0; i < 32 && cursor; i++) {
      if (cursor === pageId) {
        return { error: "Cannot move a page under its own descendant" };
      }
      const { data: up } = await supabase
        .from("workspace_pages")
        .select("parent_id")
        .eq("id", cursor)
        .eq("org_id", ctx.orgId)
        .maybeSingle();
      cursor = (up as { parent_id: string | null } | null)?.parent_id ?? null;
    }
    update.teamspace_id = p.teamspace_id;
  } else if (args.teamspace_id !== undefined) {
    // Moving to top level: allow explicitly placing it in / clearing a teamspace.
    update.teamspace_id = (args.teamspace_id as string) || null;
  }

  const { error } = await supabase
    .from("workspace_pages")
    .update(update)
    .eq("id", pageId)
    .eq("org_id", ctx.orgId);
  if (error) return { error: error.message };
  return { data: { moved: true } };
}

export async function searchWorkspace(
  args: Record<string, unknown>,
  ctx: UserContext,
  supabase: SupabaseClient,
): Promise<ToolResult> {
  if (!args.query) return { error: "Missing query" };

  const limit = Math.min(Math.max(Number(args.limit) || 20, 1), 100);
  const query = args.query as string;

  const useNewSearch = await isFlagEnabled("WORKSPACE_READ_SEARCH");
  return trackMigrationCall(
    "WORKSPACE_READ_SEARCH",
    useNewSearch,
    "searchWorkspace",
    () => searchWorkspaceImpl(query, limit, ctx, supabase, useNewSearch),
    { orgId: ctx.orgId },
  );
}

async function searchWorkspaceImpl(
  query: string,
  limit: number,
  ctx: UserContext,
  supabase: SupabaseClient,
  useNewSearch: boolean,
): Promise<ToolResult> {
  // Escape ILIKE wildcards to treat user input as a literal string
  const escaped = query.replace(/[%_\\]/g, "\\$&");

  if (useNewSearch) {
    // Use the unified search_workspace RPC (page titles + row titles + block FTS)
    const { data: rpcData, error: rpcError } = await supabase.rpc(
      "search_workspace",
      { p_org_id: ctx.orgId, p_query: escaped, p_limit: limit },
    );

    if (!rpcError) {
      const filtered = await filterSearchResultsByAccess(
        supabase,
        ctx,
        (rpcData ?? []) as Array<Record<string, unknown>>,
        (r) => (r.page_id ?? r.id) as string | undefined,
      );
      return { data: filtered };
    }

    // RPC not deployed yet — fall back to dual ILIKE queries
    console.error("[search_workspace] RPC fallback:", rpcError.message);

    const [pagesResult, rowsResult] = await Promise.all([
      supabase
        .from("workspace_pages")
        .select("id, title, page_type, parent_id, teamspace_id, icon")
        .eq("org_id", ctx.orgId)
        .eq("is_archived", false)
        .neq("page_type", "database_row")
        .ilike("title", `%${escaped}%`)
        .limit(limit),
      supabase
        .from("database_rows")
        .select("id, title, icon, database_id, workspace_databases!inner(page_id)")
        .eq("org_id", ctx.orgId)
        .eq("is_archived", false)
        .ilike("title", `%${escaped}%`)
        .limit(limit),
    ]);

    if (!pagesResult.error && !rowsResult.error) {
      const rows = (rowsResult.data ?? []).map((r) => {
        const wd = r.workspace_databases as unknown as { page_id: string } | null;
        return {
          result_type: "row",
          page_id: r.id as string,
          page_title: r.title as string,
          page_type: "database_row",
          page_icon: r.icon as string | null,
          snippet: wd?.page_id ?? null,
        };
      });
      const pages = (pagesResult.data ?? []).map((p) => ({
        result_type: "page",
        page_id: p.id,
        page_title: p.title,
        page_type: p.page_type,
        page_icon: p.icon,
        snippet: "",
      }));
      const combined = [...pages, ...rows];
      const filtered = await filterSearchResultsByAccess(
        supabase,
        ctx,
        combined,
        (r) => r.page_id as string | undefined,
      );
      return { data: filtered.slice(0, limit) };
    }
  }

  // Legacy path (flag off)
  const { data, error } = await supabase
    .from("workspace_pages")
    .select("id, title, page_type, parent_id, teamspace_id, icon")
    .eq("org_id", ctx.orgId)
    .eq("is_archived", false)
    .ilike("title", `%${escaped}%`)
    .limit(limit);
  if (error) return { error: error.message };
  const filtered = await filterSearchResultsByAccess(
    supabase,
    ctx,
    (data ?? []) as Array<Record<string, unknown>>,
    (r) => r.id as string | undefined,
  );
  return { data: filtered };
}

// ============================================================
// Database Properties
// ============================================================

export async function listDatabaseProperties(
  args: Record<string, unknown>,
  ctx: UserContext,
  supabase: SupabaseClient,
): Promise<ToolResult> {
  if (!args.database_id) return { error: "Missing database_id" };
  if (!(await isDatabaseInOrg(supabase, args.database_id as string, ctx.orgId))) {
    return { error: ORG_GATE_ERROR };
  }

  const { data, error } = await supabase
    .from("database_properties")
    .select("*")
    .eq("database_id", args.database_id as string)
    .order("position");
  if (error) return { error: error.message };
  return { data };
}

// Allowed property types — must match the SQL CHECK constraint added
// in migration 00079_property_types_expansion. Kept here so MCP can
// reject invalid types early with a useful error instead of letting
// Postgres surface a generic constraint violation.
const VALID_PROPERTY_TYPES = new Set([
  "title",
  "text",
  "number",
  "select",
  "status",
  "multi_select",
  "date",
  "person",
  "url",
  "file",
  "files",
  "relation",
  "rollup",
  "checkbox",
  "email",
  "phone",
  "formula",
  "created_time",
  "last_edited_time",
  "created_by",
  "last_edited_by",
]);

// Per-type required keys inside `options`. Returns the first missing
// key as a user-facing error, or null if everything's present.
//
// Without this validation MCP can create a `rollup` with no
// aggregation or a `relation` with no target — both render as null
// everywhere with no UI affordance to repair them. Catch at the door.
function validatePropertyOptions(
  type: string,
  options: Record<string, unknown> | undefined,
): string | null {
  const opts = options ?? {};
  switch (type) {
    case "rollup": {
      const required = [
        "relation_property_id",
        "target_property_id",
        "aggregation",
      ];
      for (const key of required) {
        if (!opts[key]) {
          return `rollup property requires options.${key} (missing). See src/lib/utils/rollup.ts for valid aggregation values.`;
        }
      }
      return null;
    }
    case "relation": {
      if (!opts.related_database_id) {
        return "relation property requires options.related_database_id (workspace_pages.id of the target database)";
      }
      return null;
    }
    case "formula": {
      if (!opts.expression) {
        return "formula property requires options.expression (formula evaluator deferred — expression stored as text for now)";
      }
      return null;
    }
    // select / status / multi_select tolerate empty options at create
    // time — users typically add options as they fill in the first
    // few rows. file / email / phone / url / number / date / text /
    // checkbox / person take no options. Auto types
    // (created_time / last_edited_*) ignore options entirely.
    default:
      return null;
  }
}

export async function createDatabaseProperty(
  args: Record<string, unknown>,
  ctx: UserContext,
  supabase: SupabaseClient,
): Promise<ToolResult> {
  if (!args.database_id || !args.name || !args.type) {
    return { error: "Missing database_id, name, or type" };
  }
  if (!(await isDatabaseInOrg(supabase, args.database_id as string, ctx.orgId))) {
    return { error: ORG_GATE_ERROR };
  }

  const type = args.type as string;
  if (!VALID_PROPERTY_TYPES.has(type)) {
    return {
      error: `Invalid property type '${type}'. Allowed: ${Array.from(VALID_PROPERTY_TYPES).join(", ")}`,
    };
  }

  // Coerce options to a real object FIRST — LLM callers often pass a
  // JSON-encoded string, which would otherwise be stored as a JSON string and
  // break every reader (see coerceJsonObject).
  const options = coerceJsonObject(args.options);
  const optionsErr = validatePropertyOptions(type, options ?? undefined);
  if (optionsErr) return { error: optionsErr };

  // database_properties.workspace_database_id is NOT NULL post-Notion
  // migration. Resolve it from the mirror, otherwise the insert dies
  // with a constraint violation that surfaces as a confusing error to
  // the MCP caller.
  const { data: wsdb } = await supabase
    .from("workspace_databases")
    .select("id")
    .eq("page_id", args.database_id as string)
    .maybeSingle();
  if (!wsdb) {
    return {
      error: "workspace_databases mirror not found — is database_id correct?",
    };
  }

  // Get max position
  const { data: existing } = await supabase
    .from("database_properties")
    .select("position")
    .eq("database_id", args.database_id as string)
    .order("position", { ascending: false })
    .limit(1);
  const position = (existing?.[0]?.position ?? -1) + 1;

  const { data, error } = await supabase
    .from("database_properties")
    .insert({
      database_id: args.database_id as string,
      workspace_database_id: wsdb.id,
      name: args.name as string,
      type: args.type as string,
      options,
      position,
    })
    .select()
    .single();
  if (error) return { error: error.message };
  return { data };
}

export async function updateDatabaseProperty(
  args: Record<string, unknown>,
  ctx: UserContext,
  supabase: SupabaseClient,
): Promise<ToolResult> {
  if (!args.property_id) return { error: "Missing property_id" };
  if (!(await isPropertyInOrg(supabase, args.property_id as string, ctx.orgId))) {
    return { error: ORG_GATE_ERROR };
  }

  // Coerce options to a real object (LLM callers often pass a JSON string).
  const coercedOptions =
    args.options !== undefined ? coerceJsonObject(args.options) : undefined;

  const updates: Record<string, unknown> = {};
  if (args.name !== undefined) updates.name = args.name;
  if (args.type !== undefined) updates.type = args.type;
  if (args.options !== undefined) updates.options = coercedOptions;

  // If type is changing, validate it. If options is changing, validate
  // against the (new or existing) type. Loading the current row only
  // when needed keeps the no-op path one round trip.
  if (args.type !== undefined || args.options !== undefined) {
    let effectiveType = args.type as string | undefined;
    let effectiveOptions =
      coercedOptions === null ? undefined : coercedOptions;

    if (effectiveType !== undefined && !VALID_PROPERTY_TYPES.has(effectiveType)) {
      return {
        error: `Invalid property type '${effectiveType}'. Allowed: ${Array.from(VALID_PROPERTY_TYPES).join(", ")}`,
      };
    }

    if (effectiveType === undefined || effectiveOptions === undefined) {
      const { data: current } = await supabase
        .from("database_properties")
        .select("type, options")
        .eq("id", args.property_id as string)
        .maybeSingle();
      if (!current) return { error: "Property not found" };
      if (effectiveType === undefined) effectiveType = current.type as string;
      if (effectiveOptions === undefined)
        effectiveOptions = (current.options as Record<string, unknown>) ?? {};
    }

    const optionsErr = validatePropertyOptions(
      effectiveType as string,
      effectiveOptions,
    );
    if (optionsErr) return { error: optionsErr };
  }

  const { data, error } = await supabase
    .from("database_properties")
    .update(updates)
    .eq("id", args.property_id as string)
    .select()
    .single();
  if (error) return { error: error.message };
  return { data };
}

export async function deleteDatabaseProperty(
  args: Record<string, unknown>,
  ctx: UserContext,
  supabase: SupabaseClient,
): Promise<ToolResult> {
  if (!args.property_id) return { error: "Missing property_id" };
  if (!(await isPropertyInOrg(supabase, args.property_id as string, ctx.orgId))) {
    return { error: ORG_GATE_ERROR };
  }

  // Cell values live in database_rows.properties (JSONB), keyed by property id.
  // (The old `database_values` table no longer exists — deleting from it was
  // dead code whose error was swallowed.) Orphaned keys left behind under the
  // deleted property id are harmless: reads resolve values against existing
  // properties only, so a key with no matching property is simply ignored.
  const { error } = await supabase
    .from("database_properties")
    .delete()
    .eq("id", args.property_id as string);
  if (error) return { error: error.message };
  return { data: { deleted: true } };
}

// ============================================================
// Database Rows & Values
// ============================================================

export async function listDatabaseRows(
  args: Record<string, unknown>,
  ctx: UserContext,
  supabase: SupabaseClient,
): Promise<ToolResult> {
  if (!args.database_id) return { error: "Missing database_id" };

  // Resolve the workspace_databases mirror — database_rows.database_id
  // points at workspace_databases.id, not the legacy workspace_pages.id
  // the caller passes in. Select org_id too so we can gate cross-tenant
  // access in the same round trip.
  const { data: wsdb } = await supabase
    .from("workspace_databases")
    .select("id, org_id")
    .eq("page_id", args.database_id as string)
    .maybeSingle();
  if (!wsdb || (wsdb as { org_id: string }).org_id !== ctx.orgId) {
    // Return empty rather than 403 to avoid confirming/denying the
    // existence of a database in another org.
    return { data: [] };
  }

  // Teamspace ACL: rows inherit the database page's teamspace, so gate on the
  // database. A non-owner outside its teamspace gets an empty list (mirrors
  // the cross-org behaviour above — don't confirm existence).
  if (!(await ctxCanViewPage(ctx, args.database_id as string))) {
    return { data: [] };
  }

  // Pagination. Previously this returned every row up to PostgREST's implicit
  // max-rows cap (~1000) with no way for a caller to page or even detect that
  // the list was truncated — a database with >1000 rows silently lost rows.
  // Expose limit/offset and a has_more flag instead. We fetch one extra row
  // (limit + 1) to compute has_more without a separate count query.
  const limit = Math.min(Math.max(Number(args.limit) || 100, 1), 500);
  const offset = Math.max(Number(args.offset) || 0, 0);

  // One round-trip — properties is a JSONB blob keyed by property_id, so
  // there's no separate values join. Replaces the legacy two-query pattern
  // that hit the now-frozen database_row_values table.
  const { data: rows, error } = await supabase
    .from("database_rows")
    .select("id, title, icon, position, properties, created_at, updated_at")
    .eq("database_id", wsdb.id)
    .eq("is_archived", false)
    .order("position")
    .range(offset, offset + limit); // inclusive → fetches limit + 1

  if (error) return { error: error.message };

  const page = rows || [];
  const hasMore = page.length > limit;
  const result = page.slice(0, limit).map((row) => ({
    id: row.id,
    title: row.title,
    icon: row.icon,
    position: row.position,
    created_at: row.created_at,
    updated_at: row.updated_at,
    values: (row.properties as Record<string, unknown>) ?? {},
  }));

  return { data: result, has_more: hasMore, limit, offset };
}

// Parse a select/status/multi_select property's stored options into a flat
// {id?, label} list, tolerating both the {options:[{id,label}]} and legacy
// {values:[...]} shapes and a double-encoded JSON string.
function parseOptionList(raw: unknown): { id?: string; label: string }[] {
  let o = raw;
  if (typeof o === "string") {
    try {
      o = JSON.parse(o);
    } catch {
      return [];
    }
  }
  const obj = (o ?? {}) as Record<string, unknown>;
  if (Array.isArray(obj.options)) {
    // Guard against malformed option entries (missing/non-string label) read
    // straight from database_properties.options — otherwise a later
    // `label.toLowerCase()` would throw on bad data.
    return (obj.options as Array<{ id?: string; label?: unknown }>)
      .filter((x) => x && typeof x.label === "string")
      .map((x) => ({ id: x.id, label: x.label as string }));
  }
  if (Array.isArray(obj.values)) {
    return (obj.values as unknown[])
      .filter((v) => typeof v === "string")
      .map((v) => ({ label: v as string }));
  }
  return [];
}

// Canonicalise a select/status/multi_select write to the option LABEL — the
// form the UI writes and every view groups/filters against. MCP's contract
// says callers pass the label, but agents sometimes pass the option id
// ("status-backlog") or a case variant; stored raw, that produces mixed
// id/label data that breaks grouping/filtering in views which match on one
// form (the Atlas board's "not grouping by column"). Resolve
// id | label | case-variant → canonical label so MCP writes are always
// consistent. Unknown values pass through untouched (never silently drop a
// custom value). Non-option property types are returned as-is.
async function normalizeRowValueForWrite(
  supabase: SupabaseClient,
  propertyId: string,
  value: unknown,
): Promise<unknown> {
  const { data: prop } = await supabase
    .from("database_properties")
    .select("type, options")
    .eq("id", propertyId)
    .maybeSingle();
  const type = (prop as { type?: string } | null)?.type;
  if (type !== "select" && type !== "status" && type !== "multi_select") {
    return value;
  }
  const opts = parseOptionList((prop as { options?: unknown }).options);
  if (opts.length === 0) return value;
  const toLabel = (v: unknown): unknown => {
    if (v == null || v === "") return v;
    const s = String(v);
    const hit =
      opts.find((o) => o.id === s || o.label === s) ??
      opts.find((o) => o.label.toLowerCase() === s.toLowerCase());
    return hit ? hit.label : v;
  };
  if (type === "multi_select") {
    // multi_select wants an array of labels. LLM callers pass it three ways:
    // a real array, a JSON-string array ('["A","B"]'), or a comma-separated
    // string ("A, B"). The latter two stored verbatim become ONE bogus tag, so
    // unwrap them to a real list before canonicalising each element.
    let arr: unknown[];
    if (Array.isArray(value)) {
      arr = value;
    } else if (value == null || value === "") {
      arr = [];
    } else if (typeof value === "string") {
      const trimmed = value.trim();
      let parsed: unknown;
      try {
        parsed = JSON.parse(trimmed);
      } catch {
        parsed = undefined;
      }
      if (Array.isArray(parsed)) {
        arr = parsed;
      } else if (trimmed.includes(",")) {
        arr = trimmed
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
      } else {
        arr = [value];
      }
    } else {
      arr = [value];
    }
    return arr.map(toLabel);
  }
  return toLabel(value);
}

// Idempotency for create_database_row. A socket close after the row commits
// but before the response returns makes an agent retry the same call →
// duplicate row. The caller supplies client_token; we claim it via a unique
// (database_id, client_token) row. A conflict means a prior call already
// created the row, so we return that one instead of inserting again.
//
// Returns { proceed: true } when the caller should go on to create the row
// (token freshly claimed, OR the idempotency table is unavailable — e.g. the
// migration hasn't been applied yet — in which case we never block the write),
// or { result } with the ToolResult to return directly (the prior row, or an
// in-progress / stale error).
async function claimIdempotencyToken(
  supabase: SupabaseClient,
  ctx: UserContext,
  databaseId: string,
  clientToken: string,
): Promise<{ proceed: true } | { result: ToolResult }> {
  const { data: inserted, error } = await supabase
    .from("mcp_idempotency_keys")
    .upsert(
      { database_id: databaseId, client_token: clientToken, org_id: ctx.orgId },
      { onConflict: "database_id,client_token", ignoreDuplicates: true },
    )
    .select("database_id");

  if (error) {
    // Table missing (pre-migration) or any other failure — don't block the
    // write; fall through to a normal create.
    console.error(
      "[create_database_row] idempotency claim skipped:",
      error.message,
    );
    return { proceed: true };
  }
  // Freshly claimed (ignoreDuplicates returns the inserted rows; empty on
  // conflict) → safe to create.
  if (inserted && inserted.length > 0) return { proceed: true };

  // Token already used — resolve the row the prior call created.
  const { data: prior } = await supabase
    .from("mcp_idempotency_keys")
    .select("row_id")
    .eq("database_id", databaseId)
    .eq("client_token", clientToken)
    .maybeSingle();
  const priorRowId = (prior as { row_id: string | null } | null)?.row_id ?? null;
  if (!priorRowId) {
    return {
      result: {
        error:
          "A create_database_row with this client_token is already in progress; retry shortly.",
      },
    };
  }
  const { data: existingRow } = await supabase
    .from("database_rows")
    .select("id, title, icon, position, properties, created_at, updated_at")
    .eq("id", priorRowId)
    .maybeSingle();
  if (!existingRow) {
    return {
      result: { error: "The row for this client_token no longer exists." },
    };
  }
  return { result: { data: { ...existingRow, idempotent_replay: true } } };
}

export async function createDatabaseRow(
  args: Record<string, unknown>,
  ctx: UserContext,
  supabase: SupabaseClient,
): Promise<ToolResult> {
  if (!args.database_id || !args.title) {
    return { error: "Missing database_id or title" };
  }

  // Get teamspace_id from parent. Org-gate on the parent's org so a
  // caller from org A can't insert rows into org B's database (the
  // previous code wrote parent?.org_id || ctx.orgId, trusting the
  // parent over the caller — verified leak 2026-05-17).
  const { data: parent } = await supabase
    .from("workspace_pages")
    .select("teamspace_id, org_id")
    .eq("id", args.database_id as string)
    .single();
  if (!parent || (parent as { org_id: string }).org_id !== ctx.orgId) {
    return { error: ORG_GATE_ERROR };
  }

  // Idempotency: if the caller supplies a client_token, claim it (or replay
  // the prior row) before doing any inserting. No token → unchanged behaviour.
  const clientToken =
    typeof args.client_token === "string" && args.client_token
      ? args.client_token
      : null;
  if (clientToken) {
    const claim = await claimIdempotencyToken(
      supabase,
      ctx,
      args.database_id as string,
      clientToken,
    );
    if ("result" in claim) return claim.result;
  }

  // Get max position
  const { data: posData } = await supabase
    .from("workspace_pages")
    .select("position")
    .eq("parent_id", args.database_id as string)
    .order("position", { ascending: false })
    .limit(1);
  const position = (posData?.[0]?.position ?? -1) + 1;

  // page_type MUST be 'database_row' so trg_workspace_pages_mirror_insert
  // creates the matching database_rows entry. Inserting as 'page' (the
  // previous bug) skipped the trigger branch entirely — the row was
  // invisible to listDatabaseRows because the canonical read path goes
  // through the mirror, not workspace_pages directly.
  const { data: row, error } = await supabase
    .from("workspace_pages")
    .insert({
      org_id: parent?.org_id || ctx.orgId,
      title: args.title as string,
      page_type: "database_row",
      parent_id: args.database_id as string,
      teamspace_id: parent?.teamspace_id || null,
      position,
      content: [],
      created_by: ctx.personId ?? null,
    })
    .select()
    .single();
  if (error) return { error: error.message };

  // Bind the claimed idempotency token to the new row so a retry replays it.
  if (clientToken && row) {
    await supabase
      .from("mcp_idempotency_keys")
      .update({ row_id: row.id })
      .eq("database_id", args.database_id as string)
      .eq("client_token", clientToken);
  }

  // Initial values land in database_rows.properties (the JSONB blob the
  // mirror reads from). Previous code wrote to a non-existent
  // `database_values` table — call returned an error which was swallowed,
  // so values never persisted. Use the patch_database_row_property RPC
  // (00103) so concurrent patches don't clobber each other.
  const initialValues = args.values as
    | { property_id: string; value: unknown }[]
    | undefined;
  const valueErrors: string[] = [];
  if (initialValues && Array.isArray(initialValues) && row) {
    // Normalize every value up front in parallel — each call only reads its own
    // property's metadata, so the N independent reads collapse to one
    // round-trip. The patch RPCs below MUST stay sequential: they JSONB-merge
    // into the SAME row's properties, and concurrent merges would lost-update
    // each other.
    const normalizedValues = await Promise.all(
      initialValues.map((v) =>
        normalizeRowValueForWrite(supabase, v.property_id, v.value).then(
          (value) => ({ property_id: v.property_id, value }),
        ),
      ),
    );
    for (const v of normalizedValues) {
      const { error: rpcError } = await supabase.rpc(
        "patch_database_row_property",
        { p_row_id: row.id, p_property_id: v.property_id, p_value: v.value },
      );
      if (rpcError) valueErrors.push(`${v.property_id}: ${rpcError.message}`);
    }
  }

  // Realtime push so /share viewers of the parent database update live.
  await broadcastPageUpdate(args.database_id as string);

  // Surface partial-write failures instead of silently reporting success.
  return {
    data: valueErrors.length ? { ...row, value_errors: valueErrors } : row,
  };
}

export async function updateRowValue(
  args: Record<string, unknown>,
  ctx: UserContext,
  supabase: SupabaseClient,
): Promise<ToolResult> {
  if (!args.row_id || !args.property_id || args.value === undefined) {
    return { error: "Missing row_id, property_id, or value" };
  }
  if (!(await isRowInOrg(supabase, args.row_id as string, ctx.orgId))) {
    return { error: ORG_GATE_ERROR };
  }

  // Atomic JSONB patch on database_rows.properties via the migration-00103
  // RPC. Previous code targeted a non-existent `database_values` table —
  // every call from MCP returned a "relation does not exist" error.
  const normalizedValue = await normalizeRowValueForWrite(
    supabase,
    args.property_id as string,
    args.value,
  );
  const { error } = await supabase.rpc("patch_database_row_property", {
    p_row_id: args.row_id as string,
    p_property_id: args.property_id as string,
    p_value: normalizedValue,
  });
  if (error) return { error: error.message };

  // The RPC only touches properties + updated_at, and the set_last_edited_by
  // trigger resolves NULL under the service-role client (no auth.uid()), so
  // stamp the editor explicitly from the MCP caller's identity.
  if (ctx.personId) {
    await supabase
      .from("database_rows")
      .update({ last_edited_by: ctx.personId })
      .eq("id", args.row_id as string)
      .eq("org_id", ctx.orgId);
  }
  // Realtime push so /share viewers of the row or its parent database update.
  await broadcastRowAndParent(supabase, args.row_id as string);
  return { data: { updated: true } };
}

export async function getRelatedDatabaseRows(
  args: Record<string, unknown>,
  ctx: UserContext,
  supabase: SupabaseClient,
): Promise<ToolResult> {
  if (!args.database_id) return { error: "Missing database_id" };

  // Teamspace ACL: gate on the database page (rows inherit its teamspace).
  if (!(await ctxCanViewPage(ctx, args.database_id as string))) {
    return { data: [] };
  }

  const { data, error } = await supabase
    .from("workspace_pages")
    .select("id, title, icon")
    .eq("parent_id", args.database_id as string)
    .eq("page_type", "database_row")
    .eq("is_archived", false)
    .eq("org_id", ctx.orgId)
    .order("title");

  if (error) return { error: error.message };
  return { data: (data || []).map((r) => ({ id: r.id, title: r.title || "Untitled", icon: r.icon })) };
}

export async function deleteDatabaseRow(
  args: Record<string, unknown>,
  ctx: UserContext,
  supabase: SupabaseClient,
): Promise<ToolResult> {
  if (!args.row_id) return { error: "Missing row_id" };
  if (!(await isRowInOrg(supabase, args.row_id as string, ctx.orgId))) {
    return { error: ORG_GATE_ERROR };
  }
  if (!(await canMutatePageByAuthor(supabase, args.row_id as string, ctx))) {
    return { error: AUTHOR_GATE_ERROR };
  }

  // Strip this row's id from any other row's relation arrays so rollups
  // Realtime push BEFORE the delete so we can still resolve the row's parent
  // database — /share viewers of either update live on MCP delete.
  await broadcastRowAndParent(supabase, args.row_id as string);

  // recompute correctly and no cell renders a dangling chip — same
  // contract as deleteRow / deletePage in the server actions
  // (cleanup_relation_refs_to_row, migration 00106). Non-fatal: if the
  // RPC fails (e.g. migration not yet applied) the delete still lands.
  const { error: cleanupError } = await supabase.rpc(
    "cleanup_relation_refs_to_row",
    { p_dead_row_id: args.row_id as string },
  );
  if (cleanupError) {
    console.error("MCP deleteDatabaseRow: cleanup RPC failed", cleanupError);
  }

  // workspace_pages → database_rows has no direct ON DELETE CASCADE
  // (the cascade chain only fires when the parent database is deleted,
  // via workspace_databases.page_id → database_rows.database_id). For a
  // single-row delete we have to clear the mirror ourselves, otherwise
  // listDatabaseRows keeps surfacing the row long after the workspace_
  // pages entry is gone. Deleting the mirror first means an aborted
  // workspace_pages delete leaves consistent state.
  const { error: mirrorError } = await supabase
    .from("database_rows")
    .delete()
    .eq("id", args.row_id as string);
  if (mirrorError) {
    console.error("MCP deleteDatabaseRow: mirror delete failed", mirrorError);
  }

  const { error } = await supabase
    .from("workspace_pages")
    .delete()
    .eq("id", args.row_id as string);
  if (error) return { error: error.message };
  return { data: { deleted: true } };
}

// ============================================================
// Views
// ============================================================

export async function listDatabaseViews(
  args: Record<string, unknown>,
  ctx: UserContext,
  supabase: SupabaseClient,
): Promise<ToolResult> {
  if (!args.database_id) return { error: "Missing database_id" };
  if (!(await isDatabaseInOrg(supabase, args.database_id as string, ctx.orgId))) {
    return { error: ORG_GATE_ERROR };
  }

  const { data, error } = await supabase
    .from("database_views")
    .select("*")
    .eq("database_id", args.database_id as string)
    .order("position");
  if (error) return { error: error.message };
  return { data };
}

export async function createDatabaseView(
  args: Record<string, unknown>,
  ctx: UserContext,
  supabase: SupabaseClient,
): Promise<ToolResult> {
  if (!args.database_id || !args.name || !args.type) {
    return { error: "Missing database_id, name, or type" };
  }
  if (!(await isDatabaseInOrg(supabase, args.database_id as string, ctx.orgId))) {
    return { error: ORG_GATE_ERROR };
  }

  // database_views.workspace_database_id is NOT NULL post-Notion migration.
  // Resolve it from the mirror row (same pattern as create_database_property /
  // the default view in create_workspace_page); without it the insert dies with
  // a constraint violation that surfaced as a confusing error to the MCP caller.
  const { data: wsdb } = await supabase
    .from("workspace_databases")
    .select("id")
    .eq("page_id", args.database_id as string)
    .maybeSingle();
  if (!wsdb) {
    return {
      error: "workspace_databases mirror not found — is database_id correct?",
    };
  }

  const { data: existing } = await supabase
    .from("database_views")
    .select("position")
    .eq("database_id", args.database_id as string)
    .order("position", { ascending: false })
    .limit(1);
  const position = (existing?.[0]?.position ?? -1) + 1;

  const { data, error } = await supabase
    .from("database_views")
    .insert({
      database_id: args.database_id as string,
      workspace_database_id: wsdb.id,
      name: args.name as string,
      type: args.type as string,
      // Coerce config (groupBy / sort / filters / hiddenColumns) to a real
      // object — an LLM-supplied JSON string would otherwise be stored as a
      // string, so the board/table reads groupBy off a string, gets undefined,
      // and the view silently loses its grouping (same class as the options bug).
      config: coerceJsonObject(args.config) ?? {},
      position,
    })
    .select()
    .single();
  if (error) return { error: error.message };
  return { data };
}

export async function updateDatabaseView(
  args: Record<string, unknown>,
  ctx: UserContext,
  supabase: SupabaseClient,
): Promise<ToolResult> {
  if (!args.view_id) return { error: "Missing view_id" };
  if (!(await isViewInOrg(supabase, args.view_id as string, ctx.orgId))) {
    return { error: ORG_GATE_ERROR };
  }

  const updates: Record<string, unknown> = {};
  if (args.name !== undefined) updates.name = args.name;
  if (args.type !== undefined) updates.type = args.type;
  if (args.config !== undefined) updates.config = coerceJsonObject(args.config) ?? {};

  const { data, error } = await supabase
    .from("database_views")
    .update(updates)
    .eq("id", args.view_id as string)
    .select()
    .single();
  if (error) return { error: error.message };
  return { data };
}

export async function deleteDatabaseView(
  args: Record<string, unknown>,
  ctx: UserContext,
  supabase: SupabaseClient,
): Promise<ToolResult> {
  if (!args.view_id) return { error: "Missing view_id" };
  if (!(await isViewInOrg(supabase, args.view_id as string, ctx.orgId))) {
    return { error: ORG_GATE_ERROR };
  }

  const { error } = await supabase
    .from("database_views")
    .delete()
    .eq("id", args.view_id as string);
  if (error) return { error: error.message };
  return { data: { deleted: true } };
}

// ============================================================
// Comment tools
// ============================================================

export async function listPageComments(
  args: Record<string, unknown>,
  ctx: UserContext,
  supabase: SupabaseClient,
): Promise<ToolResult> {
  if (!args.page_id) return { error: "Missing page_id" };
  const pageId = args.page_id as string;

  // Read from block_comments — Phase 4d canonical source. Includes the
  // Notion-parity anchor (block_id, start_offset, end_offset) so AI
  // clients can recover the highlighted character range, not just the
  // legacy quoted_text snapshot.
  const { data, error } = await supabase
    .from("block_comments")
    .select("*, author:people!block_comments_author_id_fkey(id, name)")
    .eq("org_id", ctx.orgId)
    .eq("page_id", pageId)
    .order("created_at", { ascending: true });

  if (error) return { error: error.message };
  return { data };
}

export async function createPageComment(
  args: Record<string, unknown>,
  ctx: UserContext,
  supabase: SupabaseClient,
): Promise<ToolResult> {
  if (!args.page_id) return { error: "Missing page_id" };
  if (!args.content) return { error: "Missing content" };

  // Allow author_id override for imports (e.g. Notion comment import)
  // Falls back to current user if not provided or not found
  let authorId = ctx.personId;
  if (args.notion_user_id) {
    const { data: person } = await supabase
      .from("people")
      .select("id")
      .eq("notion_user_id", args.notion_user_id as string)
      .eq("org_id", ctx.orgId)
      .single();
    if (person) authorId = person.id;
  } else if (args.author_id) {
    // Validate the override belongs to this org before trusting it (admin
    // client bypasses RLS); otherwise fall back to the caller.
    const { data: person } = await supabase
      .from("people")
      .select("id")
      .eq("id", args.author_id as string)
      .eq("org_id", ctx.orgId)
      .maybeSingle();
    if (person) authorId = person.id;
  }

  // Optional inline anchor: block_id + character range. Lets imports
  // recreate "comment on this text" fidelity instead of only page-level
  // comments. Validate the block belongs to this org so we never write a
  // dangling anchor (block_comments.block_id FKs workspace_blocks).
  let blockId: string | null = null;
  let startOffset: number | null = null;
  let endOffset: number | null = null;
  if (args.block_id) {
    const { data: blk } = await supabase
      .from("workspace_blocks")
      .select("id")
      .eq("id", args.block_id as string)
      .eq("org_id", ctx.orgId)
      .maybeSingle();
    if (!blk) {
      return { error: `block_id ${args.block_id} not found in this workspace` };
    }
    blockId = blk.id as string;
    if (typeof args.start_offset === "number") {
      startOffset = args.start_offset as number;
    }
    if (typeof args.end_offset === "number") {
      endOffset = args.end_offset as number;
    }
  }

  const { data, error } = await supabase
    .from("block_comments")
    .insert({
      org_id: ctx.orgId,
      page_id: args.page_id as string,
      block_id: blockId,
      start_offset: startOffset,
      end_offset: endOffset,
      author_id: authorId,
      content: [{ type: "text", text: args.content as string }],
      parent_comment_id: (args.parent_comment_id as string) || null,
      quoted_text: (args.quoted_text as string) || null,
      resolved: false,
    })
    .select("*, author:people!block_comments_author_id_fkey(id, name)")
    .single();

  if (error) return { error: error.message };
  return { data };
}

export async function resolvePageComment(
  args: Record<string, unknown>,
  ctx: UserContext,
  supabase: SupabaseClient,
): Promise<ToolResult> {
  if (!args.comment_id) return { error: "Missing comment_id" };
  if (args.resolved === undefined) return { error: "Missing resolved" };

  const resolved = args.resolved as boolean;
  const patch: Record<string, unknown> = { resolved };
  if (resolved) {
    patch.resolved_by = ctx.personId;
    patch.resolved_at = new Date().toISOString();
  } else {
    patch.resolved_by = null;
    patch.resolved_at = null;
  }

  const { data, error } = await supabase
    .from("block_comments")
    .update(patch)
    .eq("id", args.comment_id as string)
    .eq("org_id", ctx.orgId)
    .select()
    .single();

  if (error) return { error: error.message };
  return { data };
}

export async function deletePageComment(
  args: Record<string, unknown>,
  ctx: UserContext,
  supabase: SupabaseClient,
): Promise<ToolResult> {
  if (!args.comment_id) return { error: "Missing comment_id" };

  const { data, error } = await supabase
    .from("block_comments")
    .delete()
    .eq("id", args.comment_id as string)
    .eq("org_id", ctx.orgId)
    .eq("author_id", ctx.personId)
    .select("id");

  if (error) return { error: error.message };
  // delete() succeeds with 0 rows when the id is wrong / caller isn't the
  // author — report the real outcome instead of a misleading deleted:true.
  if (!data || data.length === 0) {
    return { error: "Comment not found, or you are not its author" };
  }
  return { data: { deleted: true } };
}

export async function getPageCommentCount(
  args: Record<string, unknown>,
  ctx: UserContext,
  supabase: SupabaseClient,
): Promise<ToolResult> {
  if (!args.page_id) return { error: "Missing page_id" };

  const { count, error } = await supabase
    .from("block_comments")
    .select("id", { count: "exact", head: true })
    .eq("org_id", ctx.orgId)
    .eq("page_id", args.page_id as string);

  if (error) return { error: error.message };
  return { data: { count: count || 0 } };
}

export async function updatePageComment(
  args: Record<string, unknown>,
  ctx: UserContext,
  supabase: SupabaseClient,
): Promise<ToolResult> {
  if (!args.comment_id) return { error: "Missing comment_id" };
  if (!args.content) return { error: "Missing content" };

  const { data, error } = await supabase
    .from("block_comments")
    .update({
      content: [{ type: "text", text: args.content as string }],
    })
    .eq("id", args.comment_id as string)
    .eq("org_id", ctx.orgId)
    .eq("author_id", ctx.personId)
    .select("*, author:people!block_comments_author_id_fkey(id, name)")
    .maybeSingle();

  if (error) return { error: error.message };
  if (!data) return { error: "Comment not found, or you are not its author" };
  return { data };
}

// ============================================================
// Template tools
// ============================================================

export async function listTemplates(
  args: Record<string, unknown>,
  ctx: UserContext,
  supabase: SupabaseClient,
): Promise<ToolResult> {
  if (!args.database_id) return { error: "Missing database_id" };

  const { data, error } = await supabase
    .from("workspace_templates")
    .select("*")
    .eq("database_id", args.database_id as string)
    .eq("org_id", ctx.orgId)
    .order("created_at");

  if (error) return { error: error.message };
  return { data };
}

export async function getTemplate(
  args: Record<string, unknown>,
  ctx: UserContext,
  supabase: SupabaseClient,
): Promise<ToolResult> {
  if (!args.template_id) return { error: "Missing template_id" };

  const { data, error } = await supabase
    .from("workspace_templates")
    .select("*")
    .eq("id", args.template_id as string)
    .eq("org_id", ctx.orgId)
    .single();

  if (error) return { error: error.message };
  return { data };
}

export async function createTemplate(
  args: Record<string, unknown>,
  ctx: UserContext,
  supabase: SupabaseClient,
): Promise<ToolResult> {
  if (!args.database_id) return { error: "Missing database_id" };
  if (!args.name) return { error: "Missing name" };

  let templateContent: unknown[] = [];
  if (args.content !== undefined) {
    const normalized = normalizeBlockContent(args.content);
    if ("error" in normalized) return { error: normalized.error };
    templateContent = normalized.blocks;
  }

  const { data, error } = await supabase
    .from("workspace_templates")
    .insert({
      org_id: ctx.orgId,
      database_id: args.database_id as string,
      name: args.name as string,
      icon: (args.icon as string) || null,
      content: templateContent,
      // Coerce LLM-supplied JSON-string args so the stored template stays
      // well-formed JSONB — otherwise createPageFromTemplate later reads these
      // as strings and rows come up with no default properties / no children.
      default_properties: coerceJsonObject(args.default_properties) ?? {},
      child_pages: coerceJsonArray(args.child_pages) ?? [],
      is_default: (args.is_default as boolean) || false,
    })
    .select()
    .single();

  if (error) return { error: error.message };
  return { data };
}

export async function updateTemplate(
  args: Record<string, unknown>,
  ctx: UserContext,
  supabase: SupabaseClient,
): Promise<ToolResult> {
  if (!args.template_id) return { error: "Missing template_id" };

  const updates: Record<string, unknown> = {};
  if (args.name !== undefined) updates.name = args.name;
  if (args.icon !== undefined) updates.icon = args.icon;
  if (args.content !== undefined) {
    const normalized = normalizeBlockContent(args.content);
    if ("error" in normalized) return { error: normalized.error };
    updates.content = normalized.blocks;
  }
  if (args.default_properties !== undefined)
    updates.default_properties = coerceJsonObject(args.default_properties) ?? {};
  if (args.child_pages !== undefined)
    updates.child_pages = coerceJsonArray(args.child_pages) ?? [];
  if (args.is_default !== undefined) updates.is_default = args.is_default;

  const { data, error } = await supabase
    .from("workspace_templates")
    .update(updates)
    .eq("id", args.template_id as string)
    .eq("org_id", ctx.orgId)
    .select()
    .single();

  if (error) return { error: error.message };
  return { data };
}

export async function deleteTemplate(
  args: Record<string, unknown>,
  ctx: UserContext,
  supabase: SupabaseClient,
): Promise<ToolResult> {
  if (!args.template_id) return { error: "Missing template_id" };

  const { error } = await supabase
    .from("workspace_templates")
    .delete()
    .eq("id", args.template_id as string)
    .eq("org_id", ctx.orgId);

  if (error) return { error: error.message };
  return { data: { deleted: true } };
}

export async function createPageFromTemplate(
  args: Record<string, unknown>,
  ctx: UserContext,
  supabase: SupabaseClient,
): Promise<ToolResult> {
  if (!args.template_id) return { error: "Missing template_id" };

  // Fetch template
  const { data: template, error: tErr } = await supabase
    .from("workspace_templates")
    .select("*")
    .eq("id", args.template_id as string)
    .eq("org_id", ctx.orgId)
    .single();

  if (tErr || !template)
    return { error: tErr?.message || "Template not found" };

  const title = (args.title as string) || template.name || "Untitled";
  // Coerce both the stored template fields (older templates may have been
  // saved as JSON strings before the createTemplate fix) and the caller's
  // overrides, so Object.entries below iterates real object keys rather than
  // string character indices.
  const defaultProps = coerceJsonObject(template.default_properties) ?? {};
  const overrides = coerceJsonObject(args.property_overrides) ?? {};

  // Create the database row page
  const templateContent = coerceJsonArray(template.content) ?? [];
  const { data: page, error: pErr } = await supabase
    .from("workspace_pages")
    .insert({
      org_id: ctx.orgId,
      parent_id: template.database_id,
      title,
      page_type: "database_row",
      icon: template.icon || null,
      content: templateContent,
      created_by: ctx.personId,
    })
    .select()
    .single();

  if (pErr || !page) return { error: pErr?.message || "Failed to create page" };

  // The INSERT above leaves workspace_pages.content NULL for database_row
  // pages (an insert-time mirror trigger consumes it), so the editor would
  // seed an empty room and the template body would NOT render — rows created
  // from a template opened blank. Re-write the content via UPDATE, which DOES
  // persist (and fires the content→workspace_blocks mirror trigger), exactly
  // as updateWorkspacePage does. The room reset at the end then seeds the
  // editor from this persisted content.
  if (Array.isArray(templateContent) && templateContent.length > 0) {
    const { error: contentErr } = await supabase
      .from("workspace_pages")
      .update({ content: templateContent })
      .eq("id", page.id)
      .eq("org_id", ctx.orgId);
    if (contentErr) {
      console.error(
        "workspace_pages content re-write failed for createPageFromTemplate:",
        contentErr,
      );
    }
  }

  // Resolve template default properties + overrides into property-id keyed
  // map. The legacy database_row_values upsert is removed — propertiesJsonb
  // below carries the same values into database_rows as the canonical store.
  const allProps = { ...defaultProps, ...overrides };
  const propEntries = Object.entries(allProps);

  let propMap: Map<string, string> = new Map();
  if (propEntries.length > 0) {
    const { data: dbProps } = await supabase
      .from("database_properties")
      .select("id, name")
      .eq("database_id", template.database_id);

    propMap = new Map(
      (dbProps || []).map((p: { name: string; id: string }) => [p.name, p.id]),
    );
  }

  // database_rows mirror is auto-created by trigger workspace_pages_mirror_insert_trigger
  // (migration 00102). Follow up with a single UPDATE for template
  // properties + has_page_content (the trigger leaves these at column defaults).
  const propertiesJsonb: Record<string, unknown> = {};
  for (const [name, value] of propEntries) {
    const propId = propMap.get(name);
    if (propId && value != null) {
      // Same canonicalisation as create/update row value — a template's
      // default select/status value must land as the option label, not an id,
      // or rows created from it won't group/filter consistently.
      propertiesJsonb[propId] = await normalizeRowValueForWrite(
        supabase,
        propId,
        value,
      );
    }
  }
  const hasContent =
    Array.isArray(templateContent) && templateContent.length > 0;
  const needsPropsUpdate = Object.keys(propertiesJsonb).length > 0;
  if (needsPropsUpdate || hasContent) {
    const updatePayload: Record<string, unknown> = {};
    if (needsPropsUpdate) updatePayload.properties = propertiesJsonb;
    if (hasContent) updatePayload.has_page_content = true;
    const { error: propsError } = await supabase
      .from("database_rows")
      .update(updatePayload)
      .eq("id", page.id);
    if (propsError) {
      console.error(
        "database_rows update failed for MCP createPageFromTemplate:",
        propsError,
      );
    }
  }

  // Create child pages from template — single batched insert. Coerce in case
  // an older template stored child_pages as a JSON string.
  const childPages = (coerceJsonArray(template.child_pages) ?? []) as Array<{
    title: string;
    content?: unknown[];
  }>;
  // Normalize each child's content. A child.content stored as a JSON-string
  // array would otherwise be inserted verbatim and skip the Array-gated
  // re-write below, re-seeding the child as an empty page — the exact bug the
  // page/template content fix guards against, just one level down.
  const normalizedChildren: { title: string; blocks: unknown[] }[] = [];
  for (const child of childPages) {
    const norm = normalizeBlockContent(child.content ?? []);
    if ("error" in norm) {
      return { error: `template child "${child.title}": ${norm.error}` };
    }
    normalizedChildren.push({ title: child.title, blocks: norm.blocks });
  }
  let createdChildIds: string[] = [];
  if (normalizedChildren.length > 0) {
    const { data: childRows } = await supabase
      .from("workspace_pages")
      .insert(
        normalizedChildren.map((child, i) => ({
          org_id: ctx.orgId,
          parent_id: page.id,
          title: child.title,
          page_type: "page",
          content: child.blocks,
          position: i,
          created_by: ctx.personId,
        })),
      )
      .select("id");
    createdChildIds = (childRows ?? []).map((r: { id: string }) => r.id);
    // Re-write each child's content via UPDATE too (same insert-null caveat as
    // the row) so child-page bodies persist and render. Multi-row INSERT
    // RETURNING preserves VALUES order, so index alignment with the children holds.
    await Promise.all(
      createdChildIds.map((cid, i) => {
        const c = normalizedChildren[i]?.blocks;
        return Array.isArray(c) && c.length > 0
          ? supabase
              .from("workspace_pages")
              .update({ content: c })
              .eq("id", cid)
          : Promise.resolve(undefined);
      }),
    );
  }

  // Brand-new pages — no live editors possible, but the row page may
  // already have a stale empty room if anyone opened it during a
  // concurrent creation flow. Best-effort reset for the row + all
  // children so the BlockNote editor seeds from the template content.
  const allPageIds = [page.id, ...createdChildIds];
  await Promise.all(
    allPageIds.map((id) => deleteLiveblocksRoomsForPage(id)),
  );

  return { data: { page, child_pages_created: createdChildIds.length } };
}
