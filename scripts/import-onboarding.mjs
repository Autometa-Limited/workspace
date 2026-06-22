// Import the AI Labs "Onboarding" subtree from Notion into the standalone
// workspace (notion-clone DB), nested under the AI Labs Dashboard page.
//
// 13 pages: Onboarding (2-col: Basic | AI Labs) → Basic{Production, Voice Over,
// B-Roll Basics, MacOS Basics} + AI Labs{Formats{Tool Walkthrough, Listicle
// Format}, Production(blank), Voice over(blank), B Roll Guide}.
//
// Leaf content comes from scripts/onboarding-md/*.md (cleaned Notion markdown).
// Container bodies are built as pageLink blocks to their children. Images are
// re-hosted from Notion's expiring S3 URLs into the workspace-files bucket.
//
// Usage (from notion-clone/):
//   node scripts/import-onboarding.mjs            # dry-run
//   node scripts/import-onboarding.mjs --commit   # write
//
// After commit it flushes the Dashboard Liveblocks room so the new Onboarding
// link renders.

import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { marked } from "marked";
import ws from "ws";
globalThis.WebSocket ??= ws;

const ORG = "b71d9225-5ff1-4e10-88e8-95271db374fe";
const DASHBOARD_ID = "0f6d9bc8-ac1a-4c73-b746-7d69ad4abbfb";
const CREATED_BY = "12b325da-b73b-456f-ab31-d0cafb3eda6c"; // Hammad
const BUCKET = "workspace-files";

const COMMIT = process.argv.includes("--commit");

