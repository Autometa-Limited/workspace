"use client";

// Two-pane picker for "/synced" slash command.
// Pane 1: searchable list of pages in this org.
// Pane 2: top-level blocks of the selected page, with previews.
// Returns the chosen original block id via onSelect; the slash-menu
// insertion path then creates the actual reference + inserts the
// editor block.

import { useEffect, useMemo, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { CircleNotch as Loader2 } from "@phosphor-icons/react/dist/csr/CircleNotch";
import { CaretLeft } from "@phosphor-icons/react/dist/csr/CaretLeft";
import { getAllWorkspacePagesFlat } from "@/lib/actions/workspace";
import {
  listSyncableBlocks,
  type SyncableBlock,
} from "@/lib/actions/synced-blocks";

interface PickerPage {
  id: string;
  title: string;
  icon: string | null;
  parent_title: string | null;
}

export function SyncedBlockPickerDialog({
  open,
  onOpenChange,
  orgId,
  onSelect,
}: {
  open: boolean;
  onOpenChange: (next: boolean) => void;
  orgId: string;
  onSelect: (originalBlockId: string) => void;
}) {
  const [pages, setPages] = useState<PickerPage[]>([]);
  const [loadingPages, setLoadingPages] = useState(false);
  const [pageQuery, setPageQuery] = useState("");
  const [selectedPageId, setSelectedPageId] = useState<string | null>(null);
  const [blocks, setBlocks] = useState<SyncableBlock[]>([]);
  const [loadingBlocks, setLoadingBlocks] = useState(false);

  // Load the page list when the dialog first opens. Cached for the
  // lifetime of the dialog so re-opening is instant within a session.
  useEffect(() => {
    if (!open) return;
    if (pages.length > 0) return;
    let cancelled = false;
    setLoadingPages(true);
    getAllWorkspacePagesFlat(orgId)
      .then((rows) => {
        if (cancelled) return;
        setPages(rows);
      })
      .finally(() => !cancelled && setLoadingPages(false));
    return () => {
      cancelled = true;
    };
  }, [open, orgId, pages.length]);

  // Reset transient state every time the dialog closes so the next
  // open starts on the page-picker pane regardless of what the user
  // was last looking at.
  useEffect(() => {
    if (!open) {
      setSelectedPageId(null);
      setPageQuery("");
      setBlocks([]);
    }
  }, [open]);

  // When the user picks a page, fetch its top-level blocks for pane 2.
  useEffect(() => {
    if (!selectedPageId) return;
    let cancelled = false;
    setLoadingBlocks(true);
    listSyncableBlocks(selectedPageId)
      .then((rows) => {
        if (cancelled) return;
        setBlocks(rows);
      })
      .finally(() => !cancelled && setLoadingBlocks(false));
    return () => {
      cancelled = true;
    };
  }, [selectedPageId]);

  const filteredPages = useMemo(() => {
    if (!pageQuery.trim()) return pages.slice(0, 50);
    const q = pageQuery.toLowerCase();
    return pages
      .filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          (p.parent_title?.toLowerCase().includes(q) ?? false),
      )
      .slice(0, 50);
  }, [pages, pageQuery]);

  const blockTypeLabel = (type: string): string => {
    const map: Record<string, string> = {
      paragraph: "Text",
      heading: "Heading",
      heading_1: "Heading 1",
      heading_2: "Heading 2",
      heading_3: "Heading 3",
      bulleted_list_item: "Bullet",
      numbered_list_item: "Number",
      to_do: "Todo",
      quote: "Quote",
      callout: "Callout",
      code: "Code",
      image: "Image",
      video: "Video",
      pdf: "PDF",
      bookmark: "Bookmark",
      table: "Table",
      databaseEmbed: "Database",
    };
    return map[type] || type;
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg p-0 gap-0 max-h-[80vh] overflow-hidden flex flex-col">
        <DialogHeader className="px-4 py-3 border-b">
          <DialogTitle className="text-sm font-medium flex items-center gap-2">
            {selectedPageId && (
              <button
                onClick={() => setSelectedPageId(null)}
                className="p-1 -ml-1 rounded hover:bg-muted"
                aria-label="Back to page list"
              >
                <CaretLeft className="h-4 w-4" />
              </button>
            )}
            {selectedPageId ? "Pick a block to sync" : "Pick a page"}
          </DialogTitle>
        </DialogHeader>

        {!selectedPageId && (
          <>
            <div className="px-3 pt-3">
              <Input
                placeholder="Search pages…"
                value={pageQuery}
                onChange={(e) => setPageQuery(e.target.value)}
                autoFocus
              />
            </div>
            <div className="flex-1 overflow-y-auto px-2 py-2">
              {loadingPages ? (
                <div className="flex items-center justify-center py-8 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  Loading pages…
                </div>
              ) : filteredPages.length === 0 ? (
                <div className="text-center py-8 text-sm text-muted-foreground">
                  No pages match "{pageQuery}"
                </div>
              ) : (
                filteredPages.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => setSelectedPageId(p.id)}
                    className="w-full text-left px-3 py-2 rounded-md hover:bg-muted transition-colors flex items-center gap-2"
                  >
                    <span className="text-base shrink-0">{p.icon || "📄"}</span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm truncate">
                        {p.title || "Untitled"}
                      </span>
                      {p.parent_title && (
                        <span className="block text-xs text-muted-foreground truncate">
                          in {p.parent_title}
                        </span>
                      )}
                    </span>
                  </button>
                ))
              )}
            </div>
          </>
        )}

        {selectedPageId && (
          <div className="flex-1 overflow-y-auto px-2 py-2">
            {loadingBlocks ? (
              <div className="flex items-center justify-center py-8 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
                Loading blocks…
              </div>
            ) : blocks.length === 0 ? (
              <div className="text-center py-8 text-sm text-muted-foreground">
                This page has no top-level blocks to sync.
                <br />
                <Button
                  variant="link"
                  className="text-xs mt-2"
                  onClick={() => setSelectedPageId(null)}
                >
                  Pick a different page
                </Button>
              </div>
            ) : (
              blocks.map((b) => (
                <button
                  key={b.id}
                  onClick={() => {
                    onSelect(b.id);
                    onOpenChange(false);
                  }}
                  className="w-full text-left px-3 py-2 rounded-md hover:bg-muted transition-colors"
                >
                  <span className="block text-[10px] uppercase tracking-wide text-muted-foreground/70">
                    {blockTypeLabel(b.type)}
                  </span>
                  <span className="block text-sm truncate text-foreground/90">
                    {b.preview || (
                      <span className="italic text-muted-foreground/60">
                        (empty)
                      </span>
                    )}
                  </span>
                </button>
              ))
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
