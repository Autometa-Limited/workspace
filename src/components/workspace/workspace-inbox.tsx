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
import { CautionTapeEmpty } from "./caution-tape-empty";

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
          <CautionTapeEmpty
            title="Inbox zero"
            caption="No notifications — it's quiet in here."
          />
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
