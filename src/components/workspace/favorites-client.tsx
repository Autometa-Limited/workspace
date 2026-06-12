"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Star } from "@phosphor-icons/react/dist/csr/Star";
import { StarHalf } from "@phosphor-icons/react/dist/csr/StarHalf";
import { MagnifyingGlass } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import { X } from "@phosphor-icons/react/dist/csr/X";
import { FileText } from "@phosphor-icons/react/dist/csr/FileText";
import { Database } from "@phosphor-icons/react/dist/csr/Database";
import { Button } from "@/components/ui/button";
import { RenderStoredIcon } from "./render-stored-icon";
import { workspacePageHref } from "@/lib/utils/page-slug";
import {
  toggleFavoritePage,
  type WorkspacePage,
} from "@/lib/actions/workspace";

interface Props {
  pages: WorkspacePage[];
  orgSlug: string;
}

function typeLabel(t: WorkspacePage["page_type"]): string {
  if (t === "database") return "Database";
  if (t === "database_row") return "Row";
  return "Page";
}

export function FavoritesClient({ pages: initialPages, orgSlug }: Props) {
  const router = useRouter();
  const [pages, setPages] = useState(initialPages);
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return pages;
    return pages.filter((p) => (p.title ?? "").toLowerCase().includes(q));
  }, [pages, query]);

  const handleUnfavorite = async (page: WorkspacePage) => {
    setBusyId(page.id);
    try {
      const result = await toggleFavoritePage(page.id);
      if (result && !result.favorited) {
        setPages((prev) => prev.filter((p) => p.id !== page.id));
        router.refresh();
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="h-full flex flex-col">
      <div className="border-b px-6 py-4">
        <div className="flex items-center gap-3">
          <Star weight="fill" className="h-5 w-5 text-amber-500" />
          <h1 className="text-xl font-semibold">Favorites</h1>
          <span className="text-sm text-muted-foreground">
            {pages.length} {pages.length === 1 ? "page" : "pages"}
          </span>
        </div>
        <p className="text-xs text-muted-foreground mt-2">
          Pages you&rsquo;ve starred. Click a row to open it, or remove it from
          your favorites.
        </p>
        <div className="relative mt-3 max-w-md">
          <MagnifyingGlass className="h-4 w-4 absolute left-2.5 top-2.5 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search favorites…"
            className="w-full pl-8 pr-8 py-2 text-sm rounded-md border bg-background focus:outline-none focus:ring-1 focus:ring-ring"
          />
          {query && (
            <button
              onClick={() => setQuery("")}
              className="absolute right-2 top-2 text-muted-foreground hover:text-foreground"
              aria-label="Clear search"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-auto">
        {pages.length === 0 ? (
          <EmptyState />
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-muted-foreground">
            No matches for &ldquo;{query}&rdquo;.
          </div>
        ) : (
          <div className="divide-y">
            {filtered.map((page) => {
              const Icon = page.page_type === "database" ? Database : FileText;
              return (
                <div
                  key={page.id}
                  className="flex items-center gap-3 px-6 py-3 hover:bg-muted/40 transition-colors"
                >
                  <Link
                    href={workspacePageHref(orgSlug, page)}
                    className="flex items-center gap-3 flex-1 min-w-0"
                  >
                    <span className="shrink-0 inline-flex items-center justify-center w-6 h-6">
                      {page.icon ? (
                        <RenderStoredIcon value={page.icon} size={18} />
                      ) : (
                        <Icon className="h-4 w-4 text-muted-foreground/60" />
                      )}
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm truncate">
                        {page.title || "Untitled"}
                      </div>
                      <div className="text-xs text-muted-foreground/70 mt-0.5">
                        {typeLabel(page.page_type)}
                      </div>
                    </div>
                  </Link>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleUnfavorite(page)}
                    disabled={busyId === page.id}
                    className="h-8 shrink-0 text-amber-600 hover:text-amber-700"
                    title="Remove from favorites"
                  >
                    <StarHalf weight="fill" className="h-3.5 w-3.5 mr-1" />
                    Unfavorite
                  </Button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      <Star className="h-10 w-10 text-muted-foreground/30 mb-3" />
      <div className="text-sm font-medium text-muted-foreground">
        No favorites yet
      </div>
      <div className="text-xs text-muted-foreground/70 mt-1 max-w-sm">
        Star a page from its header to pin it here for quick access.
      </div>
    </div>
  );
}
