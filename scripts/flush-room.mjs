// Flush the Liveblocks room(s) backing a workspace page so the editor
// cold-start-reseeds from page.content after a direct DB content write.
// Usage: node scripts/flush-room.mjs <pageId> [--force]
import { readFileSync } from "node:fs";
import { Liveblocks } from "@liveblocks/node";

const pageId = process.argv[2];
const force = process.argv.includes("--force");
if (!pageId) {
  console.error("usage: node scripts/flush-room.mjs <pageId> [--force]");
  process.exit(1);
}

// load LIVEBLOCKS_SECRET_KEY from .env.local
const env = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
const m = env.match(/^LIVEBLOCKS_SECRET_KEY=(.+)$/m);
const secret = m && m[1].trim().replace(/^["']|["']$/g, "");
if (!secret) {
  console.error("LIVEBLOCKS_SECRET_KEY not found in .env.local");
  process.exit(1);
}

const lb = new Liveblocks({ secret });
const rooms = [`workspace-${pageId}`, `workspace-${pageId}-after`];

for (const roomId of rooms) {
  try {
    let active = [];
    try {
      const r = await lb.getActiveUsers(roomId);
      active = r?.data ?? [];
    } catch (e) {
      if (/not.found|404/i.test(e?.message || "")) {
        console.log(`  ${roomId}: room does not exist (nothing to flush)`);
        continue;
      }
      throw e;
    }
    if (active.length > 0 && !force) {
      console.log(`  ${roomId}: SKIPPED — ${active.length} active user(s) connected (close the tab, or pass --force)`);
      continue;
    }
    await lb.deleteRoom(roomId);
    console.log(`  ${roomId}: DELETED${active.length ? ` (forced over ${active.length} active)` : ""} — will reseed from page.content on next open`);
  } catch (e) {
    console.log(`  ${roomId}: error — ${e?.message || e}`);
  }
}
console.log("done");
