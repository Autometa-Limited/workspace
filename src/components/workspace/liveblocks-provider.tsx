"use client";

import { ReactNode } from "react";
import { LiveblocksProvider, RoomProvider } from "@liveblocks/react";

interface CollaborativeRoomProps {
  roomId: string;
  children: ReactNode;
}

// Why these timeouts: Liveblocks's defaults are tuned for low-latency
// edges (US/EU). Our prod runs from Tokyo (hnd1) and the team types from
// Pakistan, so every WebSocket round-trip is ~250-400 ms — comfortably
// over the 5 s default `lostConnectionTimeout` when a single heartbeat
// burst gets queued behind Liveblocks's auth re-fetch on session
// rotation. Symptom on the team: "Connection lost. Trying to reconnect…"
// toast firing every few minutes even though no edits were dropped.
//
// Bumping `lostConnectionTimeout` to 30 s suppresses the false-positive
// toast — the SDK still reconnects under the hood, but the UI doesn't
// flap. `backgroundKeepAliveTimeout` keeps the socket alive when the
// tab is backgrounded so coming back to the tab doesn't force a fresh
// auth dance + degenerate-room recovery seed re-check.
const LOST_CONNECTION_TIMEOUT_MS = 30_000;
const BACKGROUND_KEEP_ALIVE_TIMEOUT_MS = 30_000;

export function CollaborativeRoom({
  roomId,
  children,
}: CollaborativeRoomProps) {
  return (
    <LiveblocksProvider
      authEndpoint="/api/liveblocks-auth"
      lostConnectionTimeout={LOST_CONNECTION_TIMEOUT_MS}
      backgroundKeepAliveTimeout={BACKGROUND_KEEP_ALIVE_TIMEOUT_MS}
    >
      <RoomProvider id={roomId} initialPresence={{}}>
        {children}
      </RoomProvider>
    </LiveblocksProvider>
  );
}
