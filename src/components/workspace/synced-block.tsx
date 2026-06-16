"use client";

// Custom BlockNote block type for Notion-style synced blocks.
//
// Visual: a card with a "Synced from <Page>" header + inline preview
// of the source. The whole card surface navigates to the source on
// click; a small ⋯ menu in the top-right exposes "Open source",
// "Copy source link", and "Break sync" — the last two so users can
// detach a reference without leaving the page.
//
// Why a card vs full inline rendering: BlockNote doesn't natively
// recurse-render children of custom blocks. Phase 4 will swap this
// for a true inline render (BlockNote's PartialBlock renderer) plus
// Yjs binding so edits at a reference propagate to the original;
// for v1 we ship the navigation-and-link UX which is functionally
// complete (users can read + edit via the source).

import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  memo,
} from "react";
import { useRouter } from "next/navigation";
import { createReactBlockSpec } from "@blocknote/react";
import Link from "next/link";
import { Link as LinkIcon } from "@phosphor-icons/react/dist/csr/Link";
import { CircleNotch as Loader2 } from "@phosphor-icons/react/dist/csr/CircleNotch";
import { DotsThreeVertical } from "@phosphor-icons/react/dist/csr/DotsThreeVertical";
import { ArrowSquareOut } from "@phosphor-icons/react/dist/csr/ArrowSquareOut";
import { LinkSimple } from "@phosphor-icons/react/dist/csr/LinkSimple";
import { LinkBreak } from "@phosphor-icons/react/dist/csr/LinkBreak";
import { getWorkspacePage } from "@/lib/actions/workspace";
import { breakSync } from "@/lib/actions/synced-blocks";
import { workspacePageHref } from "@/lib/utils/page-slug";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import { useConfirm } from "./confirm-dialog";

// Reuses the org slug from PageLinkContext at the consumer site, but
// kept independent here so this block can be rendered in contexts that
// don't use the page-link block (e.g. preview surfaces).
export const SyncedBlockContext = createContext<{
  orgSlug: string;
}>({ orgSlug: "" });

interface OriginalBlockMeta {
  pageId: string;
  pageTitle: string | null;
  pageType: string | null;
  blockType: string | null;
  preview: string | null;
}

/**
 * Walk a BlockNote-shaped node tree and pull a short preview string.
 * Used for the card header so users can tell at a glance which
 * synced block they're looking at without navigating away. Stops at
 * 80 chars of plain text — enough for a one-liner.
 */
function extractPreview(content: unknown): string {
  if (!content || !Array.isArray(content)) return "";
  const parts: string[] = [];
  for (const item of content) {
    if (typeof item === "object" && item !== null && "text" in item) {
      parts.push(String((item as { text: unknown }).text ?? ""));
    }
    if (parts.join(" ").length >= 80) break;
  }
  return parts.join(" ").slice(0, 80);
}

