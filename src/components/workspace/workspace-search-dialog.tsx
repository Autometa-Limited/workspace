"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, ArrowUpDown, FileText, Database } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { buildPageSlug } from "@/lib/utils/page-slug";
import {
  searchWorkspace,
  getWorkspaceOrgPeople,
  type WorkspaceSearchResult,
} from "@/lib/actions/workspace";
import { RenderStoredIcon } from "./render-stored-icon";

type SortMode = "relevance" | "edited";

// Short relative-time label, mirrors the style used in trash-client.tsx so the
// "Edited …" meta line reads consistently across the workspace.
function shortAgo(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return null;
  const diff = Date.now() - t;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

function fallbackIcon(pageType: string) {
  return pageType === "database" ? (
    <Database className="h-4 w-4 shrink-0 text-muted-foreground" />
  ) : (
    <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
  );
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orgId: string;
  orgSlug: string;
}

/**
 * Notion-style page search for the workspace. Debounced title/content search
 * over searchWorkspace, with a relevance/last-edited sort toggle and a meta
 * line showing when each page was edited and by whom. Distinct from the OKR
 * command palette (which lists OKR nav and isn't mounted here).
 */
export function WorkspaceSearchDialog({
  open,
  onOpenChange,
  orgId,
  orgSlug,
}: Props) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<WorkspaceSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [sort, setSort] = useState<SortMode>("relevance");
  // person id → display name, fetched once per open.
  const [people, setPeople] = useState<Map<string, string>>(new Map());
  const reqId = useRef(0);

  // Reset transient state whenever the dialog closes so a re-open starts clean.
  useEffect(() => {
    if (!open) {
      setQuery("");
      setResults([]);
      setLoading(false);
      setSort("relevance");
    }
  }, [open]);

  // Load the org people map once when first opened, so last_edited_by UUIDs can
  // be resolved to names. Cached for the dialog's lifetime.
  useEffect(() => {
    if (!open || people.size > 0) return;
    let cancelled = false;
    (async () => {
      try {
        const list = await getWorkspaceOrgPeople();
        if (cancelled) return;
        setPeople(new Map(list.map((p) => [p.id, p.name || "Unknown"])));
      } catch (err) {
        console.error("[WorkspaceSearchDialog] failed to load people", err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, people.size]);

  // Debounced search (~250ms, min 2 chars). reqId guards against out-of-order
  // responses overwriting newer ones.
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const myId = ++reqId.current;
    const timer = setTimeout(async () => {
      try {
        const data = await searchWorkspace(orgId, trimmed);
        if (myId !== reqId.current) return;
        setResults(data);
      } catch (err) {
        console.error("[WorkspaceSearchDialog] search failed", err);
        if (myId === reqId.current) setResults([]);
      } finally {
        if (myId === reqId.current) setLoading(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [query, orgId]);

  // Apply the sort on top of the server's relevance order.
  const sorted = useMemo(() => {
    if (sort !== "edited") return results;
    return [...results].sort((a, b) => {
      const ta = a.updated_at ? new Date(a.updated_at).getTime() : 0;
      const tb = b.updated_at ? new Date(b.updated_at).getTime() : 0;
      return tb - ta;
    });
  }, [results, sort]);

  const go = (r: WorkspaceSearchResult) => {
    router.push(`/workspace/${buildPageSlug(r.page_title ?? null, r.page_id)}`);
    onOpenChange(false);
  };

  const trimmedLen = query.trim().length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-xl">
        <DialogHeader className="sr-only">
          <DialogTitle>Search pages</DialogTitle>
        </DialogHeader>

        {/* Search row: icon + input + sort toggle */}
        <div className="flex items-center gap-2 border-b px-3 py-2.5">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
          <Input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search pages by title or content…"
            className="h-8 border-0 px-0 shadow-none focus-visible:ring-0"
          />
          <button
            type="button"
            onClick={() =>
              setSort((s) => (s === "relevance" ? "edited" : "relevance"))
            }
            title={
              sort === "relevance"
                ? "Sorted by relevance — click to sort by last edited"
                : "Sorted by last edited — click to sort by relevance"
            }
            className="flex shrink-0 items-center gap-1 rounded px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <ArrowUpDown className="h-3.5 w-3.5" />
            {sort === "relevance" ? "Relevance" : "Last edited"}
          </button>
        </div>

        {/* Results */}
        <div className="scrollbar-thin max-h-[60vh] min-h-[3rem] overflow-y-auto py-1">
          {trimmedLen < 2 ? (
            <p className="px-4 py-6 text-center text-sm text-muted-foreground">
              Type at least 2 characters to search your pages.
            </p>
          ) : loading && sorted.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-muted-foreground">
              Searching…
            </p>
          ) : sorted.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-muted-foreground">
              No pages found.
            </p>
          ) : (
            sorted.map((r) => {
              const editedAgo = shortAgo(r.updated_at);
              const editor = r.last_edited_by
                ? people.get(r.last_edited_by) ?? "Unknown"
                : null;
              const meta = [
                editedAgo ? `Edited ${editedAgo}` : null,
                editor,
              ]
                .filter(Boolean)
                .join(" · ");
              return (
                <button
                  key={`${r.result_type}-${r.page_id}`}
                  type="button"
                  onClick={() => go(r)}
                  className={cn(
                    "flex w-full items-start gap-2.5 px-3 py-2 text-left hover:bg-muted",
                  )}
                >
                  <span className="mt-0.5">
                    {r.page_icon ? (
                      <RenderStoredIcon value={r.page_icon} size={16} />
                    ) : (
                      fallbackIcon(r.page_type)
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-foreground">
                      {r.page_title || "Untitled"}
                    </span>
                    {r.snippet && (
                      <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                        {r.snippet}
                      </span>
                    )}
                    {meta && (
                      <span className="mt-0.5 block truncate text-[11px] text-muted-foreground/70">
                        {meta}
                      </span>
                    )}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
