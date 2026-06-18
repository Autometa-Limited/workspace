"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, FileText, Database } from "lucide-react";
import { buildPageSlug } from "@/lib/utils/page-slug";
import {
  searchWorkspace,
  type WorkspaceSearchResult,
} from "@/lib/actions/workspace";
import { RenderStoredIcon } from "./render-stored-icon";

// Search as a sidebar TAB (not a popup): an input + live results that take over
// the sidebar body. Debounced over searchWorkspace.
export function WorkspaceSearchPanel({ orgId }: { orgId: string }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<WorkspaceSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    let cancelled = false;
    const id = setTimeout(async () => {
      try {
        const data = await searchWorkspace(orgId, trimmed);
        if (!cancelled) setResults(data);
      } catch {
        if (!cancelled) setResults([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 220);
    return () => {
      cancelled = true;
      clearTimeout(id);
    };
  }, [query, orgId]);

  const go = (r: WorkspaceSearchResult) => {
    router.push(`/workspace/${buildPageSlug(r.page_title ?? null, r.page_id)}`);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="px-2 pb-1 pt-2">
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search pages…"
            className="h-9 w-full rounded-md border border-input bg-transparent pl-8 pr-2 text-sm outline-none focus:ring-1 focus:ring-ring"
          />
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
        {query.trim().length < 2 ? (
          <div className="px-2 py-8 text-center text-xs text-muted-foreground">
            Type to search your pages.
          </div>
        ) : loading ? (
          <div className="px-2 py-8 text-center text-xs text-muted-foreground">
            Searching…
          </div>
        ) : results.length === 0 ? (
          <div className="px-2 py-8 text-center text-xs text-muted-foreground">
            No matches.
          </div>
        ) : (
          results.map((r) => (
            <button
              key={r.page_id}
              onClick={() => go(r)}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-muted/60"
            >
              {r.page_icon ? (
                <span className="shrink-0">
                  <RenderStoredIcon value={r.page_icon} size={16} />
                </span>
              ) : r.page_type === "database" ? (
                <Database className="h-4 w-4 shrink-0 text-muted-foreground" />
              ) : (
                <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
              )}
              <span className="min-w-0 flex-1 truncate">
                {r.page_title || "Untitled"}
              </span>
            </button>
          ))
        )}
      </div>
    </div>
  );
}
