// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { render } from "@testing-library/react";

// Regression coverage for the PresenceProvider realtime-channel lifecycle.
//
// THE BUG: cleanup used to defer removeChannel inside
//   channel.untrack().finally(() => supabase.removeChannel(channel))
// Under React StrictMode (mount → unmount → remount), the deferred
// removeChannel ran AFTER the remount had already called
// supabase.channel(topic) — which returned the SAME still-registered,
// already-subscribed channel. Re-adding presence callbacks via .on() after
// .subscribe() then threw "tried to subscribe multiple times ... cannot add
// presence callbacks after subscribe()". The fix removes the channel
// SYNCHRONOUSLY on cleanup, so every mount builds a fresh, not-yet-subscribed
// channel and the .on() calls always run before .subscribe().
//
// We model Supabase's invariant in the fake channel: calling .on() while the
// channel is already `subscribed` THROWS, exactly as the real client does. So
// if cleanup ever handed a remount a stale subscribed channel, the StrictMode
// remount test below would throw and fail.

// The real error Supabase raises when callbacks are added post-subscribe.
const AFTER_SUBSCRIBE_ERROR =
  "tried to add presence callbacks after subscribe() was called";

interface FakeChannel {
  topic: string;
  subscribed: boolean;
  onCalls: { type: string; event: string }[];
  onCallsBeforeSubscribe: number;
  subscribeCalls: number;
  trackCalls: number;
  untrackCalls: number;
  on: (type: string, filter: { event: string }, cb: () => void) => FakeChannel;
  subscribe: (cb?: (status: string) => void | Promise<void>) => FakeChannel;
  track: (payload?: unknown) => Promise<void>;
  untrack: () => Promise<void>;
  presenceState: () => Record<string, unknown>;
}

// Shared spies/records, populated by the hoisted mock factory.
const { channelInstances, channelMock, removeChannelMock, createClientMock } =
  vi.hoisted(() => {
    const channelInstances: FakeChannel[] = [];

    function makeChannel(topic: string): FakeChannel {
      const ch: FakeChannel = {
        topic,
        subscribed: false,
        onCalls: [],
        onCallsBeforeSubscribe: 0,
        subscribeCalls: 0,
        trackCalls: 0,
        untrackCalls: 0,
        on(type, filter, _cb) {
          // Mirror the real client: adding callbacks after subscribe() throws.
          if (ch.subscribed) {
            throw new Error(AFTER_SUBSCRIBE_ERROR);
          }
          ch.onCalls.push({ type, event: filter.event });
          ch.onCallsBeforeSubscribe = ch.onCalls.length;
          return ch;
        },
        subscribe(cb) {
          ch.subscribeCalls += 1;
          ch.subscribed = true;
          // Drive the SUBSCRIBED path so track() runs, like the real client.
          void cb?.("SUBSCRIBED");
          return ch;
        },
        async track() {
          ch.trackCalls += 1;
        },
        async untrack() {
          ch.untrackCalls += 1;
        },
        presenceState() {
          return {};
        },
      };
      return ch;
    }

    const channelMock = vi.fn((topic: string) => {
      const ch = makeChannel(topic);
      channelInstances.push(ch);
      return ch;
    });

    const removed: FakeChannel[] = [];
    const removeChannelMock = vi.fn((ch: FakeChannel) => {
      removed.push(ch);
    });
    // Expose the removed list off the mock for assertions.
    (removeChannelMock as unknown as { removed: FakeChannel[] }).removed =
      removed;

    const fakeClient = {
      channel: channelMock,
      removeChannel: removeChannelMock,
    };
    const createClientMock = vi.fn(() => fakeClient);

    return { channelInstances, channelMock, removeChannelMock, createClientMock };
  });

vi.mock("@/lib/supabase/client", () => ({
  createClient: createClientMock,
}));

import { PresenceProvider } from "@/contexts/presence-context";

function removedChannels(): FakeChannel[] {
  return (removeChannelMock as unknown as { removed: FakeChannel[] }).removed;
}

