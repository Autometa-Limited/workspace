"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Bell,
  CheckCheck,
  ClipboardList,
  Clock,
  ShieldAlert,
  ShieldCheck,
  Play,
  CheckCircle2,
  FileEdit,
  BarChart3,
  UserPlus,
} from "lucide-react";
import { useRouter, usePathname } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  getUnreadCount,
  getRecentNotifications,
  markAsRead,
  markAllAsRead,
} from "@/lib/actions/notifications";
import { createClient } from "@/lib/supabase/client";
import { useUserSafe } from "@/contexts/user-context";
import type { Notification } from "@/lib/types/notifications";
import { formatDistanceToNow } from "@/lib/utils";

const TYPE_ICONS: Record<string, React.ReactNode> = {
  task_assigned: <ClipboardList className="h-4 w-4 text-blue-500" />,
  task_due_soon: <Clock className="h-4 w-4 text-red-500" />,
  blocker_created: <ShieldAlert className="h-4 w-4 text-red-500" />,
  blocker_assigned: <ShieldAlert className="h-4 w-4 text-orange-500" />,
  blocker_resolved: <ShieldCheck className="h-4 w-4 text-green-500" />,
  sprint_starting: <Play className="h-4 w-4 text-purple-500" />,
  sprint_completed: <CheckCircle2 className="h-4 w-4 text-green-600" />,
  standup_reminder: <FileEdit className="h-4 w-4 text-amber-500" />,
  standup_summary: <BarChart3 className="h-4 w-4 text-indigo-500" />,
  workspace_invite: <UserPlus className="h-4 w-4 text-emerald-500" />,
};

export function NotificationBell() {
  const router = useRouter();
  const pathname = usePathname();
  const userCtx = useUserSafe();
  const user = userCtx?.user ?? null;
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  // Fetch unread count once on mount (no polling)
  useEffect(() => {
    getUnreadCount().then(setUnreadCount);
  }, []);

  // Subscribe to new notifications via Supabase Realtime — replaces polling.
  // One persistent websocket, zero auth/DB calls until a notification arrives.
  useEffect(() => {
    if (!user?.id) return;

    const supabase = createClient();
    const channel = supabase
      .channel("notifications-bell")
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "notifications",
          filter: `person_id=eq.${user.id}`,
        },
        () => {
          setUnreadCount((prev) => prev + 1);
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user?.id]);

  // Fetch recent notifications when popover opens
  useEffect(() => {
    if (open) {
      setLoading(true);
      getRecentNotifications(10, true).then((data) => {
        setNotifications(data);
        setLoading(false);
      });
    }
  }, [open]);

  const handleMarkAsRead = async (id: string) => {
    await markAsRead(id);
    setNotifications((prev) => prev.filter((n) => n.id !== id));
    setUnreadCount((prev) => Math.max(0, prev - 1));
  };

  const handleMarkAllAsRead = async () => {
    await markAllAsRead();
    setNotifications([]);
    setUnreadCount(0);
  };

  // Extract org prefix from current path (e.g., /org/autometa)
  const getOrgPrefix = useCallback(() => {
    const match = pathname.match(/^(\/org\/[^/]+)/);
    return match ? match[1] : "";
  }, [pathname]);

  const handleClick = (notification: Notification) => {
    if (!notification.is_read) {
      markAsRead(notification.id);
      setNotifications((prev) => prev.filter((n) => n.id !== notification.id));
      setUnreadCount((prev) => Math.max(0, prev - 1));
    }
    if (notification.link) {
      setOpen(false);
      // If link is relative (e.g. /tasks/abc), prepend org prefix
      const href = notification.link.startsWith("/org/")
        ? notification.link
        : `${getOrgPrefix()}${notification.link}`;
      router.push(href);
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          suppressHydrationWarning
        >
          <Bell className="h-5 w-5" />
          {unreadCount > 0 && (
            <span className="absolute -top-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-destructive text-[10px] font-medium text-destructive-foreground">
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 p-0" align="end">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <h4 className="text-sm font-semibold">Notifications</h4>
          {unreadCount > 0 && (
            <Button
              variant="ghost"
              size="sm"
              className="h-auto px-2 py-1 text-xs text-muted-foreground"
              onClick={handleMarkAllAsRead}
            >
              <CheckCheck className="mr-1 h-3 w-3" />
              Mark all as read
            </Button>
          )}
        </div>

        <div className="max-h-80 overflow-y-auto">
          {loading ? (
            <div className="px-4 py-8 text-center text-sm text-muted-foreground">
              Loading...
            </div>
          ) : notifications.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-muted-foreground">
              No notifications
            </div>
          ) : (
            notifications.map((notification) => (
              <button
                key={notification.id}
                className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/50 ${
                  !notification.is_read ? "bg-muted/30" : ""
                }`}
                onClick={() => handleClick(notification)}
              >
                <span className="mt-0.5">
                  {TYPE_ICONS[notification.type] || (
                    <Bell className="h-4 w-4 text-muted-foreground" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p
                    className={`text-sm ${!notification.is_read ? "font-medium" : "text-muted-foreground"}`}
                  >
                    {notification.title}
                  </p>
                  {notification.body && (
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                      {notification.body}
                    </p>
                  )}
                  <p className="mt-1 text-xs text-muted-foreground">
                    {formatDistanceToNow(notification.created_at)}
                  </p>
                </div>
                {!notification.is_read && (
                  <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-primary" />
                )}
              </button>
            ))
          )}
        </div>

        {notifications.length > 0 && (
          <button
            className="flex w-full items-center justify-center border-t px-4 py-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
            onClick={() => {
              setOpen(false);
              router.push(`${getOrgPrefix()}/notifications`);
            }}
          >
            View all notifications
          </button>
        )}
      </PopoverContent>
    </Popover>
  );
}
