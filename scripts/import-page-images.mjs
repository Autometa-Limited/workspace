// Re-import a workspace page's body from its (cleaned) Notion markdown,
// re-hosting any Notion S3 images into the workspace-files bucket, and
// REPLACE the existing page content. Use ONLY for guide/doc pages that
// have 0 comments (replacing content would orphan comment anchors).
//
// Manifest-driven so it scales: add { wsPageId, mdFile, keyPrefix } entries.
//
// Usage (from notion-clone/):
//   node scripts/import-page-images.mjs            # dry-run
//   node scripts/import-page-images.mjs --commit   # write + flush rooms

import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { marked } from "marked";
import ws from "ws";
globalThis.WebSocket ??= ws;

const ORG = "b71d9225-5ff1-4e10-88e8-95271db374fe";
const BUCKET = "workspace-files";
const COMMIT = process.argv.includes("--commit");

// ---- MANIFEST: pages to (re)import. Append as more pages are crawled. ----
const MANIFEST = [
  // { wsPageId: "66c19919-258d-4547-9f66-d2a3265ef4f7", mdFile: "visuals.md", keyPrefix: "visuals" }, // done
  // { wsPageId: "946ffab9-3fb0-4e50-be60-a8a8567ebd0b", mdFile: "things-to-keep-in-mind.md", keyPrefix: "things-to-keep-in-mind" }, // done
  { wsPageId: "b9fce09d-6685-403c-9060-9bd40bd00c8d", mdFile: "rough-ideas.md", keyPrefix: "rough-ideas" },
];