describe("PresenceProvider realtime-channel lifecycle", () => {
  beforeEach(() => {
    channelInstances.length = 0;
    removedChannels().length = 0;
    channelMock.mockClear();
    removeChannelMock.mockClear();
    createClientMock.mockClear();
  });

  it("creates a channel, registers all 3 presence listeners BEFORE subscribe, then tracks", () => {
    render(
      <PresenceProvider orgId="org-1" userId="user-1">
        <div>child</div>
      </PresenceProvider>,
    );

    expect(channelMock).toHaveBeenCalledTimes(1);
    expect(channelMock).toHaveBeenCalledWith(
      "org-presence:org-1",
      expect.anything(),
    );

    const ch = channelInstances[0];
    // All 3 listeners registered.
    expect(ch.onCalls).toEqual([
      { type: "presence", event: "sync" },
      { type: "presence", event: "join" },
      { type: "presence", event: "leave" },
    ]);
    // ...and ALL of them BEFORE subscribe() (no .on() threw / was dropped).
    expect(ch.onCallsBeforeSubscribe).toBe(3);
    // subscribe() ran, and its SUBSCRIBED callback drove track().
    expect(ch.subscribeCalls).toBe(1);
    expect(ch.trackCalls).toBe(1);
  });

  it("on unmount: untracks AND synchronously removes the same channel", () => {
    const { unmount } = render(
      <PresenceProvider orgId="org-1" userId="user-1">
        <div>child</div>
      </PresenceProvider>,
    );

    const ch = channelInstances[0];
    expect(removedChannels()).not.toContain(ch);

    unmount();

    expect(ch.untrackCalls).toBe(1);
    // removeChannel called synchronously during cleanup with THIS channel.
    expect(removeChannelMock).toHaveBeenCalledWith(ch);
    expect(removedChannels()).toContain(ch);
  });

  it("REGRESSION GUARD: StrictMode mount→unmount→remount builds a fresh channel and never re-subscribes a stale one", () => {
    // React.StrictMode in dev double-invokes effects: mount → cleanup → mount.
    // If cleanup deferred removeChannel (the old bug), the remount's
    // channel(topic) would return the still-subscribed first channel and the
    // .on() calls would throw AFTER_SUBSCRIBE_ERROR — render() would throw.
    expect(() =>
      render(
        <React.StrictMode>
          <PresenceProvider orgId="org-1" userId="user-1">
            <div>child</div>
          </PresenceProvider>
        </React.StrictMode>,
      ),
    ).not.toThrow();

    // StrictMode produced two distinct channel instances (mount + remount).
    expect(channelMock.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(channelInstances.length).toBeGreaterThanOrEqual(2);

    const first = channelInstances[0];
    const second = channelInstances[channelInstances.length - 1];
    expect(second).not.toBe(first); // fresh instance, not the reused one.

    // Proof the first channel was torn down synchronously: it was removed, and
    // every channel that ran .subscribe() had its 3 .on() calls registered
    // BEFORE subscribing (i.e. each mount got a fresh, not-yet-subscribed
    // channel — no callbacks added post-subscribe).
    expect(removedChannels()).toContain(first);
    for (const ch of channelInstances) {
      if (ch.subscribeCalls > 0) {
        expect(ch.onCallsBeforeSubscribe).toBe(3);
      }
    }
  });

  it("manual remount (render → unmount → render) reuses no channel and throws nothing", () => {
    const first = render(
      <PresenceProvider orgId="org-1" userId="user-1">
        <div>child</div>
      </PresenceProvider>,
    );
    const firstChannel = channelInstances[0];
    first.unmount();

    // First channel removed synchronously before the second mount.
    expect(removedChannels()).toContain(firstChannel);

    expect(() =>
      render(
        <PresenceProvider orgId="org-1" userId="user-1">
          <div>child</div>
        </PresenceProvider>,
      ),
    ).not.toThrow();

    expect(channelInstances.length).toBe(2);
    const secondChannel = channelInstances[1];
    expect(secondChannel).not.toBe(firstChannel);
    // Second mount registered its listeners on a fresh, unsubscribed channel.
    expect(secondChannel.onCallsBeforeSubscribe).toBe(3);
  });

  it("does not create a channel when orgId is null", () => {
    render(
      <PresenceProvider orgId={null} userId="user-1">
        <div>child</div>
      </PresenceProvider>,
    );
    expect(channelMock).not.toHaveBeenCalled();
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("does not create a channel when userId is null", () => {
    render(
      <PresenceProvider orgId="org-1" userId={null}>
        <div>child</div>
      </PresenceProvider>,
    );
    expect(channelMock).not.toHaveBeenCalled();
    expect(createClientMock).not.toHaveBeenCalled();
  });
});
