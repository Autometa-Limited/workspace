// Pure decision logic for the collaboration ConnectionBanner, split out from
// block-editor.tsx so it can be unit-tested without pulling in the editor's
// heavy Liveblocks/BlockNote dependencies.

export type RoomStatus =
  | "initial"
  | "connecting"
  | "connected"
  | "reconnecting"
  | "disconnected";

export interface ConnectionBannerState {
  message: string;
  isHardError: boolean;
}

/**
 * Decide whether the banner shows and what it says (null = stay quiet).
 *
 * The initial "connecting" handshake is deliberately silent: it's normal on
 * every page open and the server-rendered content is already on screen, so
 * flashing "Connecting…" reads as broken. A first connect that genuinely
 * stalls still surfaces via `syncTimedOut` ("Slow connection…"). A real
 * disconnect always shows immediately; a reconnect shows once the navigation
 * grace window has elapsed.
 */
export function connectionBannerState(
  status: RoomStatus,
  syncTimedOut: boolean,
  graceElapsed: boolean,
): ConnectionBannerState | null {
  if (status === "connected" && !syncTimedOut) return null;
  if (status === "initial" && !syncTimedOut) return null;
  if (status === "connecting" && !syncTimedOut) return null;
  if (!graceElapsed && !syncTimedOut && status === "reconnecting") return null;

  if (status === "disconnected") {
    return {
      message: "Realtime connection lost — your edits aren't being saved",
      isHardError: true,
    };
  }
  if (status === "reconnecting") {
    return { message: "Reconnecting…", isHardError: false };
  }
  if (syncTimedOut) {
    return {
      message: "Slow connection — collaborators may not see your edits yet",
      isHardError: false,
    };
  }
  return { message: "Connecting…", isHardError: false };
}
