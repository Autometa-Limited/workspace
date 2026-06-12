"use server";

import { createAdminClient } from "@/lib/supabase/server";
import { getCurrentUser, getCurrentUserForOrg } from "@/lib/data/common";
import {
  getWorkspacePage,
  getDatabaseProperties,
  getDatabaseRows,
  type DatabaseProperty,
} from "@/lib/actions/workspace";
import { parsePropertyOptions } from "@/components/workspace/property-utils";

// ============================================================
// Page → Markdown
// ============================================================

// BlockNote stores each block as a JSON object with `type`, `content`
// (inline rich-text runs), and block-specific `props` / `children`.
// We handle the common types — anything we don't recognise gets rendered
// as its text content as a paragraph so no info is silently dropped.
type Block = {
  type: string;
  content?: InlineContent[] | string;
  props?: Record<string, unknown>;
  children?: Block[];
};

type InlineContent = {
  type?: string;
  text?: string;
  styles?: Record<string, boolean>;
  href?: string;
  props?: Record<string, unknown>;
};

function renderInline(parts: InlineContent[] | string | undefined): string {
  if (!parts) return "";
  if (typeof parts === "string") return parts;
  return parts
    .map((p) => {
      if (p.type === "link") {
        const inner = renderInline(
          (p as { content?: InlineContent[] }).content ?? [],
        );
        return `[${inner}](${p.href ?? ""})`;
      }
      if (p.type === "mention") {
        return `@${String(p.props?.userName ?? p.props?.title ?? "mention")}`;
      }
      let text = p.text ?? "";
      const s = p.styles ?? {};
      if (s.code) text = `\`${text}\``;
      if (s.bold) text = `**${text}**`;
      if (s.italic) text = `*${text}*`;
      if (s.strike) text = `~~${text}~~`;
      if (s.underline) text = `<u>${text}</u>`;
      return text;
    })
    .join("");
}

function blockToMarkdown(block: Block, depth = 0): string {
  const indent = "  ".repeat(depth);
  const inline = renderInline(block.content);

  switch (block.type) {
    case "heading": {
      const level = Number(block.props?.level) || 1;
      const hashes = "#".repeat(Math.max(1, Math.min(6, level)));
      return `${hashes} ${inline}`;
    }
    case "paragraph":
      return inline;
    case "bulletListItem":
    case "bullet_list_item":
      return `${indent}- ${inline}`;
    case "numberedListItem":
    case "numbered_list_item":
      return `${indent}1. ${inline}`;
    case "checkListItem":
    case "check_list_item": {
      const checked = Boolean(block.props?.checked);
      return `${indent}- [${checked ? "x" : " "}] ${inline}`;
    }
    case "quote":
      return `> ${inline}`;
    case "code":
    case "codeBlock": {
      const lang = String(block.props?.language ?? "");
      return "```" + lang + "\n" + inline + "\n```";
    }
    case "divider":
    case "horizontalRule":
      return "---";
    case "image": {
      const url = String(block.props?.url ?? "");
      const caption = String(block.props?.caption ?? "");
      return url ? `![${caption}](${url})` : `![${caption}]()`;
    }
    case "video":
    case "file": {
      const url = String(block.props?.url ?? "");
      const caption = String(block.props?.caption ?? url ?? "file");
      return url ? `[${caption}](${url})` : caption;
    }
    case "callout":
      return `> 💡 ${inline}`;
    case "toggle":
    case "toggleListItem":
      return `${indent}- ${inline}`;
    default:
      return inline;
  }
}

function blocksToMarkdown(blocks: Block[] | unknown, depth = 0): string {
  if (!Array.isArray(blocks)) return "";
  const out: string[] = [];
  for (const b of blocks as Block[]) {
    if (!b || typeof b !== "object") continue;
    const line = blockToMarkdown(b, depth);
    if (line) out.push(line);
    if (b.children?.length) {
      const childMd = blocksToMarkdown(b.children, depth + 1);
      if (childMd) out.push(childMd);
    }
  }
  return out.join("\n\n");
}

/**
 * Export a workspace page as Markdown. Returns null if the user can't
 * see the page. Does not include child pages — only the page's own
 * body (content + content_after).
 *
 * Resolves the page's actual org first (admin client, no org filter)
 * so a user viewing /org/<other>/workspace/... still gets the export
 * even if their cookie's selected org is different. The auth check
 * then walks via `getCurrentUserForOrg(page.org_id)` so we still
 * refuse pages the user has no person record for.
 */
