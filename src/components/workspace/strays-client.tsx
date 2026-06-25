"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Unlink } from "lucide-react";
import { ArrowUpRight } from "@phosphor-icons/react/dist/csr/ArrowUpRight";
import { Check } from "@phosphor-icons/react/dist/csr/Check";
import { Button } from "@/components/ui/button";
import { RefreshButton } from "@/components/ui/refresh-button";
import { DashedCard } from "@/components/ui/dashed-card";
import { resolveStrayAction } from "@/lib/actions/strays";
import type { StrayRow } from "@/lib/data/strays";

// Human-readable explanation for each stray reason.
const REASON_LABEL: Record<string, string> = {
  orphan_no_parent: "No parent or teamspace — page can't be reached",
  missing_parent_db: "Parent database is gone",
  malformed_block: "Content the editor couldn't render",
  unknown_block_type: "Unknown block type",
};

function reasonLabel(reason: string): string {
  return REASON_LABEL[reason] ?? reason.replace(/_/g, " ");
}

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

interface Props {
  strays: StrayRow[];
  orgSlug: string;
}

export function StraysClient({ strays: initial }: Props) {
  const router = useRouter();
  const [strays, setStrays] = useState(initial);
  const [busyId, setBusyId] = useState<string | null>(null);
  useEffect(() => setStrays(initial), [initial]);

  const handleResolve = async (id: string) => {
    setBusyId(id);
    try {
      const ok = await resolveStrayAction(id);
      if (ok) {
        setStrays((prev) => prev.filter((s) => s.id !== id));
        router.refresh();
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="h-full flex flex-col">
      <div className="border-b px-6 py-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Unlink className="h-5 w-5 text-primary" />
            <h1 className="text-xl font-semibold">Strays</h1>
            <span className="text-sm text-muted-foreground">
              {strays.length} {strays.length === 1 ? "item" : "items"}
            </span>
          </div>
          <RefreshButton onRefresh={() => router.refresh()} />
        </div>
        <p className="text-xs text-muted-foreground mt-2">
          Things that broke — orphaned or malformed entities that would
          otherwise sit silently broken. Open one to fix it (e.g. file an
          orphan under a teamspace), or resolve it once handled.
        </p>
      </div>

      <div className="flex-1 overflow-auto p-6">
        {strays.length === 0 ? (
          <EmptyState />
        ) : (
          <DashedCard className="divide-y divide-border/50 overflow-hidden">
            {strays.map((s) => (
              <div
                key={s.id}
                className="flex items-center gap-3 px-4 py-3 hover:bg-muted/40 transition-colors"
              >
                <span className="shrink-0 inline-flex h-7 w-7 items-center justify-center rounded-full bg-primary/10">
                  <Unlink className="h-4 w-4 text-primary" />
                </span>
                <div className="flex-1 min-w-0">
                  <div className="text-sm truncate">
                    {s.title || "Untitled"}
                  </div>
                  <div className="text-xs text-muted-foreground/80 mt-0.5">
                    <span className="capitalize">{s.entityType}</span>
                    {" · "}
                    {reasonLabel(s.reason)}
                    {" · "}via {s.source}
                    {" · "}
                    {timeAgo(s.createdAt)}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {s.pageId && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => router.push(`/workspace/${s.pageId}`)}
                      className="h-8"
                    >
                      <ArrowUpRight className="h-3.5 w-3.5 mr-1" />
                      Open
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleResolve(s.id)}
                    disabled={busyId === s.id}
                    className="h-8"
                  >
                    <Check className="h-3.5 w-3.5 mr-1" />
                    Resolve
                  </Button>
                </div>
              </div>
            ))}
          </DashedCard>
        )}
      </div>
    </div>
  );
}

function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      <div className="mb-3 inline-flex h-12 w-12 items-center justify-center rounded-full bg-muted">
        <Unlink className="h-6 w-6 text-muted-foreground/40" />
      </div>
      <div className="text-sm font-medium text-muted-foreground">
        No strays — everything&rsquo;s in its place
      </div>
      <div className="text-xs text-muted-foreground/70 mt-1 max-w-sm">
        If a page loses its home or content can&rsquo;t be rendered, it shows
        up here so you can put it right.
      </div>
    </div>
  );
}
