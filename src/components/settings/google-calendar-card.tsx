"use client";

/**
 * "Connect Google Calendar" card for Settings → Integrations.
 *
 * Self-contained: fetches its own status on mount + after the OAuth
 * redirect returns. Doesn't need props threaded from the parent
 * IntegrationsClient, so it can drop into the page server-side
 * without touching that big legacy form.
 */

import { useEffect, useState, useTransition } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Calendar, CheckCircle2, AlertTriangle } from "lucide-react";
import {
  getMyGoogleCalendarStatus,
  disconnectGoogleCalendar,
  type GoogleCalendarStatus,
} from "@/lib/actions/google-calendar";

interface GoogleCalendarCardProps {
  orgSlug: string;
}

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return "—";
  }
}

export function GoogleCalendarCard({ orgSlug }: GoogleCalendarCardProps) {
  const [status, setStatus] = useState<GoogleCalendarStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [, startTransition] = useTransition();
  const search = useSearchParams();
  const router = useRouter();

  // OAuth callback redirects back with ?google_calendar=connected
  // or ?google_calendar=error&reason=... — surface either inline.
  const callbackResult = search?.get("google_calendar") ?? null;
  const callbackReason = search?.get("reason") ?? null;

  const refresh = () => {
    setLoading(true);
    getMyGoogleCalendarStatus()
      .then((s) => {
        setStatus(s);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  };

  useEffect(() => {
    refresh();
  }, [callbackResult]);

  const handleConnect = () => {
    window.location.href = `/api/auth/google-calendar/start?org=${encodeURIComponent(orgSlug)}`;
  };

  const handleDisconnect = () => {
    if (!confirm("Disconnect your Google Calendar? Future row changes won't sync.")) return;
    startTransition(async () => {
      await disconnectGoogleCalendar();
      router.refresh();
      refresh();
    });
  };

  const connected = !!status?.connected;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Calendar className="h-5 w-5" />
              Google Calendar
            </CardTitle>
            <CardDescription className="mt-1">
              Sync rows from databases with a calendar view to your Google
              Calendar. One-way (workspace → Google).
            </CardDescription>
          </div>
          {connected && (
            <span className="inline-flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400 font-medium">
              <CheckCircle2 className="h-4 w-4" />
              Connected
            </span>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {callbackResult === "connected" && (
          <div className="rounded-md bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 px-3 py-2 text-sm text-emerald-800 dark:text-emerald-200">
            Connected! Future row changes will sync to your Google Calendar.
          </div>
        )}
        {callbackResult === "error" && (
          <div className="rounded-md bg-destructive/10 border border-destructive/30 px-3 py-2 text-sm text-destructive flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>
              Connection failed{callbackReason ? `: ${callbackReason}` : ""}. Try again.
            </span>
          </div>
        )}

        {loading ? (
          <div className="text-sm text-muted-foreground">Checking status…</div>
        ) : connected ? (
          <>
            <div className="text-sm space-y-1">
              <div>
                <span className="text-muted-foreground">Account:</span>{" "}
                <span className="font-medium">{status?.email ?? "Unknown"}</span>
              </div>
              <div>
                <span className="text-muted-foreground">Connected:</span>{" "}
                {formatDate(status?.connectedAt ?? null)}
              </div>
              {status?.lastUsedAt && (
                <div>
                  <span className="text-muted-foreground">Last sync:</span>{" "}
                  {formatDate(status.lastUsedAt)}
                </div>
              )}
              {status?.lastSyncError && (
                <div className="text-destructive text-xs mt-2">
                  Last sync error: {status.lastSyncError}
                </div>
              )}
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={handleConnect}>
                Reconnect
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={handleDisconnect}
                className="text-destructive hover:text-destructive"
              >
                Disconnect
              </Button>
            </div>
          </>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              Connect your Google account to mirror calendar-view database rows
              as events in your personal calendar. Read/write Calendar access
              only — no other data is accessed.
            </p>
            <Button onClick={handleConnect} size="sm">
              Connect Google Calendar
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
