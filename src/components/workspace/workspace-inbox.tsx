"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCheck,
  UserPlus,
  MessageSquare,
  AtSign,
  Clock,
  Bell,
} from "lucide-react";
import {
  getNotifications,
  markAsRead,
  markAllAsRead,
} from "@/lib/actions/notifications";
import type { Notification } from "@/lib/types/notifications";
import { formatDistanceToNow } from "@/lib/utils";

const TYPE_ICON: Record<string, React.ReactNode> = {
  workspace_invite: <UserPlus className="h-4 w-4 text-emerald-500" />,
  workspace_comment: <MessageSquare className="h-4 w-4 text-blue-500" />,
  mention: <AtSign className="h-4 w-4 text-purple-500" />,
  workspace_assigned: <UserPlus className="h-4 w-4 text-blue-500" />,
  workspace_deadline: <Clock className="h-4 w-4 text-amber-500" />,
};

// Full-height notifications panel that takes over the sidebar body (Notion's
// Inbox). Not a popover — the sidebar swaps its tree for this when the Inbox
// tab is active. Groups by This week / Older.
export function WorkspaceInboxPanel({
  onReadChange,
}: {
  // Lets the sidebar keep its unread badge in sync as items are read here.
  onReadChange?: (unread: number) => void;
}) {
  const router = useRouter();
  const [items, setItems] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);

  const unread = items.filter((n) => !n.is_read).length;

  useEffect(() => {
    onReadChange?.(unread);
  }, [unread, onReadChange]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getNotifications({ limit: 40 })
      .then(({ notifications }) => {
        if (!cancelled) setItems(notifications);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleClick = (n: Notification) => {
    if (!n.is_read) {
      void markAsRead(n.id);
      setItems((prev) =>
        prev.map((x) => (x.id === n.id ? { ...x, is_read: true } : x)),
      );
    }
    if (n.link) router.push(n.link);
  };

  const handleMarkAll = () => {
    void markAllAsRead();
    setItems((prev) => prev.map((x) => ({ ...x, is_read: true })));
  };

  const weekAgo = Date.now() - 7 * 86_400_000;
  const thisWeek = items.filter(
    (n) => new Date(n.created_at).getTime() >= weekAgo,
  );
  const older = items.filter((n) => new Date(n.created_at).getTime() < weekAgo);

  const Row = (n: Notification) => (
    <button
      key={n.id}
      onClick={() => handleClick(n)}
      className="flex w-full items-start gap-2.5 rounded-md px-2 py-2 text-left transition-colors hover:bg-muted/50"
    >
      <span className="mt-0.5 shrink-0">
        {TYPE_ICON[n.type] || <Bell className="h-4 w-4 text-muted-foreground" />}
      </span>
      <span className="min-w-0 flex-1">
        <span
          className={
            "block text-sm leading-snug " +
            (!n.is_read ? "font-medium text-foreground" : "text-muted-foreground")
          }
        >
          {n.title}
        </span>
        {n.body && (
          <span className="mt-0.5 block truncate text-xs text-muted-foreground">
            {n.body}
          </span>
        )}
        <span className="mt-1 block text-[11px] text-muted-foreground/70">
          {formatDistanceToNow(n.created_at)}
        </span>
      </span>
      {!n.is_read && (
        <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary" />
      )}
    </button>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between px-3 py-2">
        <span className="text-sm font-semibold">Inbox</span>
        {unread > 0 && (
          <button
            onClick={handleMarkAll}
            title="Mark all as read"
            className="flex items-center gap-1 rounded px-1.5 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <CheckCheck className="h-3.5 w-3.5" /> Mark all read
          </button>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
        {loading ? (
          <div className="px-2 py-8 text-center text-xs text-muted-foreground">
            Loading…
          </div>
        ) : items.length === 0 ? (
          // "Cordoned-off / nothing to see here" — two crossed caution-tape
          // bands to represent the emptiness. Theme-aware: the diagonal hazard
          // stripes are built from --muted-foreground so it works on any theme
          // (no hardcoded yellow that breaks in dark mode).
          <div className="flex flex-col items-center px-4 py-12">
            <div className="relative flex h-24 w-full max-w-[230px] items-center justify-center">
              {[
                { rot: 18, text: "", z: 1 }, // back strip — stripes only
                { rot: -18, text: "Nothing here", z: 2 }, // front strip — labelled
              ].map((band, i) => (
                <div
                  key={i}
                  className="absolute left-0 right-0 top-1/2 flex items-center justify-center py-2 text-[11px] font-bold uppercase tracking-[0.2em] text-foreground/80 shadow-sm"
                  style={{
                    transform: `translateY(-50%) rotate(${band.rot}deg)`,
                    zIndex: band.z,
                    backgroundColor: "hsl(var(--muted))",
                    backgroundImage:
                      "repeating-linear-gradient(45deg, hsl(var(--muted-foreground) / 0.22) 0 8px, transparent 8px 16px)",
                    border: "1px solid hsl(var(--border))",
                  }}
                >
                  {band.text}
                </div>
              ))}
            </div>
            <div className="mt-2 text-sm font-medium text-foreground">
              Inbox zero
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              No notifications — it's quiet in here.
            </div>
          </div>
        ) : (
          <>
            {thisWeek.length > 0 && (
              <>
                <div className="px-2 pb-1 pt-2 text-[11px] uppercase tracking-wide text-muted-foreground/70">
                  This week
                </div>
                {thisWeek.map(Row)}
              </>
            )}
            {older.length > 0 && (
              <>
                <div className="px-2 pb-1 pt-3 text-[11px] uppercase tracking-wide text-muted-foreground/70">
                  Older
                </div>
                {older.map(Row)}
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
