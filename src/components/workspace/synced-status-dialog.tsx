"use client";

// "Synced status" panel — shows the user, for the current page:
//   1. Originals on this page that are referenced from elsewhere
//      (with the count + a list of pages where the references live).
//   2. References on this page (with their source page + a quick
//      "Break sync" button).
//
// Triggered by the /sync-status slash command in the editor.

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { CircleNotch as Loader2 } from "@phosphor-icons/react/dist/csr/CircleNotch";
import { LinkBreak } from "@phosphor-icons/react/dist/csr/LinkBreak";
import { ArrowSquareOut } from "@phosphor-icons/react/dist/csr/ArrowSquareOut";
import {
  getPageSyncedStatus,
  breakSync,
  type PageSyncedStatus,
} from "@/lib/actions/synced-blocks";
import { workspacePageHref } from "@/lib/utils/page-slug";
import { toast } from "sonner";

const blockTypeLabel = (type: string): string => {
  const map: Record<string, string> = {
    paragraph: "Text",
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
  };
  return map[type] || type;
};

export function SyncedStatusDialog({
  open,
  onOpenChange,
  pageId,
  orgSlug,
}: {
  open: boolean;
  onOpenChange: (next: boolean) => void;
  pageId: string;
  orgSlug: string;
}) {
  const router = useRouter();
  const [status, setStatus] = useState<PageSyncedStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [breakingId, setBreakingId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    getPageSyncedStatus(pageId)
      .then((s) => {
        if (cancelled) return;
        setStatus(s);
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [open, pageId]);

  const handleBreak = async (referenceBlockId: string) => {
    setBreakingId(referenceBlockId);
    const ok = await breakSync(referenceBlockId);
    setBreakingId(null);
    if (ok) {
      toast.success("Sync broken");
      // Drop the broken row from the panel optimistically; a router
      // refresh below brings the editor in line on the next paint.
      setStatus((prev) =>
        prev
          ? {
              ...prev,
              references: prev.references.filter(
                (r) => r.blockId !== referenceBlockId,
              ),
            }
          : prev,
      );
      router.refresh();
    } else {
      toast.error("Could not break sync — try again");
    }
  };

  const empty =
    !loading &&
    status &&
    status.originals.length === 0 &&
    status.references.length === 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl p-0 gap-0 max-h-[85vh] overflow-hidden flex flex-col">
        <DialogHeader className="px-4 py-3 border-b">
          <DialogTitle className="text-sm font-medium">
            Synced status
          </DialogTitle>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="flex items-center justify-center py-12 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin mr-2" />
              Loading…
            </div>
          ) : empty ? (
            <div className="text-center py-12 px-6 text-sm text-muted-foreground">
              No synced blocks on this page.
              <br />
              <span className="text-xs text-muted-foreground/60 mt-1 inline-block">
                Use <kbd className="px-1 py-0.5 bg-muted rounded">/synced</kbd>{" "}
                in the editor to insert one.
              </span>
            </div>
          ) : (
            <div className="px-2 py-2 space-y-4">
              {status && status.references.length > 0 && (
                <section>
                  <h3 className="px-3 pt-1 pb-2 text-xs uppercase tracking-wide text-muted-foreground/70">
                    References on this page · {status.references.length}
                  </h3>
                  <div className="space-y-1">
                    {status.references.map((r) => {
                      const sourceHref =
                        r.sourcePageId &&
                        workspacePageHref(orgSlug, {
                          id: r.sourcePageId,
                          title: r.sourcePageTitle ?? "",
                        } as Parameters<typeof workspacePageHref>[1]);
                      return (
                        <div
                          key={r.blockId}
                          className="px-3 py-2 rounded-md hover:bg-muted/40 group"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex-1 min-w-0">
                              <div className="text-xs text-muted-foreground/70">
                                Synced from{" "}
                                <span className="text-foreground/80">
                                  {r.sourcePageTitle || "Untitled"}
                                </span>
                              </div>
                              <div className="text-sm truncate text-foreground/85 mt-0.5">
                                {r.preview || (
                                  <span className="italic text-muted-foreground/60">
                                    (empty)
                                  </span>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              {sourceHref && (
                                <Button
                                  asChild
                                  variant="ghost"
                                  size="sm"
                                  className="h-7 px-2"
                                >
                                  <Link href={sourceHref}>
                                    <ArrowSquareOut className="h-3.5 w-3.5 mr-1" />
                                    Open
                                  </Link>
                                </Button>
                              )}
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 px-2 text-red-600 dark:text-red-400 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/30"
                                disabled={breakingId === r.blockId}
                                onClick={() => handleBreak(r.blockId)}
                              >
                                {breakingId === r.blockId ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <>
                                    <LinkBreak className="h-3.5 w-3.5 mr-1" />
                                    Break
                                  </>
                                )}
                              </Button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {status && status.originals.length > 0 && (
                <section>
                  <h3 className="px-3 pt-1 pb-2 text-xs uppercase tracking-wide text-muted-foreground/70">
                    Originals from this page · {status.originals.length}
                  </h3>
                  <div className="space-y-2">
                    {status.originals.map((o) => (
                      <div
                        key={o.blockId}
                        className="px-3 py-2 rounded-md hover:bg-muted/40"
                      >
                        <div className="flex items-baseline gap-2">
                          <span className="text-[10px] uppercase tracking-wide text-muted-foreground/70 shrink-0">
                            {blockTypeLabel(o.type)}
                          </span>
                          <span className="text-sm truncate text-foreground/85">
                            {o.preview || (
                              <span className="italic text-muted-foreground/60">
                                (empty)
                              </span>
                            )}
                          </span>
                        </div>
                        <div className="mt-1 text-xs text-muted-foreground/80">
                          Used in {o.references.length}{" "}
                          {o.references.length === 1 ? "page" : "pages"}:
                        </div>
                        <ul className="mt-1 ml-3 space-y-0.5">
                          {o.references.map((ref) => {
                            const href =
                              ref.pageId &&
                              workspacePageHref(orgSlug, {
                                id: ref.pageId,
                                title: ref.pageTitle ?? "",
                              } as Parameters<typeof workspacePageHref>[1]);
                            return (
                              <li
                                key={ref.refBlockId}
                                className="text-sm text-foreground/80"
                              >
                                {href ? (
                                  <Link href={href} className="hover:underline">
                                    {ref.pageTitle || "Untitled"}
                                  </Link>
                                ) : (
                                  <span>{ref.pageTitle || "Untitled"}</span>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
