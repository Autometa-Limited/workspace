"use client";

import { createContext, useContext, useEffect, useState, memo } from "react";
import { useRouter } from "next/navigation";
import { createReactBlockSpec } from "@blocknote/react";
import { FileText } from "@phosphor-icons/react/dist/csr/FileText";
import { Database as DatabaseIcon } from "@phosphor-icons/react/dist/csr/Database";
import { CircleNotch as Loader2 } from "@phosphor-icons/react/dist/csr/CircleNotch";
import { getWorkspacePage } from "@/lib/actions/workspace";
import { workspacePageHref } from "@/lib/utils/page-slug";
import { RenderStoredIcon } from "./render-stored-icon";
import { getPendingPageCreate } from "@/lib/workspace/pending-page-creates";
import { useGlobalLoading } from "@/components/ui/global-loading-bar";

function DefaultPageIcon({
  pageType,
  className,
}: {
  pageType?: string;
  className?: string;
}) {
  if (pageType === "database" || pageType === "database_row") {
    return <DatabaseIcon className={className} />;
  }
  return <FileText className={className} />;
}

// Context that lets the block know which org we're rendering in (for the link
// target) and supplies a snapshot of pages it can use without an extra fetch.
//
// orgId is the canonical org for the current page render — passed through to
// getWorkspacePage on the SWR refetch so cross-org navigation (a multi-org
// member viewing AI Labs while their cookie still points at Autometa) doesn't
// silently return null and leave the card stuck on "Untitled".
export const PageLinkContext = createContext<{
  orgSlug: string;
  orgId?: string;
  pages?: { id: string; title: string; icon: string | null }[];
}>({ orgSlug: "" });

const PageLinkRenderer = memo(function PageLinkRenderer({
  pageId,
  storedTitle,
  storedIcon,
}: {
  pageId: string;
  storedTitle: string;
  storedIcon: string;
}) {
  const ctx = useContext(PageLinkContext);
  const router = useRouter();
  const loading = useGlobalLoading();

  const cached = ctx.pages?.find((p) => p.id === pageId);
  // Seed from the cached snapshot, else the title the /page command stamped
  // into the block props ("New page"). Either way the card paints a real
  // label instantly — no "Loading…" flicker, no fetch needed before first
  // paint. This is why the block is robust even if the round-trip is slow
  // or the page row isn't committed yet.
  const initialTitle = cached?.title ?? (storedTitle || null);
  const [liveTitle, setLiveTitle] = useState<string | null>(initialTitle);
  const [liveIcon, setLiveIcon] = useState<string | null>(
    cached?.icon ?? (storedIcon || null),
  );
  const [pageType, setPageType] = useState<string | undefined>(undefined);
  const [deleted, setDeleted] = useState(false);
  const [fetching, setFetching] = useState(initialTitle === null);

  useEffect(() => {
    if (!pageId) return;
    let cancelled = false;
    void (async () => {
      // If this link came from a /page slash command, its pageId is the
      // optimistic id and createPage may still be in flight — its row isn't
      // in the DB yet. Wait for the create to settle first; the stored title
      // shows meanwhile. This is what stops the getWorkspacePage retry storm
      // that made block-level page links slow before (the reason they were
      // reverted to inline mentions on 2026-06-03).
      const pendingCreate = getPendingPageCreate(pageId);
      if (pendingCreate) {
        try {
          await pendingCreate;
        } catch {
          if (!cancelled) setFetching(false);
          return;
        }
        if (cancelled) return;
      }
      // Single-shot, NO retry: after the create has settled the row resolves
      // on the one hop. A null answer is NOT treated as "deleted" — it can be
      // a transient miss, and blanking a real, fresh link is worse than a
      // briefly-stale title — so we keep the stored/cached label. Only an
      // explicit archive flag flips the card to its deleted state.
      const p = await getWorkspacePage(pageId, ctx.orgId, { retry: false });
      if (cancelled) return;
      setFetching(false);
      if (!p) return;
      if ((p as unknown as { is_archived?: boolean }).is_archived) {
        setDeleted(true);
        return;
      }
      setLiveTitle(p.title);
      setLiveIcon(p.icon ?? null);
      setPageType((p as unknown as { page_type?: string }).page_type);
    })();
    return () => {
      cancelled = true;
    };
  }, [pageId, ctx.orgId]);

  const displayTitle = liveTitle ?? storedTitle ?? "New page";

  const navigate = async () => {
    if (!pageId || !ctx.orgSlug || deleted) return;
    // If createPage is still in flight (link clicked right after /page),
    // await it before pushing so the destination route doesn't 404 on a row
    // that's about to exist. The global loading bar covers the wait so the
    // click never reads as frozen.
    const pending = getPendingPageCreate(pageId);
    if (pending) await loading.withLoading(pending);
    loading.start();
    router.push(
      workspacePageHref(ctx.orgSlug, {
        id: pageId,
        title: displayTitle,
        page_type: pageType,
      } as Parameters<typeof workspacePageHref>[1]),
    );
    // Backstop: the provider's pathname-change effect also resets the bar.
    setTimeout(() => loading.done(), 800);
  };

  // Card styling matches the parent's sub-pages grid in
  // workspace-page-client so a pageLink block inserted mid-document and the
  // auto-rendered child-page grid read as one coherent UI surface.
  const cardClass =
    "flex items-center gap-2 px-3 py-2 my-0.5 rounded-md border border-border/50 bg-muted/20 transition-colors group/page-link no-underline";

  if (!pageId) {
    return (
      <div className={`${cardClass} text-sm text-muted-foreground/60 italic`}>
        Empty page link
      </div>
    );
  }

  if (deleted) {
    return (
      <div className={`${cardClass} text-sm text-muted-foreground/50 italic`}>
        <FileText className="h-4 w-4 shrink-0" />
        Deleted page
      </div>
    );
  }

  if (fetching && liveTitle === null) {
    return (
      <div className={`${cardClass} text-sm text-muted-foreground/60`}>
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading…
      </div>
    );
  }

  return (
    <div
      role="link"
      tabIndex={0}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        void navigate();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          void navigate();
        }
      }}
      className={`${cardClass} cursor-pointer hover:bg-muted/50 hover:border-border/80`}
    >
      <span className="shrink-0 inline-flex items-center text-muted-foreground/70">
        {liveIcon ? (
          <RenderStoredIcon value={liveIcon} size={16} />
        ) : (
          <DefaultPageIcon pageType={pageType} className="h-4 w-4" />
        )}
      </span>
      <span className="text-sm font-normal leading-snug truncate text-foreground/80 group-hover/page-link:text-foreground">
        {displayTitle}
      </span>
    </div>
  );
});

export const PageLinkBlock = createReactBlockSpec(
  {
    type: "pageLink" as const,
    propSchema: {
      pageId: { default: "" },
      // Title/icon stamped at insert time so the card paints instantly
      // without waiting on a fetch (mirrors the inline pageMention props).
      pageTitle: { default: "" },
      pageIcon: { default: "" },
    },
    content: "none",
  },
  {
    render: (props) => {
      const { pageId, pageTitle, pageIcon } = props.block.props;
      return (
        <div
          contentEditable={false}
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          className="my-0"
        >
          <PageLinkRenderer
            pageId={pageId}
            storedTitle={pageTitle}
            storedIcon={pageIcon}
          />
        </div>
      );
    },
  },
);
