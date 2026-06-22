// One-off: re-host the "paraflow testing" (BD Tasks) media (image + m4a audio)
// from the OLD StandupOKR storage bucket into this workspace's own bucket, so the
// standalone product no longer depends on the source project. Rewrites both URLs
// in the page content, preserving everything else. Idempotent.
//
// Usage (from notion-clone/): node scripts/rehost-paraflow.mjs [--commit]

import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import ws from "ws";
globalThis.WebSocket ??= ws;

const ORG = "b71d9225-5ff1-4e10-88e8-95271db374fe";
const BUCKET = "workspace-files";
const PAGE_ID = "49a0e26a-badd-4858-89dd-f96b583114bd"; // paraflow testing
const COMMIT = process.argv.includes("--commit");

const envPath = new URL("../.env.local", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const env = {};
for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)\s*=\s*(.*)$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "").trim();
}
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const log = (...a) => console.log(...a);

async function main() {
  log(`MODE: ${COMMIT ? "COMMIT" : "DRY-RUN"}`);
  const { data: page, error } = await db.from("workspace_pages").select("content").eq("id", PAGE_ID).eq("org_id", ORG).single();
  if (error) throw new Error(error.message);
  let text = JSON.stringify(page.content);

  // find every old-bucket URL (stop at the closing quote)
  const urls = [...new Set((text.match(/https:\/\/zfptrhaigoprpkxxqzwp\.supabase\.co\/[^"\\]+/g) || []))];
  if (!urls.length) { log("No old-storage URLs found — already clean."); return; }
  log(`Found ${urls.length} old-storage URL(s)`);

  for (const oldUrl of urls) {
    // preserve the real filename, strip any ?download= query for the storage key
    const clean = oldUrl.split("?")[0];
    const fname = clean.split("/").pop();
    const path = `migrated-media/paraflow-${fname}`;
    const ext = fname.split(".").pop().toLowerCase();
    const ctype = ext === "png" ? "image/png" : ext === "m4a" ? "audio/mp4" : "application/octet-stream";
    log(`  ${fname} -> ${path}`);
    if (!COMMIT) continue;
    const res = await fetch(oldUrl);
    if (!res.ok) { log(`    ! fetch ${res.status} — skipped`); continue; }
    const buf = Buffer.from(await res.arrayBuffer());
    const { error: ue } = await db.storage.from(BUCKET).upload(path, buf, { contentType: ctype, upsert: true });
    if (ue) { log(`    ! upload: ${ue.message}`); continue; }
    const pub = db.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
    // replace the URL up to (but not including) the closing quote; keep ?download= for files
    const keepQuery = oldUrl.includes("?") ? oldUrl.slice(oldUrl.indexOf("?")) : "";
    text = text.split(oldUrl).join(pub + keepQuery);
    log(`    ✓ ${pub}`);
  }

  if (!COMMIT) { log("\nDRY-RUN. Re-run with --commit."); return; }
  const newContent = JSON.parse(text);
  const { error: upd } = await db.from("workspace_pages").update({ content: newContent }).eq("id", PAGE_ID).eq("org_id", ORG);
  if (upd) throw new Error(upd.message);

  // flush room
  try {
    const m = readFileSync(envPath, "utf8").match(/^LIVEBLOCKS_SECRET_KEY=(.+)$/m);
    const secret = m && m[1].trim().replace(/^["']|["']$/g, "");
    if (secret) {
      const { Liveblocks } = await import("@liveblocks/node");
      const lb = new Liveblocks({ secret });
      for (const room of [`workspace-${PAGE_ID}`, `workspace-${PAGE_ID}-after`]) {
        try { await lb.deleteRoom(room); } catch (e) { if (!/not.found|404/i.test(e?.message || "")) log(`  room ${room}: ${e?.message}`); }
      }
    }
  } catch (e) { log(`  flush skipped: ${e?.message}`); }
  log("DONE — paraflow media re-hosted into workspace bucket.");
}
main().catch((e) => { console.error("FAILED:", e.message); process.exit(1); });