// APPEND mode: pages whose body has child-page links / existing content we must
// NOT replace — just re-host the Notion image and APPEND an image block, keeping
// every existing block (and its order) intact.
const APPEND_IMAGES = [
  { wsPageId: "af9bfb34-b2a8-4480-8170-8e9f1c980424", keyPrefix: "rules", caption: "Repetition example",
    imageUrl: "https://prod-files-secure.s3.us-west-2.amazonaws.com/7d39afa1-cc70-81b8-81fa-0003512892ea/f5b9b9c6-c99b-4f16-91bd-fa01ce15d962/image.png?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Content-Sha256=UNSIGNED-PAYLOAD&X-Amz-Credential=ASIAZI2LB466XRQYWY4U%2F20260622%2Fus-west-2%2Fs3%2Faws4_request&X-Amz-Date=20260622T162555Z&X-Amz-Expires=3600&X-Amz-Security-Token=IQoJb3JpZ2luX2VjED8aCXVzLXdlc3QtMiJGMEQCIHYZdPUphbJQLDUXaGhNGbIFJI9Ev010h96Y51Hax2MAAiBUmnm1uJ8N5G2I5qPloHYSwm1LlyFqc0HLOfXZmYGPJir%2FAwgIEAAaDDYzNzQyMzE4MzgwNSIM8x3ju%2BdbIC%2Bn3dSGKtwDuxBaiQr12DpJK0sFkI4mL6%2B8asnsYlO%2F4ccsrgSEDfDBmBCIkZSzVy1FdQOOEyIJrOs2EFHd%2FLNv1QOY4Urb2OomwEfgNFHL9J7mGNZOk3nT5BDIoMrd%2B3bD5ToZqzcXY3BPX1wogC8Md8T9sR0SBSzWSp9UCYX%2F4DDOQYWbyKU896UpHfByzgDbfTEbWs2DiK2ECL4eCjta7umylxbv2qDnAS0DTJRLU4TV1AnhcQyPG%2BLZ%2FeQwcohD4ctVdVf3H9x2uWm5MH33e7IcPiJSuxTvyLJNI8GAPW7PW%2FHNgjkfhxM76P4kqcQug3POUnjXjmIv6CBXHOped5YIGJrUbvOfKsew%2FoSiC9cp0a8FFIjIxW4IXogB0xdyNL%2B1GMWGQuU4aWi4fJKqIv35dvq2yweT4dHSFjl8rzuIRhuKAbkDeaRInUt7lcTZ0fmfbceNPyKoZgVijkHG9qi2TtdwmqhRQ048FJBmfsNdk5CVLk%2F%2FXJP6Mf%2BdfRwJr5%2Foe5L8FmXhTZHb1rgJ8vaHbfDgyooPoy082LDwW898D00W%2FOioM9pAGcQSnWbmtvLSKu9ENYWl7Rfu4v%2BOOGvppCJ2sOCv%2FTwBOFipgbMfs614eAdEEJezuw2yWYHs0z4w6Jzl0QY6pgGw5HLCu1krxP8wzUhNiAh8RUCzPXtBFBYsrIF4Jhh94%2F%2FDaXTyOUIgrefcSoSvnuyYa0xLb4K5hR%2BXif2p1FZVCSYSn%2FjY%2BkTsu9D0OliJkunshbpTABUY4Xv9oaN%2F%2BD15N2P4S3T5zob%2FXQEHzWrBetkH7N8hnuzQxNX2izvyqRt90BSPh3tG%2B9h6qRsBrmfHSiWmTEdStMexp4alZEpUXNz4Pxif&X-Amz-Signature=5facefe34b989009dcd3000b29168526ea1a64f66347653963051bd562129eb5&X-Amz-SignedHeaders=host&x-amz-checksum-mode=ENABLED&x-id=GetObject" },
  { wsPageId: "e6da7bb4-4356-4dc9-96c0-8f6d63bc89a4", keyPrefix: "ideology", caption: "Thumbnail use-case example",
    imageUrl: "https://prod-files-secure.s3.us-west-2.amazonaws.com/7d39afa1-cc70-81b8-81fa-0003512892ea/4ef0f31c-721e-4a2d-9207-c582e1a700cf/image.png?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Content-Sha256=UNSIGNED-PAYLOAD&X-Amz-Credential=ASIAZI2LB466Y27DMBUN%2F20260622%2Fus-west-2%2Fs3%2Faws4_request&X-Amz-Date=20260622T151933Z&X-Amz-Expires=3600&X-Amz-Security-Token=IQoJb3JpZ2luX2VjED8aCXVzLXdlc3QtMiJHMEUCIQCjUfYq4%2FrrT5KtetkFkYMwS12DwXa59gmfvrCwbsociQIgQeewkKfyYUm1W6nonnsyrC6ZDWBMw0Z4Z2OjzkkE6M0q%2FwMICBAAGgw2Mzc0MjMxODM4MDUiDETangPwXOS4c2uxgircA6Bvriij%2BJKvqNRa%2BSLaeVOcqdZTcShRbanEWAqwIJZvOtHFnBTsfn6JoqDut7BvRgDreplgOtXs6eojYg4tzb%2FqisMRJiGtfYdRrkbZTc%2FT5FmEbFQxNxICbprR93HVtZLLRd16X52adtv8BmlKrgRJ%2BfEZA3CVsl6Gahjw0fPfyyqb7qnWwbETRa0AKtG%2FPQqyRFsRbr8cGoOgHflggKjInfg9mjRSLYD9cJFD%2F5YdHOZmo6VseDnAdlxCXMHP4xo30qXJs2v7RNrmtc7ri9Zr1gKBJRizWasbLHIlD7UcRHYlq6apfpHLQ4oqscocJtWjXIkf1tP7Z1mdAYp02h4Nngm2rJdVX%2FipP3%2BsTkyripwwxZK%2BL2ZnzbrZvOdCsaod75AnreGCmT%2FyyHrywA%2B%2FIggBKFxPNQkuFN93jx%2BOUE7zAdPb8G0xVh12AHCwhl43%2FVJPtgMc8GXXTHQuJElYaEq%2FVm001OhV2PqHGuYnlHrXT1d5utuDtSwAnDbehpWoDO%2BEmB5kh0Um%2Fdu5WPl%2BWqBzlcMKOntqKotbkeV7NXWtWOaGmwjZoydSNKsucMuuS6KAn3M1B0cjxsmkTopPQ%2Fa9JnUUl%2FDIkAMXD8TasLQThsrlHAoOJ7f8MI6c5dEGOqUBO4qXGnIjs8R%2FKVuCSxC%2B5EbM8%2FTAUCPP%2Fm0dY18nBCR%2FRDyCzGW5syzvuRwfszw02py%2BijRdCCBoVar51svzuu31Tl3CNqzm9fDR76pASbowYzG4vag0jpwIr1%2BhqrBH92rsOUm3oLNpJhrKbEimSVg61vF7QDekh0oDfwXje26o5f%2FFKrA87gkklZzLIZUatT0uqmtMaIOI2Y%2BcdNUTsnLN8lnZ&X-Amz-Signature=006009afc5dfe582ef45202073eebb990434a62c3b48c8343b16e4e5ebe15d36&X-Amz-SignedHeaders=host&x-amz-checksum-mode=ENABLED&x-id=GetObject" },
];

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

