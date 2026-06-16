"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { createClient } from "@/lib/supabase/client";

// Org-wide presence channel: everyone in the same org joins the same
// Realtime channel with their user id as the key. Others subscribe to
// presence events and see who's currently connected. Zero polling —
// Supabase broadcasts join/leave deltas over a single websocket.

interface PresenceContextValue {
  onlineIds: Set<string>;
  isOnline: (userId: string | undefined | null) => boolean;
}

const PresenceContext = createContext<PresenceContextValue>({
  onlineIds: new Set(),
  isOnline: () => false,
});

interface PresenceProviderProps {
  orgId: string | null;
  userId: string | null;
  children: ReactNode;
}

export function PresenceProvider({
  orgId,
  userId,
  children,
}: PresenceProviderProps) {
  const [onlineIds, setOnlineIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    if (!orgId || !userId) return;

    const supabase = createClient();
    const channel = supabase.channel(`org-presence:${orgId}`, {
      config: { presence: { key: userId } },
    });

    const syncOnlineIds = () => {
      const state = channel.presenceState<{ user_id: string }>();
      const ids = new Set<string>();
      for (const list of Object.values(state)) {
        for (const entry of list) {
          if (entry?.user_id) ids.add(entry.user_id);
        }
      }
      setOnlineIds(ids);
    };

    channel
      .on("presence", { event: "sync" }, syncOnlineIds)
      .on("presence", { event: "join" }, syncOnlineIds)
      .on("presence", { event: "leave" }, syncOnlineIds)
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          await channel.track({ user_id: userId, online_at: Date.now() });
        }
      });

    return () => {
      // Untrack (best-effort, so peers still get a clean leave) and remove the
      // channel SYNCHRONOUSLY. Deferring removeChannel until untrack() resolves
      // lets React StrictMode's immediate remount call supabase.channel(topic)
      // again and get back the still-registered, already-subscribed channel —
      // re-adding presence callbacks after subscribe() then throws. Removing now
      // guarantees the next mount builds a fresh channel.
      void channel.untrack();
      supabase.removeChannel(channel);
    };
  }, [orgId, userId]);

  const value = useMemo<PresenceContextValue>(
    () => ({
      onlineIds,
      isOnline: (id) => (id ? onlineIds.has(id) : false),
    }),
    [onlineIds],
  );

  return (
    <PresenceContext.Provider value={value}>
      {children}
    </PresenceContext.Provider>
  );
}

export function usePresence(): PresenceContextValue {
  return useContext(PresenceContext);
}
