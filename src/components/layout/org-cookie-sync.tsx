"use client";

import { useEffect, useRef } from "react";
import { syncOrgSelection } from "@/lib/actions/organizations";

interface OrgCookieSyncProps {
  orgId: string;
  orgSlug: string;
}

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(
    new RegExp(
      "(^|; )" + name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "=([^;]*)",
    ),
  );
  return match ? decodeURIComponent(match[2]) : null;
}

/**
 * Syncs the org selection cookie ONLY when it actually differs from the URL.
 *
 * Calling a server action triggers Next.js to revalidate the current route —
 * that was firing on every navigation and adding an extra RSC roundtrip per
 * page load. Skipping the call when the cookie already matches eliminates that.
 */
/**
 * Tab-local memo of which org ids have been synced in this session. Server
 * actions trigger a route revalidation, so we only want to pay that cost once
 * per tab-org pair.
 */
const SYNC_KEY = "synced_org_ids";

function hasSyncedInSession(orgId: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.sessionStorage.getItem(SYNC_KEY);
    const list = raw ? (JSON.parse(raw) as string[]) : [];
    return list.includes(orgId);
  } catch {
    return false;
  }
}

function markSyncedInSession(orgId: string) {
  if (typeof window === "undefined") return;
  try {
    const raw = window.sessionStorage.getItem(SYNC_KEY);
    const list = raw ? (JSON.parse(raw) as string[]) : [];
    if (!list.includes(orgId)) {
      list.push(orgId);
      window.sessionStorage.setItem(SYNC_KEY, JSON.stringify(list));
    }
  } catch {
    // sessionStorage unavailable — fall through without tracking
  }
}

export function OrgCookieSync({ orgId, orgSlug }: OrgCookieSyncProps) {
  const synced = useRef(false);

  useEffect(() => {
    if (synced.current) return;
    synced.current = true;

    // Fast path: slug cookie matches URL AND we've already synced this org id
    // in the current tab → no need to call the server action (which otherwise
    // triggers a full RSC revalidation).
    const currentSlug = readCookie("selected_org_slug");
    if (currentSlug === orgSlug && hasSyncedInSession(orgId)) return;

    // Mark BEFORE the server action to prevent a race condition:
    // syncOrgSelection sets cookies → Next.js invalidates router cache →
    // new OrgCookieSync mounts before .then() runs → calls server action again → loop.
    markSyncedInSession(orgId);

    syncOrgSelection(orgId, orgSlug).catch((err) => {
      console.error(err);
      // Unmark on failure so next mount can retry
      try {
        const raw = window.sessionStorage.getItem(SYNC_KEY);
        const list = raw ? (JSON.parse(raw) as string[]) : [];
        window.sessionStorage.setItem(
          SYNC_KEY,
          JSON.stringify(list.filter((id) => id !== orgId)),
        );
      } catch {
        // ignore
      }
    });
  }, [orgId, orgSlug]);

  return null;
}
