"use client";

import { useEffect } from "react";

// Fire-and-forget client component. Mounted inside WorkspacePageLayout
// for every workspace page render; writes a small "recently viewed"
// list to localStorage so the Cmd+K palette can surface it above the
// broader search results. Stored per-org so switching orgs doesn't
// leak pages across them.

const RECENTS_MAX = 10;

export interface WorkspaceRecent {
  id: string;
  title: string;
  icon: string | null;
  page_type: "page" | "database" | "database_row";
  at: number;
}

export function recentsStorageKey(orgSlug: string) {
  return `workspace:recents:${orgSlug}`;
}

export function readWorkspaceRecents(orgSlug: string): WorkspaceRecent[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(recentsStorageKey(orgSlug));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as WorkspaceRecent[];
    if (!Array.isArray(parsed)) return [];
    return parsed;
  } catch {
    return [];
  }
}

export function WorkspaceRecentTracker({
  orgSlug,
  page,
}: {
  orgSlug: string;
  page: {
    id: string;
    title: string;
    icon: string | null;
    page_type: "page" | "database" | "database_row";
  };
}) {
  useEffect(() => {
    if (!page.id) return;
    try {
      const key = recentsStorageKey(orgSlug);
      const existing = readWorkspaceRecents(orgSlug).filter(
        (r) => r.id !== page.id,
      );
      const next: WorkspaceRecent[] = [
        {
          id: page.id,
          title: page.title || "Untitled",
          icon: page.icon,
          page_type: page.page_type,
          at: Date.now(),
        },
        ...existing,
      ].slice(0, RECENTS_MAX);
      window.localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // localStorage can throw (private-mode Safari, quota) — drop it.
    }
  }, [orgSlug, page.id, page.title, page.icon, page.page_type]);

  return null;
}