// ---- generic Notion-markdown preprocessor (strip Notion-only artifacts) ----
function preprocess(md) {
  return md
    .replace(/<empty-block\s*\/?>(?:<\/empty-block>)?/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<span\b[^>]*>/gi, "")
    .replace(/<\/span>/gi, "")
    // HTML table → bullet lines: each <tr> becomes "- cell | cell | cell"
    .replace(/<table\b[^>]*>([\s\S]*?)<\/table>/gi, (_m, body) => {
      const rows = [...body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map((r) =>
        [...r[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) => c[1].replace(/<[^>]+>/g, "").trim()).join(" | "));
      return "\n" + rows.map((r) => `- ${r}`).join("\n") + "\n";
    });
}

// ---- markdown → BlockNote (port of markdown-to-blocknote.ts) ----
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
      case "image": out.push({ type: "link", href: tok.href, content: [{ type: "text", text: tok.text || tok.href, styles: carried }] }); break;
      case "html": out.push({ type: "text", text: tok.text, styles: { ...carried } }); break;
      default: if (typeof tok.raw === "string") out.push({ type: "text", text: tok.raw, styles: { ...carried } });
    }
  }
  return out;
}
function blockFromToken(token) {
  switch (token.type) {
    case "heading": return { type: "heading", props: { level: Math.min(3, Math.max(1, token.depth)) }, content: inlineFromTokens(token.tokens) };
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
        const bodyTokens = []; const childBlocks = [];
        for (const child of it.tokens ?? []) {
          if (child.type === "list") { const n = blockFromToken(child); if (n) childBlocks.push(n); }
          else if (child.type === "text" || child.type === "paragraph") bodyTokens.push(...(child.tokens ?? [{ type: "text", text: child.text }]));
          else bodyTokens.push(child);
        }
        items.push({ type: itemType, props: isCheck ? { checked: Boolean(it.checked) } : undefined, content: inlineFromTokens(bodyTokens), children: childBlocks.length ? childBlocks : undefined });
      }
      return { type: "_flatten", children: items };
    }
    case "blockquote": {
      const inline = [];
      for (const child of token.tokens ?? []) if (child.type === "paragraph") { if (inline.length) inline.push({ type: "text", text: "\n\n" }); inline.push(...inlineFromTokens(child.tokens)); }
      return { type: "quote", content: inline };
    }
    case "code": return { type: "codeBlock", props: { language: token.lang ?? "" }, content: [{ type: "text", text: token.text, styles: {} }] };
    case "hr": return { type: "horizontalRule" };
    case "space": return null;
    case "html": return { type: "paragraph", content: [{ type: "text", text: token.text, styles: {} }] };
    default: { const raw = token.raw; if (typeof raw === "string" && raw.trim().length) return { type: "paragraph", content: [{ type: "text", text: raw, styles: {} }] }; return null; }
  }
}
function markdownToBlockNote(md) {
  if (!md.trim()) return [];
  const blocks = [];
  for (const tok of marked.lexer(md)) {
    const b = blockFromToken(tok);
    if (!b) continue;
    if (b.type === "_flatten" && b.children) blocks.push(...b.children); else blocks.push(b);
  }
  return blocks;
}
function addIds(blocks) {
  for (const b of blocks) { b.id = randomUUID(); if (!b.props) b.props = {}; if (b.children && b.children.length) addIds(b.children); else if (b.children) delete b.children; }
  return blocks;
}
async function rehostImages(blocks, keyPrefix) {
  let n = 0;
  async function walk(arr) {
    for (const b of arr) {
      if (b.type === "image" && typeof b.props?.url === "string" && b.props.url.includes("prod-files-secure")) {
        n++; const src = b.props.url; const path = `notion-images/${keyPrefix}-${n}.png`;
        if (COMMIT) {
          const res = await fetch(src);
          if (!res.ok) { log(`    ! image ${n} fetch ${res.status} — kept Notion URL (will expire)`); continue; }
          const buf = Buffer.from(await res.arrayBuffer());
          const { error } = await db.storage.from(BUCKET).upload(path, buf, { contentType: "image/png", upsert: true });
          if (error) { log(`    ! image ${n} upload: ${error.message}`); continue; }
          b.props.url = db.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
          log(`    ✓ image ${n} → ${path}`);
        } else { log(`    (dry) image ${n} → ${path}`); }
      }
      if (b.children && b.children.length) await walk(b.children);
    }
  }
  await walk(blocks);
  return n;
}

