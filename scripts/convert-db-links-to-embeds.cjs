// One-off import-fidelity fix: Notion "linked database view" embeds were imported
// as plain inline links to the database page instead of inline database embeds.
// Where a block's sole content is a link to a page_type='database', convert that
// block into a BlockNote `databaseEmbed` block (props.databaseId = the database
// page id — the shape the app already uses). Links to regular pages are left
// alone. Idempotent.
//
//   node scripts/convert-db-links-to-embeds.cjs          (dry run)
//   node scripts/convert-db-links-to-embeds.cjs --apply  (writes)
require("dotenv").config({ path: ".env.local" });
const { randomUUID } = require("node:crypto");

const BASE = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1`;
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const H = { apikey: KEY, Authorization: `Bearer ${KEY}` };
const APPLY = process.argv.includes("--apply");
const UUID_RE = /\/workspace\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i;

async function getAll(path) {
  const out = [];
  for (let offset = 0; ; offset += 1000) {
    const r = await fetch(`${BASE}/${path}&limit=1000&offset=${offset}`, { headers: H });
    const rows = await r.json();
    if (!Array.isArray(rows) || rows.length === 0) break;
    out.push(...rows);
    if (rows.length < 1000) break;
  }
  return out;
}

// A block we can convert: its content is exactly one inline link to a database.
function dbLinkTarget(block, dbIds) {
  if (!block || typeof block !== "object" || !Array.isArray(block.content)) return null;
  if (block.content.length !== 1) return null;
  const inline = block.content[0];
  if (!inline || inline.type !== "link" || typeof inline.href !== "string") return null;
  const m = inline.href.match(UUID_RE);
  if (!m) return null;
  const id = m[1].toLowerCase();
  return dbIds.has(id) ? id : null;
}

(async () => {
  const dbPages = await getAll("workspace_pages?page_type=eq.database&select=id");
  const dbIds = new Set(dbPages.map((d) => d.id.toLowerCase()));
  console.log(`database pages: ${dbIds.size}`);

  const pages = await getAll(
    "workspace_pages?content=not.is.null&select=id,content&order=id",
  );
  let pagesChanged = 0;
  let blocksConverted = 0;
  for (const p of pages) {
    if (!Array.isArray(p.content)) continue;
    let changed = false;
    const next = p.content.map((blk) => {
      const dbId = dbLinkTarget(blk, dbIds);
      if (!dbId) return blk;
      changed = true;
      blocksConverted++;
      return {
        id: typeof blk.id === "string" && blk.id ? blk.id : randomUUID(),
        type: "databaseEmbed",
        props: { databaseId: dbId },
        content: [],
        children: [],
      };
    });
    if (!changed) continue;
    pagesChanged++;
    if (APPLY) {
      const up = await fetch(`${BASE}/workspace_pages?id=eq.${p.id}`, {
        method: "PATCH",
        headers: { ...H, "Content-Type": "application/json", Prefer: "return=minimal" },
        body: JSON.stringify({ content: next }),
      });
      if (!up.ok) console.error(`  ! ${p.id}: ${up.status} ${await up.text()}`);
    }
  }
  console.log(
    `pages_changed=${pagesChanged} blocks_converted=${blocksConverted} ${APPLY ? "(APPLIED)" : "(dry run — pass --apply)"}`,
  );
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
