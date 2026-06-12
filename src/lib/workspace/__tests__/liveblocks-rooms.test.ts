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

  it("deletes both rooms when no active users", async () => {
    getActiveUsers.mockResolvedValue({ data: [] });
    deleteRoom.mockResolvedValue(undefined);

    const result = await deleteLiveblocksRoomsForPage(PAGE_ID);

    expect(result.deleted).toEqual([MAIN_ROOM, AFTER_ROOM]);
    expect(result.skipped_active).toEqual([]);
    expect(deleteRoom).toHaveBeenCalledTimes(2);
  });

  it("skips active rooms, deletes inactive ones", async () => {
    // Main room has a live editor; after room is empty.
    getActiveUsers.mockImplementation(async (roomId: string) => {
      if (roomId === MAIN_ROOM) return { data: [{ connectionId: 1 }] };
      return { data: [] };
    });
    deleteRoom.mockResolvedValue(undefined);

    const result = await deleteLiveblocksRoomsForPage(PAGE_ID);

    expect(result.skipped_active).toEqual([MAIN_ROOM]);
    expect(result.deleted).toEqual([AFTER_ROOM]);
    expect(deleteRoom).toHaveBeenCalledTimes(1);
    expect(deleteRoom).toHaveBeenCalledWith(AFTER_ROOM);
  });

  it("force option (skipIfActive: false) deletes even active rooms", async () => {
    // Both rooms have live editors — but the explicit nuke path should
    // ignore that.
    getActiveUsers.mockResolvedValue({ data: [{ connectionId: 1 }] });
    deleteRoom.mockResolvedValue(undefined);

    const result = await deleteLiveblocksRoomsForPage(PAGE_ID, {
      skipIfActive: false,
    });

    expect(result.deleted).toEqual([MAIN_ROOM, AFTER_ROOM]);
    expect(result.skipped_active).toEqual([]);
    // getActiveUsers should NOT have been called in force mode.
    expect(getActiveUsers).not.toHaveBeenCalled();
  });

  it("treats 404 from getActiveUsers as inactive (room never existed)", async () => {
    getActiveUsers.mockRejectedValue(new Error("Room not found"));
    deleteRoom.mockResolvedValue(undefined);

    const result = await deleteLiveblocksRoomsForPage(PAGE_ID);

    // Both rooms 404 on the activity check → both proceed to delete →
    // deleteRoom is called for both. The deletes themselves may also
    // 404 in real life but our mock returns success.
    expect(result.deleted).toEqual([MAIN_ROOM, AFTER_ROOM]);
    expect(result.skipped_active).toEqual([]);
  });

  it("treats unknown getActiveUsers errors as active (safety first)", async () => {
    getActiveUsers.mockRejectedValue(new Error("Connection timeout"));

    const result = await deleteLiveblocksRoomsForPage(PAGE_ID);

    expect(result.deleted).toEqual([]);
    expect(result.skipped_active).toEqual([MAIN_ROOM, AFTER_ROOM]);
    expect(deleteRoom).not.toHaveBeenCalled();
  });

  it("swallows 404 errors from deleteRoom", async () => {
    getActiveUsers.mockResolvedValue({ data: [] });
    // After-room doesn't exist → 404. Should still report main as deleted.
    deleteRoom.mockImplementation(async (roomId: string) => {
      if (roomId === AFTER_ROOM) {
        throw new Error("Room not found (404)");
      }
    });

    const result = await deleteLiveblocksRoomsForPage(PAGE_ID);

    expect(result.deleted).toEqual([MAIN_ROOM]);
    expect(result.skipped_active).toEqual([]);
  });
});