async function flushRoom(pageId) {
  try {
    const m = readFileSync(envPath, "utf8").match(/^LIVEBLOCKS_SECRET_KEY=(.+)$/m);
    const secret = m && m[1].trim().replace(/^["']|["']$/g, "");
    if (!secret) return;
    const { Liveblocks } = await import("@liveblocks/node");
    const lb = new Liveblocks({ secret });
    for (const room of [`workspace-${pageId}`, `workspace-${pageId}-after`]) {
      try { await lb.deleteRoom(room); } catch (e) { if (!/not.found|404/i.test(e?.message || "")) log(`    room ${room}: ${e?.message}`); }
    }
  } catch (e) { log(`    flush skipped: ${e?.message}`); }
}

async function main() {
  log(`MODE: ${COMMIT ? "COMMIT" : "DRY-RUN"}  (${MANIFEST.length} page(s))`);
  for (const item of MANIFEST) {
    // safety: never replace a page that has comments
    const { count, error: ce } = await db.from("block_comments").select("id", { count: "exact", head: true }).eq("page_id", item.wsPageId);
    if (ce) throw new Error(`comment check ${item.wsPageId}: ${ce.message}`);
    if (count && count > 0) { log(`  SKIP ${item.mdFile} — page has ${count} comment(s), refusing to replace`); continue; }

    const blocks = addIds(markdownToBlockNote(preprocess(readFileSync(mdPath(item.mdFile), "utf8"))));
    const imgs = await rehostImages(blocks, item.keyPrefix);
    log(`  ${item.mdFile.padEnd(20)} ${blocks.length} blocks, ${imgs} image(s)`);
    if (!COMMIT) continue;

    const { error } = await db.from("workspace_pages").update({ content: blocks }).eq("id", item.wsPageId).eq("org_id", ORG);
    if (error) throw new Error(`update ${item.wsPageId}: ${error.message}`);
    await flushRoom(item.wsPageId);
    log(`    ✓ content replaced + room flushed`);
  }
  // ---- APPEND mode (preserve existing content, add image block at end) ----
  for (const item of APPEND_IMAGES) {
    const { data: page, error: re } = await db.from("workspace_pages").select("content").eq("id", item.wsPageId).eq("org_id", ORG).single();
    if (re) throw new Error(`append read ${item.wsPageId}: ${re.message}`);
    const existing = Array.isArray(page.content) ? page.content : [];
    if (JSON.stringify(existing).includes("/notion-images/" + item.keyPrefix)) { log(`  SKIP append ${item.keyPrefix} — image already present`); continue; }
    let url = item.imageUrl;
    if (COMMIT) {
      const path = `notion-images/${item.keyPrefix}-1.png`;
      const res = await fetch(item.imageUrl);
      if (!res.ok) { log(`  ! append ${item.keyPrefix} fetch ${res.status} — skipped`); continue; }
      const buf = Buffer.from(await res.arrayBuffer());
      const { error } = await db.storage.from(BUCKET).upload(path, buf, { contentType: "image/png", upsert: true });
      if (error) { log(`  ! append ${item.keyPrefix} upload: ${error.message}`); continue; }
      url = db.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
    }
    const imageBlock = { id: randomUUID(), type: "image", props: { url, caption: item.caption || "" }, children: [] };
    const newContent = [...existing, imageBlock];
    log(`  append ${item.keyPrefix}: ${existing.length} → ${newContent.length} blocks (image added)`);
    if (!COMMIT) continue;
    const { error: ue } = await db.from("workspace_pages").update({ content: newContent }).eq("id", item.wsPageId).eq("org_id", ORG);
    if (ue) throw new Error(`append update ${item.wsPageId}: ${ue.message}`);
    await flushRoom(item.wsPageId);
    log(`    ✓ image appended + room flushed`);
  }

  log(COMMIT ? "\nDONE." : "\nDRY-RUN only. Re-run with --commit to write.");
}
main().catch((e) => { console.error("FAILED:", e.message); process.exit(1); });
