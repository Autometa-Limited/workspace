"use client";

import { useCallback, useEffect, useState } from "react";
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
  getUnreadCount,
  markAsRead,
  markAllAsRead,
} from "@/lib/workspace/notify";
import type { Notification } from "@/lib/types/notifications";
import { cn, formatDistanceToNow } from "@/lib/utils";
import { CautionTapeEmpty } from "./caution-tape-empty";

const TYPE_ICON: Record<string, React.ReactNode> = {
  workspace_invite: <UserPlus className="h-4 w-4 text-emerald-500" />,
  workspace_comment: <MessageSquare className="h-4 w-4 text-blue-500" />,
  mention: <AtSign className="h-4 w-4 text-purple-500" />,
  workspace_assigned: <UserPlus className="h-4 w-4 text-blue-500" />,
  workspace_deadline: <Clock className="h-4 w-4 text-amber-500" />,
};

const PAGE = 20;
type Tab = "unread" | "read";

// Full-height notifications panel that takes over the sidebar body (Notion's
// Inbox). Two tabs — Unread / Read — each paginated with a "Load more" button
// (the server returns a `total` so we know when to stop). Read items stay
// visible under the Read tab even after they've been opened. Groups by
// This week / Older.
export function WorkspaceInboxPanel({
  onReadChange,
}: {
  // Lets the sidebar keep its unread badge in sync as items are read here.
  onReadChange?: (unread: number) => void;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("unread");
  const [items, setItems] = useState<Notification[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  // Unread badge is the server's authoritative count, not derived from the
  // currently-loaded page (the Read tab has no unread items to count).
  const refreshUnread = useCallback(() => {
    getUnreadCount().then((c) => {
      setUnreadCount(c);
      onReadChange?.(c);
    });
  }, [onReadChange]);

  useEffect(() => {
    refreshUnread();
  }, [refreshUnread]);

  // (Re)load page 1 whenever the tab changes.
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setItems([]);
    getNotifications({ isRead: tab === "read", limit: PAGE, offset: 0 })
      .then(({ notifications, total }) => {
        if (cancelled) return;
        setItems(notifications);
        setTotal(total);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tab]);

  const loadMore = () => {
    setLoadingMore(true);
    getNotifications({ isRead: tab === "read", limit: PAGE, offset: items.length })
      .then(({ notifications, total }) => {
        setItems((prev) => [...prev, ...notifications]);
        setTotal(total);
      })
      .finally(() => setLoadingMore(false));
  };

  const handleClick = (n: Notification) => {
    if (!n.is_read) {
      void markAsRead(n.id);
      setItems((prev) =>
        prev.map((x) => (x.id === n.id ? { ...x, is_read: true } : x)),
      );
      refreshUnread();
    }
    if (n.link) router.push(n.link);
  };

  const handleMarkAll = () => {
    void markAllAsRead().then(() => {
      refreshUnread();
      // On the Unread tab everything just became read → reload so the list
      // reflects the now-empty unread set (and Read tab will pick them up).
      if (tab === "unread") {
        setItems([]);
        setTotal(0);
      } else {
        setItems((prev) => prev.map((x) => ({ ...x, is_read: true })));
      }
    });
  };

  const weekAgo = Date.now() - 7 * 86_400_000;
  const thisWeek = items.filter(
    (n) => new Date(n.created_at).getTime() >= weekAgo,
  );
  const older = items.filter((n) => new Date(n.created_at).getTime() < weekAgo);
  const hasMore = items.length < total;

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
          className={cn(
            "block text-sm leading-snug",
            !n.is_read
              ? "font-medium text-foreground"
              : "text-muted-foreground",
          )}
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
        {unreadCount > 0 && (
          <button
            onClick={handleMarkAll}
            title="Mark all as read"
            className="flex items-center gap-1 rounded px-1.5 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <CheckCheck className="h-3.5 w-3.5" /> Mark all read
          </button>
        )}
      </div>

      {/* Tabs: Unread / Read */}
      <div className="flex gap-1 px-3 pb-2">
        {(["unread", "read"] as Tab[]).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={cn(
              "flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium capitalize transition-colors",
              tab === t
                ? "bg-muted text-foreground"
                : "text-muted-foreground hover:bg-muted/50",
            )}
          >
            {t}
            {t === "unread" && unreadCount > 0 && (
              <span className="rounded-full bg-primary px-1.5 text-[10px] font-semibold leading-4 text-primary-foreground">
                {unreadCount}
              </span>
            )}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex min-h-0 flex-1 items-center justify-center px-2 text-xs text-muted-foreground">
          Loading…
        </div>
      ) : items.length === 0 ? (
        // Empty/design state — centred and NON-scrolling. The caution-tape art
        // is the whole content; a scrollbar over it (when it's a touch taller
        // than the body) looked broken. overflow-hidden keeps it scroll-free.
        <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden px-2">
          <CautionTapeEmpty
            title={tab === "unread" ? "All caught up" : "Nothing here yet"}
            caption={
              tab === "unread"
                ? "No unread notifications — it's quiet in here."
                : "No read messages yet."
            }
          />
        </div>
      ) : (
        // Message list — scrolls ONLY when the messages overflow.
        <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-2 pb-4">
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
          {hasMore && (
            <button
              onClick={loadMore}
              disabled={loadingMore}
              className="mt-2 w-full rounded-md border border-dashed border-border px-3 py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted disabled:opacity-50"
            >
              {loadingMore
                ? "Loading…"
                : `Load more (${items.length} of ${total})`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
