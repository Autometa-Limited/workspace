import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Client } from "@liveblocks/client";
import {
  prefetchRoom,
  releasePrefetchedRoom,
  _warmedCount,
  _resetWarmed,
} from "../room-prefetch";

// A fake Liveblocks client whose enterRoom returns a leave spy, so we can
// assert ref-counting/LRU eviction without any network.
function makeClient() {
  const leaves = new Map<string, ReturnType<typeof vi.fn>>();
  const enterRoom = vi.fn((roomId: string) => {
    const leave = vi.fn();
    leaves.set(roomId, leave);
    return { leave };
  });
  const client = { enterRoom } as unknown as Client;
  return { client, enterRoom, leaves };
}

describe("room-prefetch LRU manager", () => {
  beforeEach(() => _resetWarmed());

  it("enters a room once and tracks it", () => {
    const { client, enterRoom } = makeClient();
    prefetchRoom(client, "workspace-a");
    expect(enterRoom).toHaveBeenCalledTimes(1);
    expect(_warmedCount()).toBe(1);
  });

  it("does not re-enter an already-warmed room", () => {
    const { client, enterRoom } = makeClient();
    prefetchRoom(client, "workspace-a");
    prefetchRoom(client, "workspace-a");
    expect(enterRoom).toHaveBeenCalledTimes(1);
    expect(_warmedCount()).toBe(1);
  });

  it("evicts the least-recently-warmed room past the cap of 4", () => {
    const { client, leaves } = makeClient();
    prefetchRoom(client, "r1");
    prefetchRoom(client, "r2");
    prefetchRoom(client, "r3");
    prefetchRoom(client, "r4");
    expect(_warmedCount()).toBe(4);

    // 5th entry evicts r1 (oldest).
    prefetchRoom(client, "r5");
    expect(_warmedCount()).toBe(4);
    expect(leaves.get("r1")).toHaveBeenCalledTimes(1);
    expect(leaves.get("r5")).not.toHaveBeenCalled();
  });

  it("re-warming bumps recency so it is not the next eviction victim", () => {
    const { client, leaves } = makeClient();
    prefetchRoom(client, "r1");
    prefetchRoom(client, "r2");
    prefetchRoom(client, "r3");
    prefetchRoom(client, "r4");
    // Touch r1 so it becomes most-recent; r2 is now oldest.
    prefetchRoom(client, "r1");
    prefetchRoom(client, "r5");
    expect(leaves.get("r1")).not.toHaveBeenCalled();
    expect(leaves.get("r2")).toHaveBeenCalledTimes(1);
  });

  it("releasePrefetchedRoom leaves and forgets the room", () => {
    const { client, leaves } = makeClient();
    prefetchRoom(client, "r1");
    releasePrefetchedRoom("r1");
    expect(leaves.get("r1")).toHaveBeenCalledTimes(1);
    expect(_warmedCount()).toBe(0);
    // Releasing again is a no-op.
    releasePrefetchedRoom("r1");
    expect(leaves.get("r1")).toHaveBeenCalledTimes(1);
  });
});
