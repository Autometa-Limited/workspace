"use client";

import { useState, useTransition, useEffect } from "react";
import { useRouter } from "next/navigation";
import { X } from "@phosphor-icons/react/dist/csr/X";
import { ClockCounterClockwise as History } from "@phosphor-icons/react/dist/csr/ClockCounterClockwise";
import { ArrowCounterClockwise as RotateCcw } from "@phosphor-icons/react/dist/csr/ArrowCounterClockwise";
import { CaretDown as ChevronDown } from "@phosphor-icons/react/dist/csr/CaretDown";
import { CaretUp as ChevronUp } from "@phosphor-icons/react/dist/csr/CaretUp";
import { Button } from "@/components/ui/button";
import {
  getPageVersions,
  restorePageVersion,
  type PageVersion,
} from "@/lib/actions/workspace";
import { useConfirm } from "./confirm-dialog";

interface PageHistoryProps {
  pageId: string;
  open: boolean;
  onClose: () => void;
}

function timeAgo(dateStr: string): string {
  const now = Date.now();
  const then = new Date(dateStr).getTime();
  const diff = now - then;

  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(dateStr).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatDateTime(dateStr: string): string {
  return new Date(dateStr).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

export function PageHistory({ pageId, open, onClose }: PageHistoryProps) {
  const router = useRouter();
  const confirm = useConfirm();
  const [versions, setVersions] = useState<PageVersion[]>([]);
  const [loading, setLoading] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    getPageVersions(pageId).then((v) => {
      setVersions(v);
      setLoading(false);
    });
  }, [open, pageId]);

  const handleRestore = async (versionId: string) => {
    if (
      !(await confirm({
        title: "Restore this version?",
        description: "Current content will be saved as a new version.",
        confirmLabel: "Restore",
      }))
    )
      return;
    startTransition(async () => {
      const ok = await restorePageVersion(pageId, versionId);
      if (ok) {
        router.refresh();
        onClose();
      }
    });
  };

  if (!open) return null;

  return (
    <div className="w-80 border-l border-border bg-background flex flex-col h-full shrink-0">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border">
        <div className="flex items-center gap-2 text-sm font-medium">
          <History className="h-4 w-4" />
          Page history
        </div>
        <button
          className="h-6 w-6 flex items-center justify-center rounded hover:bg-muted transition-colors text-muted-foreground"
          onClick={onClose}
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Version list */}
      <div className="flex-1 overflow-y-auto">
        {loading && (
          <div className="p-4 text-sm text-muted-foreground text-center">
            Loading history...
          </div>
        )}

        {!loading && versions.length === 0 && (
          <div className="p-4 text-sm text-muted-foreground text-center">
            No version history yet. Versions are saved automatically as you
            edit.
          </div>
        )}

        {!loading &&
          versions.map((version) => {
            const isExpanded = expandedId === version.id;
            return (
              <div key={version.id} className="border-b border-border/40">
                <button
                  className="w-full text-left px-4 py-3 hover:bg-muted/30 transition-colors"
                  onClick={() => setExpandedId(isExpanded ? null : version.id)}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium">
                      {timeAgo(version.created_at)}
                    </span>
                    {isExpanded ? (
                      <ChevronUp className="h-3.5 w-3.5 text-muted-foreground" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                    )}
                  </div>
                  <div className="text-xs text-muted-foreground mt-0.5">
                    {formatDateTime(version.created_at)}
                    {version.editor_name && ` by ${version.editor_name}`}
                  </div>
                </button>

                {isExpanded && (
                  <div className="px-4 pb-3 space-y-2">
                    {/* Content preview */}
                    <div className="text-xs text-muted-foreground bg-muted/30 rounded p-2 max-h-32 overflow-y-auto">
                      {Array.isArray(version.content) &&
                      version.content.length > 0 ? (
                        version.content.slice(0, 5).map((block, i) => {
                          const b = block as Record<string, unknown>;
                          const textContent =
                            (b.content as { text?: string }[])
                              ?.map((c) => c.text || "")
                              .join("") || "";
                          if (!textContent) return null;
                          return (
                            <p key={i} className="truncate">
                              {textContent}
                            </p>
                          );
                        })
                      ) : (
                        <p className="italic">Empty page</p>
                      )}
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full h-7 text-xs gap-1.5"
                      onClick={() => handleRestore(version.id)}
                      disabled={isPending}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Restore this version
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
      </div>
    </div>
  );
}