function envFrom(path) {
  const out = {};
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, "").replace(/\\n$/, "").trim();
  }
  return out;
}
const envPath = new URL("../.env.local", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const env = envFrom(envPath);
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const log = (...a) => console.log(...a);
const mdPath = (f) => new URL(`./onboarding-md/${f}`, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");

// ---- markdown → BlockNote (port of src/lib/utils/markdown-to-blocknote.ts) ----
function inlineFromTokens(tokens, carried = {}) {
  if (!tokens || !tokens.length) return [];
  const out = [];
  for (const tok of tokens) {
    switch (tok.type) {
      case "text":
        if (tok.tokens && tok.tokens.length) out.push(...inlineFromTokens(tok.tokens, carried));
        else out.push({ type: "text", text: tok.text, styles: { ...carried } });
        break;
      case "escape": out.push({ type: "text", text: tok.text, styles: { ...carried } }); break;
      case "strong": out.push(...inlineFromTokens(tok.tokens, { ...carried, bold: true })); break;
      case "em": out.push(...inlineFromTokens(tok.tokens, { ...carried, italic: true })); break;
      case "codespan": out.push({ type: "text", text: tok.text, styles: { ...carried, code: true } }); break;
      case "del": out.push(...inlineFromTokens(tok.tokens, { ...carried, strike: true })); break;
      case "link": out.push({ type: "link", href: tok.href, content: inlineFromTokens(tok.tokens, carried) }); break;
      case "br": out.push({ type: "text", text: "\n", styles: { ...carried } }); break;
      case "image":
        out.push({ type: "link", href: tok.href, content: [{ type: "text", text: tok.text || tok.href, styles: carried }] });
        break;
      case "html": out.push({ type: "text", text: tok.text, styles: { ...carried } }); break;
      default:
        if (typeof tok.raw === "string") out.push({ type: "text", text: tok.raw, styles: { ...carried } });
    }
  }
  return out;
}
function blockFromToken(token) {
  switch (token.type) {
    case "heading":
      return { type: "heading", props: { level: Math.min(3, Math.max(1, token.depth)) }, content: inlineFromTokens(token.tokens) };
    case "paragraph":
      if (token.tokens && token.tokens.length === 1 && token.tokens[0].type === "image") {
        const img = token.tokens[0];
        return { type: "image", props: { url: img.href, caption: img.text || "" } };
      }
      return { type: "paragraph", content: inlineFromTokens(token.tokens) };
    case "list": {
      const items = [];
      for (const it of token.items) {
        const isCheck = typeof it.checked === "boolean";
        const itemType = isCheck ? "checkListItem" : token.ordered ? "numberedListItem" : "bulletListItem";
        const bodyTokens = [];
        const childBlocks = [];
        for (const child of it.tokens ?? []) {
          if (child.type === "list") { const nested = blockFromToken(child); if (nested) childBlocks.push(nested); }
          else if (child.type === "text" || child.type === "paragraph") bodyTokens.push(...(child.tokens ?? [{ type: "text", text: child.text }]));
          else bodyTokens.push(child);
        }
        items.push({ type: itemType, props: isCheck ? { checked: Boolean(it.checked) } : undefined, content: inlineFromTokens(bodyTokens), children: childBlocks.length ? childBlocks : undefined });
      }
      return { type: "_flatten", children: items };
    }
    case "blockquote": {
      const inline = [];
      for (const child of token.tokens ?? []) {
        if (child.type === "paragraph") { if (inline.length) inline.push({ type: "text", text: "\n\n" }); inline.push(...inlineFromTokens(child.tokens)); }
      }
      return { type: "quote", content: inline };
    }
    case "code":
      return { type: "codeBlock", props: { language: token.lang ?? "" }, content: [{ type: "text", text: token.text, styles: {} }] };
    case "hr": return { type: "horizontalRule" };
    case "space": return null;
    case "html": return { type: "paragraph", content: [{ type: "text", text: token.text, styles: {} }] };
    default: {
      const raw = token.raw;
      if (typeof raw === "string" && raw.trim().length) return { type: "paragraph", content: [{ type: "text", text: raw, styles: {} }] };
      return null;
    }
  }
}
function markdownToBlockNote(md) {
  if (!md.trim()) return [];
  const tokens = marked.lexer(md);
  const blocks = [];
  for (const tok of tokens) {
    const b = blockFromToken(tok);
    if (!b) continue;
    if (b.type === "_flatten" && b.children) blocks.push(...b.children);
    else blocks.push(b);
  }
  return blocks;
}
// every block needs a stable id (matches what the editor stores)
function addIds(blocks) {
  for (const b of blocks) {
    b.id = randomUUID();
    if (!b.props) b.props = {};
    if (b.children && b.children.length) addIds(b.children);
    else if (b.children) delete b.children;
  }
  return blocks;
}
const pageLink = (pageId) => ({ id: randomUUID(), type: "pageLink", props: { pageId }, children: [] });
const column = (children) => ({ id: randomUUID(), type: "column", props: { width: 1 }, children });
const columnList = (cols) => ({ id: randomUUID(), type: "columnList", props: {}, children: cols });

// ---- image re-host (Notion S3 → workspace-files bucket) ----
async function rehostImages(blocks, keyPrefix) {
  let n = 0;
  async function walk(arr) {
    for (const b of arr) {
      if (b.type === "image" && typeof b.props?.url === "string" && b.props.url.includes("prod-files-secure")) {
        n++;
        const srcUrl = b.props.url;
        const path = `onboarding/${keyPrefix}-${n}.png`;
        if (COMMIT) {
          const res = await fetch(srcUrl);
          if (!res.ok) { log(`    ! image ${n} fetch failed (${res.status}) — leaving Notion URL (will expire)`); continue; }
          const buf = Buffer.from(await res.arrayBuffer());
          const { error } = await db.storage.from(BUCKET).upload(path, buf, { contentType: "image/png", upsert: true });
          if (error) { log(`    ! image ${n} upload failed: ${error.message}`); continue; }
          const { data } = db.storage.from(BUCKET).getPublicUrl(path);
          b.props.url = data.publicUrl;
          log(`    ✓ image ${n} re-hosted → ${path}`);
        } else {
          log(`    (dry) would re-host image ${n} → ${path}`);
          b.props.url = `<<rehosted:${path}>>`;
        }
      }
      if (b.children && b.children.length) await walk(b.children);
    }
  }
  await walk(blocks);
  return n;
}

// ---- the tree (parents before children) ----
// key, title, parentKey (null = under Dashboard), md (leaf) | container | blank
const NODES = [
  { key: "onboarding", title: "Onboarding", parent: null, container: true },
  { key: "basic", title: "Basic", parent: "onboarding", container: true },
  { key: "production-basic", title: "Production", parent: "basic", md: "production-basic.md" },
  { key: "voice-over", title: "Voice Over", parent: "basic", md: "voice-over.md" },
  { key: "broll-basics", title: "B-Roll Basics", parent: "basic", md: "broll-basics.md" },
  { key: "macos-basics", title: "MacOS Basics", parent: "basic", md: "macos-basics.md" },
  { key: "ailabs", title: "AI Labs", parent: "onboarding", container: true },
  { key: "formats", title: "Formats", parent: "ailabs", container: true },
  { key: "tool-walkthrough", title: "Tool Walkthrough", parent: "formats", md: "tool-walkthrough.md" },
  { key: "listicle", title: "Listicle Format", parent: "formats", md: "listicle.md" },
  { key: "production-ailabs", title: "Production", parent: "ailabs", blank: true },
  { key: "voiceover-ailabs", title: "Voice over", parent: "ailabs", blank: true },
  { key: "broll-guide", title: "B Roll Guide", parent: "ailabs", md: "broll-guide.md" },
];
// container body child order (keys)
const CONTAINER_CHILDREN = {
  onboarding: ["basic", "ailabs"], // special: rendered as 2 columns
  basic: ["production-basic", "voice-over", "broll-basics", "macos-basics"],
  ailabs: ["formats", "production-ailabs", "voiceover-ailabs", "broll-guide"],
  formats: ["tool-walkthrough", "listicle"],
};

async function main() {
  log(`MODE: ${COMMIT ? "COMMIT" : "DRY-RUN"}  → under Dashboard ${DASHBOARD_ID}`);
  const id = new Map(); // key → new page id

  // build leaf content first (so dry-run can report block counts)
  const content = new Map();
  for (const node of NODES) {
    if (node.md) {
      const blocks = addIds(markdownToBlockNote(readFileSync(mdPath(node.md), "utf8")));
      const imgs = await rehostImages(blocks, node.key);
      content.set(node.key, blocks);
      log(`  ${node.title.padEnd(18)} ${blocks.length} blocks${imgs ? `, ${imgs} image(s)` : ""}`);
    } else {
      content.set(node.key, []); // container/blank — body set later
      log(`  ${node.title.padEnd(18)} ${node.container ? "[container]" : "[blank]"}`);
    }
  }

  if (!COMMIT) { log("\nDRY-RUN only. Re-run with --commit to write."); return; }

  // sibling positions
  const posCounter = new Map();
  const nextPos = (parentKey) => { const k = parentKey ?? "_root"; const v = posCounter.get(k) ?? 0; posCounter.set(k, v + 1); return v; };

  // 1) insert all pages parents-first
  for (const node of NODES) {
    const newId = randomUUID();
    id.set(node.key, newId);
    const parentId = node.parent ? id.get(node.parent) : DASHBOARD_ID;
    const { error } = await db.from("workspace_pages").insert({
      id: newId, org_id: ORG, parent_id: parentId, teamspace_id: null,
      page_type: "page", title: node.title, content: content.get(node.key),
      content_after: null, position: nextPos(node.parent), created_by: CREATED_BY,
    });
    if (error) throw new Error(`insert ${node.title}: ${error.message}`);
  }
  log(`  inserted ${NODES.length} pages`);

  // 2) container bodies (pageLinks / columns) — now that child ids exist
  for (const [parentKey, kids] of Object.entries(CONTAINER_CHILDREN)) {
    let body;
    if (parentKey === "onboarding") {
      body = [columnList([column([pageLink(id.get("basic"))]), column([pageLink(id.get("ailabs"))])])];
    } else {
      body = kids.map((k) => pageLink(id.get(k)));
    }
    const { error } = await db.from("workspace_pages").update({ content: body }).eq("id", id.get(parentKey));
    if (error) throw new Error(`body ${parentKey}: ${error.message}`);
  }
  log("  container bodies set");

  // 3) patch Dashboard col-1: add Onboarding pageLink after Ideology
  const { data: dash, error: de } = await db.from("workspace_pages").select("content").eq("id", DASHBOARD_ID).single();
  if (de) throw new Error(`dashboard read: ${de.message}`);
  const dashContent = dash.content;
  const cl = dashContent.find((b) => b.type === "columnList");
  if (cl && cl.children && cl.children[0]) {
    cl.children[0].children.push(pageLink(id.get("onboarding")));
    const { error } = await db.from("workspace_pages").update({ content: dashContent }).eq("id", DASHBOARD_ID);
    if (error) throw new Error(`dashboard patch: ${error.message}`);
    log("  Dashboard col-1 patched with Onboarding link");
  } else {
    log("  ! Dashboard columnList not found — skipped link patch");
  }

  // 4) flush Dashboard Liveblocks room so the new link renders
  try {
    const m = readFileSync(envPath, "utf8").match(/^LIVEBLOCKS_SECRET_KEY=(.+)$/m);
    const secret = m && m[1].trim().replace(/^["']|["']$/g, "");
    if (secret) {
      const { Liveblocks } = await import("@liveblocks/node");
      const lb = new Liveblocks({ secret });
      for (const room of [`workspace-${DASHBOARD_ID}`, `workspace-${DASHBOARD_ID}-after`]) {
        try { await lb.deleteRoom(room); log(`  flushed room ${room}`); }
        catch (e) { if (!/not.found|404/i.test(e?.message || "")) log(`  room ${room}: ${e?.message}`); }
      }
    }
  } catch (e) { log(`  room flush skipped: ${e?.message}`); }

  log("\nDONE. Onboarding subtree imported. Reload the Dashboard.");
  log("New page ids:");
  for (const [k, v] of id) log(`  ${k}: ${v}`);
}

main().catch((e) => { console.error("FAILED:", e.message); process.exit(1); });