export async function exportPageAsMarkdown(pageId: string): Promise<{
  filename: string;
  content: string;
} | null> {
  const baseUser = await getCurrentUser();
  if (!baseUser) return null;

  const supabaseAdmin = await createAdminClient();
  const { data: pageMeta } = await supabaseAdmin
    .from("workspace_pages")
    .select("org_id")
    .eq("id", pageId)
    .maybeSingle();
  const pageOrgId = (pageMeta as { org_id?: string } | null)?.org_id;
  if (!pageOrgId) return null;

  // Verify user has access to the page's org. Falls back to the
  // cookie-selected user record when the page lives in the same org
  // so we don't double-fetch in the common case.
  const accessUser =
    baseUser.org_id === pageOrgId
      ? baseUser
      : await getCurrentUserForOrg(pageOrgId);
  if (!accessUser) return null;

  const page = await getWorkspacePage(pageId, pageOrgId);
  if (!page) return null;

  const title = page.title || "Untitled";
  const body = blocksToMarkdown(page.content);
  const after =
    page.content_after != null ? blocksToMarkdown(page.content_after) : "";

  const parts = [`# ${title}`];
  if (body) parts.push(body);
  if (after) parts.push(after);

  return {
    filename: `${slugify(title)}.md`,
    content: parts.join("\n\n") + "\n",
  };
}

// ============================================================
// Database → CSV
// ============================================================

function csvEscape(value: string): string {
  if (value === "") return "";
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function formatPropertyValue(
  prop: DatabaseProperty,
  value: unknown,
  peopleMap: Map<string, string>,
): string {
  if (value == null || value === "") return "";

  switch (prop.type) {
    case "select":
    case "status": {
      // Values can be stored as the option id OR the label — resolve
      // through options to always return the visible label.
      const opts = parsePropertyOptions(prop);
      const str = String(value);
      const hit = opts.find((o) => o.id === str || o.label === str);
      return hit?.label ?? str;
    }
    case "multi_select": {
      const items: string[] = Array.isArray(value)
        ? value.map(String)
        : String(value)
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
      const opts = parsePropertyOptions(prop);
      return items
        .map((id) => {
          const hit = opts.find((o) => o.id === id || o.label === id);
          return hit?.label ?? id;
        })
        .join(", ");
    }
    case "person": {
      const ids = Array.isArray(value) ? value.map(String) : [String(value)];
      return ids.map((id) => peopleMap.get(id) ?? id).join(", ");
    }
    case "date": {
      if (typeof value === "string") return value.slice(0, 10);
      if (typeof value === "object" && value && "start" in value) {
        const start = (value as { start?: unknown }).start;
        return typeof start === "string" ? start.slice(0, 10) : "";
      }
      return "";
    }
    case "url":
    case "email":
    case "phone":
    case "text":
    case "number":
      return String(value);
    case "relation": {
      // Relation values are arrays of row ids; include the ids as-is.
      if (Array.isArray(value)) return value.map(String).join(", ");
      return String(value);
    }
    default:
      return typeof value === "string" ? value : JSON.stringify(value);
  }
}

/**
 * Export a workspace database (page_type = 'database') as CSV.
 * Header = property names (title first). One row per database row.
 */
export async function exportDatabaseAsCsv(databaseId: string): Promise<{
  filename: string;
  content: string;
} | null> {
  const baseUser = await getCurrentUser();
  if (!baseUser) return null;

  const supabase = await createAdminClient();

  // Same cross-org safety as the markdown path — resolve the database
  // page's org first so a user viewing /org/<other>/... can still
  // export when their cookie's selected org differs.
  const { data: pageMeta } = await supabase
    .from("workspace_pages")
    .select("org_id")
    .eq("id", databaseId)
    .maybeSingle();
  const pageOrgId = (pageMeta as { org_id?: string } | null)?.org_id;
  if (!pageOrgId) return null;

  const accessUser =
    baseUser.org_id === pageOrgId
      ? baseUser
      : await getCurrentUserForOrg(pageOrgId);
  if (!accessUser) return null;

  const db = await getWorkspacePage(databaseId, pageOrgId);
  if (!db || db.page_type !== "database") return null;

  const [properties, { rows, values }] = await Promise.all([
    getDatabaseProperties(databaseId),
    getDatabaseRows(databaseId),
  ]);

  // Build a people lookup so person columns render as names, not UUIDs.
  const { data: peopleData } = await supabase
    .from("people")
    .select("id, name")
    .eq("org_id", pageOrgId);
  const peopleMap = new Map<string, string>(
    (peopleData ?? []).map((p) => [p.id as string, (p.name as string) ?? ""]),
  );

  // Order: title property first, then the rest by their stored position.
  const titleProp = properties.find((p) => p.type === "title");
  const otherProps = properties
    .filter((p) => p.type !== "title")
    .sort((a, b) => a.position - b.position);
  const orderedProps: DatabaseProperty[] = titleProp
    ? [titleProp, ...otherProps]
    : otherProps;

  const header = orderedProps.map((p) => csvEscape(p.name)).join(",");
  const dataLines = rows.map((row) => {
    const rowVals = values[row.id] ?? {};
    return orderedProps
      .map((p) => {
        let cell = "";
        if (p.type === "title") {
          cell = row.title || "";
        } else {
          cell = formatPropertyValue(p, rowVals[p.id], peopleMap);
        }
        return csvEscape(cell);
      })
      .join(",");
  });

  return {
    filename: `${slugify(db.title || "database")}.csv`,
    content: [header, ...dataLines].join("\n") + "\n",
  };
}

function slugify(s: string): string {
  return (
    s
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9\s-]/g, "")
      .replace(/\s+/g, "-")
      .slice(0, 60) || "export"
  );
}