const SyncedBlockRenderer = memo(function SyncedBlockRenderer({
  referenceBlockId,
  syncedFromBlockId,
}: {
  referenceBlockId: string;
  syncedFromBlockId: string;
}) {
  const ctx = useContext(SyncedBlockContext);
  const router = useRouter();
  const confirm = useConfirm();
  const [meta, setMeta] = useState<OriginalBlockMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    if (!syncedFromBlockId) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);

    fetch(`/api/synced-block-meta?id=${encodeURIComponent(syncedFromBlockId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then(
        async (
          data: {
            pageId?: string;
            blockType?: string;
            content?: unknown;
          } | null,
        ) => {
          if (cancelled) return;
          if (!data || !data.pageId) {
            setMissing(true);
            return;
          }
          const page = await getWorkspacePage(data.pageId);
          if (cancelled) return;
          setMeta({
            pageId: data.pageId,
            pageTitle: page?.title ?? null,
            pageType:
              (page as { page_type?: string } | null)?.page_type ?? null,
            blockType: data.blockType ?? null,
            preview: extractPreview(data.content),
          });
        },
      )
      .catch(() => {
        if (!cancelled) setMissing(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [syncedFromBlockId]);

  // Build the source-page href once so both the link wrapper and the
  // "Copy source link" / "Open source" menu items use the same target.
  const sourceHref =
    meta &&
    workspacePageHref(ctx.orgSlug, {
      id: meta.pageId,
      title: meta.pageTitle ?? "",
      page_type: meta.pageType ?? undefined,
    } as Parameters<typeof workspacePageHref>[1]);

  const handleCopyLink = useCallback(async () => {
    if (!sourceHref) return;
    try {
      const fullUrl =
        typeof window !== "undefined"
          ? new URL(sourceHref, window.location.origin).toString()
          : sourceHref;
      await navigator.clipboard.writeText(fullUrl);
      toast.success("Source link copied");
    } catch {
      toast.error("Could not copy — clipboard blocked");
    }
  }, [sourceHref]);

  const handleBreakSync = useCallback(async () => {
    if (!referenceBlockId) return;
    if (
      !(await confirm({
        title: "Break this sync?",
        description:
          "The block becomes a standalone copy and will no longer update when the source changes.",
        confirmLabel: "Break sync",
      }))
    ) {
      return;
    }
    const ok = await breakSync(referenceBlockId);
    if (ok) {
      toast.success("Sync broken — block is now independent");
      // Refresh so the editor reloads with the un-synced block.
      router.refresh();
    } else {
      toast.error("Could not break sync — try again");
    }
  }, [referenceBlockId, router, confirm]);

  if (!syncedFromBlockId) {
    return (
      <div className="my-1 px-3 py-2 text-sm text-muted-foreground/60 italic border border-dashed border-border rounded-md">
        Empty synced block
      </div>
    );
  }

  if (loading) {
    return (
      <div className="my-1 px-3 py-2 inline-flex items-center gap-2 text-sm text-muted-foreground/60 border border-border rounded-md">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading synced block…
      </div>
    );
  }

  if (missing || !meta || !sourceHref) {
    return (
      <div className="my-1 px-3 py-2 flex items-center justify-between text-sm text-muted-foreground/60 italic border border-dashed border-red-200 dark:border-red-900 rounded-md">
        <span>Source block was deleted</span>
        {/* Even when source is gone, allow break-sync so the user
            can convert the broken reference into a regular empty
            block instead of being stuck. */}
        {referenceBlockId && (
          <button
            onClick={handleBreakSync}
            className="text-xs text-red-700 dark:text-red-300 hover:underline px-2"
          >
            Detach
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="my-1 group/synced relative">
      <Link href={sourceHref} className="block no-underline">
        <div className="px-3 py-2 pr-8 border-l-2 border-blue-300 dark:border-blue-700 bg-blue-50/40 dark:bg-blue-950/20 rounded-r-md hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors">
          <div className="flex items-center gap-2 text-xs text-blue-700 dark:text-blue-300 mb-0.5">
            <LinkIcon className="h-3 w-3" weight="bold" />
            <span>Synced from</span>
            <span className="font-medium underline decoration-blue-300/60 group-hover/synced:decoration-blue-500 underline-offset-2">
              {meta.pageTitle || "Untitled page"}
            </span>
          </div>
          {meta.preview ? (
            <div className="text-sm text-foreground/85 line-clamp-2">
              {meta.preview}
            </div>
          ) : (
            <div className="text-sm text-muted-foreground/60 italic">
              (empty)
            </div>
          )}
        </div>
      </Link>
      {/* Action menu sits over the card; absolute-positioned so the
          card link still covers the rest of the row. Stop click
          propagation so menu interaction doesn't trigger navigation. */}
      <div
        className="absolute top-1.5 right-1.5 opacity-0 group-hover/synced:opacity-100 focus-within:opacity-100 transition-opacity"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
      >
        <DropdownMenu>
          <DropdownMenuTrigger
            className="p-1 rounded hover:bg-blue-100 dark:hover:bg-blue-900/40 text-blue-700 dark:text-blue-300"
            aria-label="Synced block options"
          >
            <DotsThreeVertical className="h-4 w-4" weight="bold" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            <DropdownMenuItem asChild>
              <Link href={sourceHref} className="cursor-pointer">
                <ArrowSquareOut className="h-4 w-4 mr-2" />
                Open source
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={handleCopyLink}>
              <LinkSimple className="h-4 w-4 mr-2" />
              Copy source link
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={handleBreakSync}
              className="text-red-600 dark:text-red-400 focus:text-red-600 focus:bg-red-50 dark:focus:bg-red-950/30"
            >
              <LinkBreak className="h-4 w-4 mr-2" />
              Break sync
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
});

export const SyncedBlock = createReactBlockSpec(
  {
    type: "syncedBlock" as const,
    propSchema: {
      // Refers to a row in workspace_blocks with synced_from_block_id
      // pointing at this id — i.e. the *original* whose content we
      // render. The reference block in the DB is a sibling row with
      // synced_from_block_id = this value.
      syncedFromBlockId: { default: "" },
    },
    content: "none",
  },
  {
    render: (props) => {
      const id = props.block.props.syncedFromBlockId;
      // The block's BlockNote id matches the workspace_blocks row id
      // (we mirror them on the sync layer), so we can pass it straight
      // through to the menu's "Break sync" action.
      const referenceBlockId = props.block.id;
      return (
        <div
          contentEditable={false}
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <SyncedBlockRenderer
            referenceBlockId={referenceBlockId}
            syncedFromBlockId={id}
          />
        </div>
      );
    },
  },
);
