import { describe, it, expect } from "vitest";
import { connectionBannerState } from "../connection-banner-state";

// The ConnectionBanner used to flash "Connecting…" on every normal page open,
// which read as an error. These tests pin the fix: stay silent for the normal
// initial handshake, but still surface genuine connection problems.

describe("connectionBannerState", () => {
  it("stays silent while healthy/connecting on a normal open", () => {
    expect(connectionBannerState("connected", false, true)).toBeNull();
    expect(connectionBannerState("initial", false, true)).toBeNull();
    // The key fix: an initial "connecting" handshake never alarms the user.
    expect(connectionBannerState("connecting", false, false)).toBeNull();
    expect(connectionBannerState("connecting", false, true)).toBeNull();
  });

  it("suppresses a reconnect flash inside the grace window", () => {
    expect(connectionBannerState("reconnecting", false, false)).toBeNull();
  });

  it("shows a hard error immediately on disconnect", () => {
    const s = connectionBannerState("disconnected", false, true);
    expect(s?.isHardError).toBe(true);
    expect(s?.message).toMatch(/connection lost/i);
  });

  it("shows reconnecting once the grace window has elapsed", () => {
    const s = connectionBannerState("reconnecting", false, true);
    expect(s?.isHardError).toBe(false);
    expect(s?.message).toMatch(/reconnecting/i);
  });

  it("surfaces a genuinely stalled sync as 'Slow connection' (not a hard error)", () => {
    // syncTimedOut overrides the connecting-silence so a truly stuck first
    // sync still tells the user something is wrong.
    const s = connectionBannerState("connecting", true, true);
    expect(s?.isHardError).toBe(false);
    expect(s?.message).toMatch(/slow connection/i);
  });
});
