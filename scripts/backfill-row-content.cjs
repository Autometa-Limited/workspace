// One-off data fix: Notion import (via MCP) wrote database_row page bodies into
// workspace_pages.content as minimal BlockNote blocks with no id / props /
// children. With WORKSPACE_READ_PAGE_BLOCKS off, that content is read back
// verbatim, so the editor can't load it and the row renders blank. This
// normalizes every block to a valid BlockNote block. Mirrors normalizeBlock in
// src/app/api/mcp/tools/workspace.ts. Idempotent: only rows with a block
// missing `id` are rewritten.
//
//   node scripts/backfill-row-content.cjs          (dry run — counts only)
//   node scripts/backfill-row-content.cjs --apply  (writes the fix)
require("dotenv").config({ path: ".env.local" });
const { randomUUID } = require("node:crypto");

const BASE = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1`;
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const H = { apikey: KEY, Authorization: `Bearer ${KEY}` };
const APPLY = process.argv.includes("--apply");

function normalizeBlock(raw) {
  const b = raw && typeof raw === "object" ? raw : {};
  const type = typeof b.type === "string" ? b.type : "paragraph";
  const props = {
    textColor: "default",
    backgroundColor: "default",
    textAlignment: "left",
    ...(b.props && typeof b.props === "object" ? b.props : {}),
  };
  if (type === "heading" && props.level == null) props.level = 1;
  if (type === "checkListItem" && props.checked == null) props.checked = false;
  let content;
  if (Array.isArray(b.content)) content = b.content;
  else if (typeof b.content === "string")
    content = b.content ? [{ type: "text", text: b.content, styles: {} }] : [];
  else content = [];
  const children = Array.isArray(b.children) ? b.children.map(normalizeBlock) : [];
  return {
    id: typeof b.id === "string" && b.id ? b.id : randomUUID(),
    type,
    props,
    content,
    children,
  };
}

const malformed = (content) =>
  Array.isArray(content) &&
  content.length > 0 &&
  content.some((b) => !b || typeof b !== "object" || typeof b.id !== "string");

(async () => {
  let offset = 0;
  const PAGE = 200;
  let scanned = 0;
  let fixed = 0;
  for (;;) {
    const res = await fetch(
      `${BASE}/workspace_pages?page_type=eq.database_row&content=not.is.null&select=id,content&order=id&limit=${PAGE}&offset=${offset}`,
      { headers: H },
    );
    const rows = await res.json();
    if (!Array.isArray(rows) || rows.length === 0) break;
    scanned += rows.length;
    for (const r of rows) {
      if (!malformed(r.content)) continue;
      fixed++;
      if (APPLY) {
        const body = JSON.stringify({ content: r.content.map(normalizeBlock) });
        const up = await fetch(`${BASE}/workspace_pages?id=eq.${r.id}`, {
          method: "PATCH",
          headers: { ...H, "Content-Type": "application/json", Prefer: "return=minimal" },
          body,
        });
        if (!up.ok) console.error(`  ! ${r.id}: ${up.status} ${await up.text()}`);
      }
    }
    offset += PAGE;
  }
  console.log(
    `scanned=${scanned} malformed=${fixed} ${APPLY ? "(FIXED)" : "(dry run — pass --apply to write)"}`,
  );
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
