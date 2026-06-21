// One-off import-fidelity fix: Notion page references were imported as plain
// inline links ({type:"link", href:"/workspace/<id>"}) instead of native inline
// page mentions, so they render as bare hyperlinks rather than Notion-style page
// references (icon + title). Convert every inline link that points to a real
// page into a `pageMention` inline ({type:"pageMention", props:{pageId, pageIcon,
// pageTitle}}). Links to databases were already turned into databaseEmbed blocks;
// links to non-existent pages are left as-is. Idempotent.
//
//   node scripts/convert-page-links-to-mentions.cjs          (dry run)
//   node scripts/convert-page-links-to-mentions.cjs --apply  (writes)
require("dotenv").config({ path: ".env.local" });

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

let converted = 0;

// Replace inline link items that target a known page with a pageMention.
function fixInline(arr, pageMeta) {
  if (!Array.isArray(arr)) return arr;
  return arr.map((it) => {
    if (it && it.type === "link" && typeof it.href === "string") {
      const m = it.href.match(UUID_RE);
      const meta = m && pageMeta.get(m[1].toLowerCase());
      if (meta) {
        converted++;
        const text =
          Array.isArray(it.content) && it.content[0]?.text
            ? it.content[0].text
            : null;
        return {
          type: "pageMention",
          props: {
            pageId: m[1].toLowerCase(),
            pageIcon: meta.icon || "",
            pageTitle: meta.title || text || "Untitled",
          },
        };
      }
    }
    return it;
  });
}

function fixBlock(blk, pageMeta) {
  if (!blk || typeof blk !== "object") return blk;
  const next = { ...blk };
  if (Array.isArray(blk.content)) next.content = fixInline(blk.content, pageMeta);
  if (Array.isArray(blk.children))
    next.children = blk.children.map((c) => fixBlock(c, pageMeta));
  return next;
}

(async () => {
  // Map of page-id -> {title, icon} for real pages (not databases/rows).
  const pages = await getAll("workspace_pages?page_type=eq.page&select=id,title,icon");
  const pageMeta = new Map(
    pages.map((p) => [p.id.toLowerCase(), { title: p.title, icon: p.icon }]),
  );
  console.log(`target pages: ${pageMeta.size}`);

  const withContent = await getAll(
    "workspace_pages?content=not.is.null&select=id,content&order=id",
  );
  let pagesChanged = 0;
  for (const p of withContent) {
    if (!Array.isArray(p.content)) continue;
    const before = converted;
    const next = p.content.map((blk) => fixBlock(blk, pageMeta));
    if (converted === before) continue;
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
    `pages_changed=${pagesChanged} links_converted=${converted} ${APPLY ? "(APPLIED)" : "(dry run — pass --apply)"}`,
  );
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
