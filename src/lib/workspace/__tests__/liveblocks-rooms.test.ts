import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { deleteLiveblocksRoomsForPage } from "../liveblocks-rooms";

// Mocked Liveblocks node SDK — we don't want real network calls.
const deleteRoom = vi.fn();
const getActiveUsers = vi.fn();

vi.mock("@liveblocks/node", () => ({
  Liveblocks: vi.fn().mockImplementation(() => ({
    deleteRoom,
    getActiveUsers,
  })),
}));

const PAGE_ID = "11111111-2222-3333-4444-555555555555";
const MAIN_ROOM = `workspace-${PAGE_ID}`;
const AFTER_ROOM = `workspace-${PAGE_ID}-after`;
// database_row pages mount the editor on the `-row-` namespace — these MUST be
// flushed too or MCP content writes never reach the row editor (the daily-note
// "text gayeb on refresh" regression).
const ROW_ROOM = `workspace-row-${PAGE_ID}`;
const ROW_AFTER_ROOM = `workspace-row-${PAGE_ID}-after`;
const ALL_ROOMS = [MAIN_ROOM, AFTER_ROOM, ROW_ROOM, ROW_AFTER_ROOM];

describe("deleteLiveblocksRoomsForPage", () => {
  const originalSecret = process.env.LIVEBLOCKS_SECRET_KEY;

  beforeEach(() => {
    process.env.LIVEBLOCKS_SECRET_KEY = "test-secret";
    deleteRoom.mockReset();
    getActiveUsers.mockReset();
  });

  afterEach(() => {
    if (originalSecret === undefined) {
      delete process.env.LIVEBLOCKS_SECRET_KEY;
    } else {
      process.env.LIVEBLOCKS_SECRET_KEY = originalSecret;
    }
  });

  it("no-ops when the secret env var is missing", async () => {
    delete process.env.LIVEBLOCKS_SECRET_KEY;
    const result = await deleteLiveblocksRoomsForPage(PAGE_ID);
    expect(result).toEqual({ deleted: [], skipped_active: [] });
    expect(deleteRoom).not.toHaveBeenCalled();
  });

  it("deletes all four room variants (page + row namespaces) when no active users", async () => {
    getActiveUsers.mockResolvedValue({ data: [] });
    deleteRoom.mockResolvedValue(undefined);

    const result = await deleteLiveblocksRoomsForPage(PAGE_ID);

    expect(result.deleted).toEqual(ALL_ROOMS);
    expect(result.skipped_active).toEqual([]);
    expect(deleteRoom).toHaveBeenCalledTimes(4);
  });

  it("flushes the database-row room (regression: row body was never reset)", async () => {
    getActiveUsers.mockResolvedValue({ data: [] });
    deleteRoom.mockResolvedValue(undefined);

    const result = await deleteLiveblocksRoomsForPage(PAGE_ID);

    // The row editor's real room MUST be among the deleted set, otherwise an
    // MCP write to a database_row page never reaches the editor.
    expect(result.deleted).toContain(ROW_ROOM);
    expect(result.deleted).toContain(ROW_AFTER_ROOM);
    expect(deleteRoom).toHaveBeenCalledWith(ROW_ROOM);
  });

  it("skips active rooms, deletes inactive ones (incl. a live database-row body)", async () => {
    // The row body has a live editor; the other three rooms are empty.
    getActiveUsers.mockImplementation(async (roomId: string) => {
      if (roomId === ROW_ROOM) return { data: [{ connectionId: 1 }] };
      return { data: [] };
    });
    deleteRoom.mockResolvedValue(undefined);

    const result = await deleteLiveblocksRoomsForPage(PAGE_ID);

    expect(result.skipped_active).toEqual([ROW_ROOM]);
    expect(result.deleted).toEqual([MAIN_ROOM, AFTER_ROOM, ROW_AFTER_ROOM]);
    expect(deleteRoom).not.toHaveBeenCalledWith(ROW_ROOM);
  });

  it("force option (skipIfActive: false) deletes even active rooms", async () => {
    // Both rooms have live editors — but the explicit nuke path should
    // ignore that.
    getActiveUsers.mockResolvedValue({ data: [{ connectionId: 1 }] });
    deleteRoom.mockResolvedValue(undefined);

    const result = await deleteLiveblocksRoomsForPage(PAGE_ID, {
      skipIfActive: false,
    });

    expect(result.deleted).toEqual(ALL_ROOMS);
    expect(result.skipped_active).toEqual([]);
    // getActiveUsers should NOT have been called in force mode.
    expect(getActiveUsers).not.toHaveBeenCalled();
  });

  it("treats 404 from getActiveUsers as inactive (room never existed)", async () => {
    getActiveUsers.mockRejectedValue(new Error("Room not found"));
    deleteRoom.mockResolvedValue(undefined);

    const result = await deleteLiveblocksRoomsForPage(PAGE_ID);

    // All rooms 404 on the activity check → all proceed to delete →
    // deleteRoom is called for each. The deletes themselves may also
    // 404 in real life but our mock returns success.
    expect(result.deleted).toEqual(ALL_ROOMS);
    expect(result.skipped_active).toEqual([]);
  });

  it("treats unknown getActiveUsers errors as active (safety first)", async () => {
    getActiveUsers.mockRejectedValue(new Error("Connection timeout"));

    const result = await deleteLiveblocksRoomsForPage(PAGE_ID);

    expect(result.deleted).toEqual([]);
    expect(result.skipped_active).toEqual(ALL_ROOMS);
    expect(deleteRoom).not.toHaveBeenCalled();
  });

  it("swallows 404 errors from deleteRoom", async () => {
    getActiveUsers.mockResolvedValue({ data: [] });
    // After-room doesn't exist → 404. The other three still report deleted.
    deleteRoom.mockImplementation(async (roomId: string) => {
      if (roomId === AFTER_ROOM) {
        throw new Error("Room not found (404)");
      }
    });

    const result = await deleteLiveblocksRoomsForPage(PAGE_ID);

    expect(result.deleted).toEqual([MAIN_ROOM, ROW_ROOM, ROW_AFTER_ROOM]);
    expect(result.skipped_active).toEqual([]);
  });
});
