"use client";

import { createContext, useState } from "react";
import { WorkspaceHeader } from "./workspace-header";
import { PageHistory } from "./page-history";
import { WorkspaceRecentTracker } from "./workspace-recent-tracker";
import type { PageCustomize } from "@/lib/actions/workspace";

// Shared between WorkspaceHeader (which renders the breadcrumb) and
// WorkspacePageClient (which owns the title input). When the user edits
// the title we want the breadcrumb to update on the same tick — without
// waiting for updatePageTitle + router.refresh to round-trip and re-run
// every server fetch on the route. The provider lives in the common
// parent so the header and the editor read/write the same state.
export const PageTitleOverrideContext = createContext<{
  title: string | null;
  setTitle: (next: string | null) => void;
}>({ title: null, setTitle: () => {} });

interface TeamspaceNode {
  id: string | null;
  name: string;
  icon: string | null;
  pages: {
    id: string;
    title: string;
    page_type: string;
    icon: string | null;
  }[];
}

interface FavoritePage {
  id: string;
  title: string;
  icon: string | null;
  page_type: string;
}

interface WorkspacePageLayoutProps {
  orgSlug: string;
  pageId: string;
  pageIcon?: string | null;
  pageType: string;
  breadcrumbs: { id: string; title: string; icon?: string | null }[];
  teamspaces?: TeamspaceNode[];
  currentTeamspaceName?: string;
  currentTeamspaceIcon?: string | null;
  currentTeamspaceId?: string | null;
  members?: { id: string; name: string }[];
  currentUserId?: string;
  favorites?: FavoritePage[];
  isFavorited?: boolean;
  isLocked?: boolean;
  customize?: PageCustomize | null;
  children: React.ReactNode;
}

export function WorkspacePageLayout({
  orgSlug,
  pageId,
  pageIcon,
  pageType,
  breadcrumbs,
  teamspaces,
  currentTeamspaceName,
  currentTeamspaceIcon,
  currentTeamspaceId,
  members,
  currentUserId,
  favorites,
  isFavorited,
  isLocked,
  customize,
  children,
}: WorkspacePageLayoutProps) {
  const [historyOpen, setHistoryOpen] = useState(false);
  const [titleOverride, setTitleOverride] = useState<string | null>(null);

  // Current page's title for the recents tracker — breadcrumbs always end
  // with the page itself, so the last crumb is the source of truth. The
  // optimistic override wins so the recents tracker also sees the new
  // title on the same tick the user blurs the input.
  const currentCrumb = breadcrumbs[breadcrumbs.length - 1];
  const effectiveCurrentTitle =
    titleOverride ?? currentCrumb?.title ?? "Untitled";

  // Splice the override into the last breadcrumb so WorkspaceHeader renders
  // the new title immediately, without waiting for the server round-trip.
  const effectiveBreadcrumbs =
    titleOverride && currentCrumb
      ? [...breadcrumbs.slice(0, -1), { ...currentCrumb, title: titleOverride }]
      : breadcrumbs;

  return (
    <PageTitleOverrideContext.Provider
      value={{ title: titleOverride, setTitle: setTitleOverride }}
    >
      <div className="flex flex-col h-full">
        <WorkspaceRecentTracker
          orgSlug={orgSlug}
          page={{
            id: pageId,
            title: effectiveCurrentTitle,
            icon: pageIcon ?? currentCrumb?.icon ?? null,
            page_type:
              pageType === "database_row"
                ? "database_row"
                : pageType === "database"
                  ? "database"
                  : "page",
          }}
        />
        <WorkspaceHeader
          orgSlug={orgSlug}
          pageId={pageId}
          pageIcon={pageIcon}
          pageType={pageType}
          breadcrumbs={effectiveBreadcrumbs}
          teamspaces={teamspaces}
          currentTeamspaceName={currentTeamspaceName}
          currentTeamspaceIcon={currentTeamspaceIcon}
          currentTeamspaceId={currentTeamspaceId}
          members={members}
          currentUserId={currentUserId}
          favorites={favorites}
          isFavorited={isFavorited}
          isLocked={isLocked}
          customize={customize}
          onToggleHistory={() => setHistoryOpen((o) => !o)}
        />
        <div className="flex-1 overflow-hidden flex">
          <div className="flex-1 overflow-hidden">{children}</div>
          {pageType !== "database" && (
            <PageHistory
              pageId={pageId}
              open={historyOpen}
              onClose={() => setHistoryOpen(false)}
            />
          )}
        </div>
      </div>
    </PageTitleOverrideContext.Provider>
  );
}
