// Migrate AI Labs "Production" teamspace from the OKR system (StandupOKR DB)
// into the standalone workspace (notion-clone DB), teamspace 70820749.
//
// Trigger-aware: we insert ONLY workspace_pages (with content). DB triggers
// auto-create workspace_databases, database_rows and workspace_blocks. We then
// insert the non-derived tables explicitly: database_properties,
// database_views, database_row_values, workspace_templates, block_comments.
//
// Unified tree pass: collects the whole Production subtree (regular pages +
// databases + database_rows), inserts pages parents-first with a global id-map,
// then schema/values/templates/comments. Comments anchor block_id by matching
// per-page block order (source vs trigger-created target).
//
// Usage (from notion-clone/):
//   node scripts/migrate-ailabs-production.mjs --all                  # dry-run
//   node scripts/migrate-ailabs-production.mjs --all --commit
//   node scripts/migrate-ailabs-production.mjs --all --wipe-target --commit
//
// Creds: SOURCE from ../okr-test/v2okr/.env.local, TARGET from ./.env.local.

import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import ws from "ws";
globalThis.WebSocket ??= ws; // Node 20 has no global WebSocket

const SRC_ORG = "8d716031-6773-493f-b8a8-f47baab1ef1c";
const TGT_ORG = "b71d9225-5ff1-4e10-88e8-95271db374fe";
// Default = Production; override via SRC_TS / TGT_TS env for other teamspaces (BD).
const SRC_TEAMSPACE = process.env.SRC_TS || "825ccbc6-15eb-4c0e-bd3e-030e4f21d70b";
const TGT_TEAMSPACE = process.env.TGT_TS || "70820749-12e8-4e1e-b1c3-ef10470373b1";

const args = process.argv.slice(2);
const has = (f) => args.includes(f);
const COMMIT = has("--commit");
const WIPE = has("--wipe-target");

