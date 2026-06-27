// Helper for invalidating Liveblocks Yjs rooms backing a workspace
// page. Extracted from the org_owner-gated `resetWorkspaceRoom`
// server action so MCP write paths (importWorkspacePageFromMarkdown,
// updateWorkspacePage, createPageFromTemplate, etc.) can flush stale
// rooms after writing fresh content to page.content.
//
// Why this is needed:
//   The editor reads from a Liveblocks Yjs room, not from page.content
//   directly. After an MCP write, the room still holds the old state.
//   block-editor.tsx has a "cold-start seed" path (Case A) that
//   re-seeds an empty room from server-side initialContent — so
//   deleting the room makes MCP-written content visible to the next
//   viewer.
//
// Race safety:
//   If a live editor is currently connected to the room, deleting it
//   would disconnect them and lose any Yjs state that hasn't been
//   dual-written to page.content yet. The default mode here is
//   safe-first: query active users first, skip the delete if any
//   are connected, and let the caller surface that fact. The explicit
//   org_owner `reset_workspace_room` tool can opt out via `force: true`
//   (current behaviour preserved).

const ROOM_PREFIX = "workspace-";

export interface RoomResetResult {
  deleted: string[];
  skipped_active: string[];
}

export interface RoomResetOptions {
  /**
   * When true (default), skip deletion of any room with active users.
   * Set to false only for explicit operator escape-hatch flows that
   * intend to wipe a stuck room regardless of connections.
   */
  skipIfActive?: boolean;
}

/**
 * Delete the main + `-after` rooms for a page, unless a room has
 * active users (and `skipIfActive` is on, which it is by default).
 * Never throws — all failures are logged and surfaced via the empty
 * `deleted` array. Returns which rooms were deleted vs. skipped so
 * callers can warn the user if a live editor blocked the reset.
 */
export async function deleteLiveblocksRoomsForPage(
  pageId: string,
  options: RoomResetOptions = {},
): Promise<RoomResetResult> {
  const skipIfActive = options.skipIfActive !== false;

  const secret = process.env.LIVEBLOCKS_SECRET_KEY;
  if (!secret) {
    console.warn(
      "[liveblocks-rooms] LIVEBLOCKS_SECRET_KEY missing — skipping room reset for",
      pageId,
    );
    return { deleted: [], skipped_active: [] };
  }

  let Liveblocks: typeof import("@liveblocks/node").Liveblocks;
  try {
    ({ Liveblocks } = await import("@liveblocks/node"));
  } catch (err) {
    console.error("[liveblocks-rooms] failed to load @liveblocks/node:", err);
    return { deleted: [], skipped_active: [] };
  }

  const liveblocks = new Liveblocks({ secret });
  // A page id can back FOUR distinct editor rooms depending on page_type:
  //   - regular page / database page → `workspace-<id>` (+ `-after` trailing)
  //   - database_row (Notion-style row body) → `workspace-row-<id>` (+ `-after`)
  // database-row-detail.tsx mounts the row editor on the `-row-` namespace, so
  // flushing only `workspace-<id>` left every database ROW's real room stale —
  // MCP content writes appeared in the DB but the editor kept re-seeding the
  // old Yjs doc on refresh (the reported "text gayeb on refresh" on daily
  // notes). We don't know the page_type here, so flush all four; deleting a
  // room that doesn't exist is a harmless 404 no-op (handled below), and the
  // skip-if-active guard still protects whichever room is genuinely live.
  const roomIds = [
    `${ROOM_PREFIX}${pageId}`,
    `${ROOM_PREFIX}${pageId}-after`,
    `${ROOM_PREFIX}row-${pageId}`,
    `${ROOM_PREFIX}row-${pageId}-after`,
  ];
  const deleted: string[] = [];
  const skippedActive: string[] = [];

  for (const roomId of roomIds) {
    if (skipIfActive) {
      const active = await isRoomActive(liveblocks, roomId);
      if (active) {
        skippedActive.push(roomId);
        continue;
      }
    }
    try {
      await liveblocks.deleteRoom(roomId);
      deleted.push(roomId);
    } catch (err) {
      const message = err instanceof Error ? err.message : "unknown";
      if (!/not.found|404/i.test(message)) {
        console.error(
          `[liveblocks-rooms] delete failed for ${roomId}:`,
          message,
        );
      }
    }
  }
  return { deleted, skipped_active: skippedActive };
}

/**
 * Returns true if anyone is currently connected to the room.
 * Treats query failures as "active" — the safe assumption when we
 * can't tell is to leave the room alone rather than risk wiping a
 * live session.
 */
async function isRoomActive(
  liveblocks: import("@liveblocks/node").Liveblocks,
  roomId: string,
): Promise<boolean> {
  try {
    const result = await liveblocks.getActiveUsers(roomId);
    const users = (result as { data?: unknown[] } | undefined)?.data ?? [];
    return users.length > 0;
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown";
    // 404 = room never existed → definitely no active users → safe to
    // continue (the subsequent deleteRoom will 404 too and we'll move
    // on).
    if (/not.found|404/i.test(message)) return false;
    console.warn(
      `[liveblocks-rooms] getActiveUsers failed for ${roomId} — treating as active to be safe:`,
      message,
    );
    return true;
  }
}