function envFrom(path) {
  const out = {};
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, "").replace(/\\n$/, "").trim();
  }
  return out;
}
const tgtEnv = envFrom(new URL("../.env.local", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const srcEnv = envFrom("C:/Developer/okr-test/v2okr/.env.local");
const src = createClient(srcEnv.NEXT_PUBLIC_SUPABASE_URL, srcEnv.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const tgt = createClient(tgtEnv.NEXT_PUBLIC_SUPABASE_URL, tgtEnv.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const log = (...a) => console.log(...a);

async function selAll(client, table, build) {
  const out = [];
  let from = 0;
  for (;;) {
    const { data, error } = await build(client.from(table)).range(from, from + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...data);
    if (data.length < 1000) break;
    from += 1000;
  }
  return out;
}
const person = (map, id) => {
  const v = map.get(id);
  return typeof v === "string" && !v.startsWith("(") ? v : null;
};

async function buildPeopleMap() {
  const srcP = await selAll(src, "people", (q) => q.select("id,name,email").eq("org_id", SRC_ORG));
  const tgtP = await selAll(tgt, "people", (q) => q.select("id,name,email").eq("org_id", TGT_ORG));
  const byEmail = new Map(tgtP.map((p) => [(p.email || "").toLowerCase(), p.id]));
  const map = new Map();
  for (const p of srcP) {
    let tid = byEmail.get((p.email || "").toLowerCase());
    if (!tid) {
      if (COMMIT) {
        const { data, error } = await tgt.from("people")
          .insert({ org_id: TGT_ORG, name: p.name, email: p.email, role: "member", is_active: true })
          .select("id").single();
        if (error) throw new Error(`create person ${p.email}: ${error.message}`);
        tid = data.id;
      } else tid = `(would-create:${p.email})`;
    }
    map.set(p.id, tid);
  }
  return map;
}
function remapPeople(value, peopleMap) {
  if (value == null) return value;
  let s = JSON.stringify(value);
  for (const [a, b] of peopleMap) if (typeof b === "string" && !b.startsWith("(")) s = s.split(a).join(b);
  return JSON.parse(s);
}
// Remap page/database ids embedded in block content: databaseEmbed.databaseId,
// pageMention.pageId, and link hrefs (/workspace/page/<uuid> or slug-<hex32>).
// String-replaces both dashed and dashless forms of every src->tgt id.
function remapRefs(value, idMap) {
  if (value == null) return value;
  let s = JSON.stringify(value);
  for (const [srcId, tgtId] of idMap) {
    if (s.includes(srcId)) s = s.split(srcId).join(tgtId);
    const srcBare = srcId.replace(/-/g, "");
    if (s.includes(srcBare)) s = s.split(srcBare).join(tgtId.replace(/-/g, ""));
  }
  return JSON.parse(s);
}

async function main() {
  log(`MODE: ${COMMIT ? "COMMIT" : "DRY-RUN"}  ->  teamspace ${TGT_TEAMSPACE}`);

  // ---- collect Production subtree (regular pages + databases + rows) ----
  let subtree = await selAll(src, "workspace_pages", (q) =>
    q.select("id,parent_id,teamspace_id,page_type,title,icon,content,content_after,position,created_by")
      .eq("org_id", SRC_ORG).eq("teamspace_id", SRC_TEAMSPACE));
  const byId = new Map(subtree.map((p) => [p.id, p]));
  for (;;) {
    const ids = [...byId.keys()];
    let added = 0;
    for (let i = 0; i < ids.length; i += 200) {
      const kids = await selAll(src, "workspace_pages", (q) =>
        q.select("id,parent_id,teamspace_id,page_type,title,icon,content,content_after,position,created_by")
          .in("parent_id", ids.slice(i, i + 200)));
      for (const k of kids) if (!byId.has(k.id)) { byId.set(k.id, k); added++; }
    }
    if (!added) break;
  }
  const pages = [...byId.values()];
  const dbPages = pages.filter((p) => p.page_type === "database");
  const rowPages = pages.filter((p) => p.page_type === "database_row");
  log(`Subtree: ${pages.length} pages (db=${dbPages.length}, rows=${rowPages.length}, regular=${pages.length - dbPages.length - rowPages.length})`);

  // counts (dry-run reporting)
  const dbIds = dbPages.map((p) => p.id);
  const props = dbIds.length ? await selAll(src, "database_properties", (q) => q.select("*").in("database_id", dbIds)) : [];
  const views = dbIds.length ? await selAll(src, "database_views", (q) => q.select("*").in("database_id", dbIds)) : [];
  const templates = dbIds.length ? await selAll(src, "workspace_templates", (q) => q.select("*").in("database_id", dbIds)) : [];
  const rowIds = rowPages.map((p) => p.id);
  let rowValues = [];
  for (let i = 0; i < rowIds.length; i += 200)
    rowValues.push(...await selAll(src, "database_row_values", (q) => q.select("*").in("row_id", rowIds.slice(i, i + 200))));
  let comments = [];
  const allPageIds = pages.map((p) => p.id);
  for (let i = 0; i < allPageIds.length; i += 200)
    comments.push(...await selAll(src, "block_comments", (q) => q.select("*").in("page_id", allPageIds.slice(i, i + 200))));
  log(`  props=${props.length} views=${views.length} rowValues=${rowValues.length} templates=${templates.length} comments=${comments.length}`);

  const peopleMap = await buildPeopleMap();

  // Preserve real authorship: any comment author_id not already mapped (guest /
  // cross-org notion users) is fetched from source `people` and recreated in
  // the target org by email — so when that real user later joins, email matches
  // and the author resolves to them. Only genuinely orphan ids (no source row)
  // fall back to a single "Unknown (imported)" placeholder.
  const targetPeople = await selAll(tgt, "people", (q) => q.select("id,email").eq("org_id", TGT_ORG));
  const tgtByEmail = new Map(targetPeople.map((p) => [(p.email || "").toLowerCase(), p.id]));
  const missingAuthorIds = [...new Set(comments.map((c) => c.author_id).filter(Boolean))]
    .filter((id) => !peopleMap.has(id));
  if (missingAuthorIds.length) {
    const fetched = [];
    for (let i = 0; i < missingAuthorIds.length; i += 200) {
      const { data } = await src.from("people").select("id,name,email").in("id", missingAuthorIds.slice(i, i + 200));
      fetched.push(...(data || []));
    }
    for (const p of fetched) {
      const email = (p.email || "").toLowerCase();
      let tid = email ? tgtByEmail.get(email) : null;
      if (!tid) {
        const insEmail = p.email || `imported-${p.id.slice(0, 8)}@guest.notion.local`;
        if (COMMIT) {
          const { data, error } = await tgt.from("people")
            .insert({ org_id: TGT_ORG, name: p.name || "Unknown", email: insEmail, role: "member", is_active: true })
            .select("id").single();
          if (error) throw new Error(`create author ${insEmail}: ${error.message}`);
          tid = data.id;
        } else tid = `(would-create:${insEmail})`;
        tgtByEmail.set(insEmail.toLowerCase(), tid);
        log(`  + comment-author ${p.name || "Unknown"} <${insEmail}>`);
      }
      peopleMap.set(p.id, tid);
    }
  }
  // Lazy single placeholder for author_ids that don't even resolve to a source row.
  let _placeholderId = null;
  const getPlaceholder = async () => {
    if (_placeholderId) return _placeholderId;
    const existing = tgtByEmail.get("unknown-imported@guest.notion.local");
    if (existing) return (_placeholderId = existing);
    if (!COMMIT) return (_placeholderId = "(would-create:unknown-imported)");
    const { data, error } = await tgt.from("people")
      .insert({ org_id: TGT_ORG, name: "Unknown (imported)", email: "unknown-imported@guest.notion.local", role: "member", is_active: true })
      .select("id").single();
    if (error) throw new Error(`placeholder author: ${error.message}`);
    tgtByEmail.set("unknown-imported@guest.notion.local", data.id);
    return (_placeholderId = data.id);
  };

  if (!COMMIT) { log("\nDRY-RUN only. Re-run with --commit (and --wipe-target) to write."); return; }

  if (WIPE) {
    log("WIPE target teamspace (cascades)…");
    const { error } = await tgt.from("workspace_pages").delete().eq("org_id", TGT_ORG).eq("teamspace_id", TGT_TEAMSPACE);
    if (error) throw new Error(`wipe: ${error.message}`);
  }

  // ---- id maps ----
  const idMap = new Map(pages.map((p) => [p.id, randomUUID()]));
  const propMap = new Map(props.map((p) => [p.id, randomUUID()]));

  // ---- insert pages parents-first (depth order) ----
  const depth = (p) => { let d = 0, cur = p; const seen = new Set(); while (cur.parent_id && byId.has(cur.parent_id) && !seen.has(cur.id)) { seen.add(cur.id); cur = byId.get(cur.parent_id); d++; } return d; };
  const ordered = [...pages].sort((a, b) => depth(a) - depth(b));
  let n = 0;
  for (const p of ordered) {
    const parentNew = p.parent_id && idMap.has(p.parent_id) ? idMap.get(p.parent_id) : null;
    const { error } = await tgt.from("workspace_pages").insert({
      id: idMap.get(p.id), org_id: TGT_ORG,
      teamspace_id: parentNew ? null : TGT_TEAMSPACE, // top-level under teamspace; nested inherit
      parent_id: parentNew, page_type: p.page_type, title: p.title, icon: p.icon,
      content: remapRefs(p.content ?? [], idMap),
      content_after: remapRefs(p.content_after ?? null, idMap),
      position: p.position ?? 1000, created_by: person(peopleMap, p.created_by),
    });
    if (error) throw new Error(`page ${p.id} (${p.title}): ${error.message}`);
    if (++n % 100 === 0) log(`  pages ${n}/${ordered.length}`);
  }
  log(`  pages inserted: ${ordered.length}`);

  // ---- per-database: props + views (lookup trigger-made workspace_databases) ----
  for (const db of dbPages) {
    const newPid = idMap.get(db.id);
    const { data: wd, error: e0 } = await tgt.from("workspace_databases").select("id").eq("page_id", newPid).single();
    if (e0) throw new Error(`wd lookup ${db.title}: ${e0.message}`);
    const dp = props.filter((x) => x.database_id === db.id);
    if (dp.length) {
      const { error } = await tgt.from("database_properties").insert(dp.map((p) => ({
        id: propMap.get(p.id), database_id: newPid, workspace_database_id: wd.id,
        name: p.name, type: p.type, options: p.options ?? {}, position: p.position ?? 0,
      })));
      if (error) throw new Error(`props ${db.title}: ${error.message}`);
    }
    const dv = views.filter((x) => x.database_id === db.id);
    if (dv.length) {
      const { error } = await tgt.from("database_views").insert(dv.map((v) => ({
        id: randomUUID(), database_id: newPid, workspace_database_id: wd.id,
        name: v.name, type: v.type, config: v.config ?? {}, position: v.position ?? 0,
      })));
      if (error) throw new Error(`views ${db.title}: ${error.message}`);
    }
  }
  log("  properties + views done");

  // ---- row values (remap row_id, property_id, person values) ----
  const personProp = new Set(props.filter((p) => p.type === "person").map((p) => p.id));
  const rvPayload = rowValues
    .filter((rv) => idMap.has(rv.row_id) && propMap.has(rv.property_id))
    .map((rv) => ({ id: randomUUID(), row_id: idMap.get(rv.row_id), property_id: propMap.get(rv.property_id),
      value: personProp.has(rv.property_id) ? remapPeople(rv.value, peopleMap) : rv.value }));
  for (let i = 0; i < rvPayload.length; i += 500) {
    const { error } = await tgt.from("database_row_values").insert(rvPayload.slice(i, i + 500));
    if (error) throw new Error(`row values: ${error.message}`);
  }
  log(`  row values: ${rvPayload.length}`);

  // ---- backfill database_rows.properties (canonical read source) ----
  // getDatabaseRows builds the cell-values map from database_rows.properties
  // (jsonb), NOT database_row_values. The insert trigger leaves properties={},
  // so mirror the values we just wrote or every cell shows "No value".
  const propsByRow = new Map();
  for (const rv of rvPayload) {
    if (!propsByRow.has(rv.row_id)) propsByRow.set(rv.row_id, {});
    propsByRow.get(rv.row_id)[rv.property_id] = rv.value;
  }
  let pb = 0;
  for (const [rowId, p] of propsByRow) {
    const { error } = await tgt.from("database_rows").update({ properties: p }).eq("id", rowId);
    if (error) throw new Error(`row props backfill: ${error.message}`);
    pb++;
  }
  log(`  row properties backfilled: ${pb}`);

  // ---- templates ----
  if (templates.length) {
    const { error } = await tgt.from("workspace_templates").insert(templates.map((t) => {
      const dp = {};
      for (const [k, v] of Object.entries(t.default_properties || {})) dp[propMap.get(k) || k] = v;
      return { id: randomUUID(), org_id: TGT_ORG, database_id: idMap.get(t.database_id), name: t.name, icon: t.icon,
        content: remapRefs(t.content ?? [], idMap), default_properties: dp,
        child_pages: remapRefs(t.child_pages ?? [], idMap), is_default: t.is_default ?? false };
    }));
    if (error) throw new Error(`templates: ${error.message}`);
  }
  log(`  templates: ${templates.length}`);

  // ---- comments (block_id mapped by per-page block order) ----
  const typeById = new Map(pages.map((p) => [p.id, p.page_type]));
  let cdone = 0;
  const byPage = new Map();
  for (const c of comments) { if (!byPage.has(c.page_id)) byPage.set(c.page_id, []); byPage.get(c.page_id).push(c); }
  for (const [srcPid, list] of byPage) {
    const tgtPid = idMap.get(srcPid);
    if (!tgtPid) continue;
    const isRow = typeById.get(srcPid) === "database_row";
    const sB = await selAll(src, "workspace_blocks", (q) => (isRow ? q.select("id,position").eq("row_id", srcPid) : q.select("id,position").eq("page_id", srcPid)).order("position"));
    const tB = await selAll(tgt, "workspace_blocks", (q) => (isRow ? q.select("id,position").eq("row_id", tgtPid) : q.select("id,position").eq("page_id", tgtPid)).order("position"));
    const bMap = new Map();
    for (let i = 0; i < sB.length && i < tB.length; i++) bMap.set(sB[i].id, tB[i].id);
    const cidMap = new Map();
    const ord = [...list.filter((c) => !c.parent_comment_id), ...list.filter((c) => c.parent_comment_id)];
    for (const c of ord) {
      const tb = c.block_id ? bMap.get(c.block_id) ?? null : null;
      const { data, error } = await tgt.from("block_comments").insert({
        id: randomUUID(), org_id: TGT_ORG, page_id: tgtPid, block_id: tb,
        start_offset: tb ? c.start_offset : null, end_offset: tb ? c.end_offset : null,
        author_id: person(peopleMap, c.author_id) ?? (await getPlaceholder()), content: c.content, quoted_text: c.quoted_text,
        parent_comment_id: c.parent_comment_id ? cidMap.get(c.parent_comment_id) ?? null : null,
        resolved: c.resolved ?? false,
      }).select("id").single();
      if (error) throw new Error(`comment: ${error.message}`);
      cidMap.set(c.id, data.id);
      if (++cdone % 200 === 0) log(`  comments ${cdone}/${comments.length}`);
    }
  }
  log(`  comments: ${cdone}`);
  log("DONE (committed).");
}

main().catch((e) => { console.error("FAILED:", e.message); process.exit(1); });
