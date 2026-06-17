"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type {
  WorkspacePage,
  DatabaseProperty,
  DatabaseView,
} from "@/lib/actions/workspace";
import { cn } from "@/lib/utils";
import { workspacePageHref } from "@/lib/utils/page-slug";
import { formatDateStart } from "@/lib/utils/date-property";
import { FileText } from "@phosphor-icons/react/dist/csr/FileText";
import { CaretLeft as ChevronLeft } from "@phosphor-icons/react/dist/csr/CaretLeft";
import { CaretRight as ChevronRight } from "@phosphor-icons/react/dist/csr/CaretRight";
import { Button } from "@/components/ui/button";
import { RenderStoredIcon } from "./render-stored-icon";
import { Badge } from "@/components/ui/badge";
import {
  parsePropertyOptions,
  getStatusBadgeColor,
  isAutoPropertyType,
  resolveAutoPropertyValue,
  type AutoPropertyType,
} from "./property-utils";

interface DatabaseGalleryViewProps {
  properties: DatabaseProperty[];
  rows: WorkspacePage[];
  values: Record<string, Record<string, unknown>>;
  view: DatabaseView;
  orgSlug: string;
}

// Notion-style gallery view: each row renders as a vertical card with a
// large cover area at the top and a title + a few property values below.
// Cover comes from the row's page.cover_url if set; otherwise we pick
// the row's icon on a muted gradient background, and fall back to a
// plain placeholder if neither is set.
const PAGE_SIZE = 50;

export function DatabaseGalleryView({
  properties,
  rows,
  values,
  view,
  orgSlug,
}: DatabaseGalleryViewProps) {
  const router = useRouter();

  // Pagination — render at most PAGE_SIZE cards at a time (matches the
  // table view). Filtering/sorting/search happen upstream on the full
  // `rows` set; we only paginate the RENDER of the cards here.
  const [page, setPage] = useState(0);
  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const paginatedRows = useMemo(() => {
    const start = page * PAGE_SIZE;
    return rows.slice(start, start + PAGE_SIZE);
  }, [rows, page]);

  // Reset to the first page whenever the underlying row set changes
  // (filter/search/sort upstream) so we never land on an empty page.
  useEffect(() => {
    setPage(0);
  }, [rows.length]);

  // Which properties to show under the card title. Skip title (it's the
  // card header) and types that don't render cleanly as a small pill.
  const cardProperties = properties.filter(
    (p) =>
      p.type !== "title" &&
      (p.type === "status" ||
        p.type === "select" ||
        p.type === "multi_select" ||
        p.type === "date" ||
        p.type === "person" ||
        p.type === "text"),
  );

  // View config can hide specific properties; honor that.
  const config = view.config as Record<string, unknown> | undefined;
  const hiddenProps = new Set(
    Array.isArray(config?.hiddenProperties)
      ? (config?.hiddenProperties as string[])
      : [],
  );
  const visibleCardProps = cardProperties
    .filter((p) => !hiddenProps.has(p.id))
    .slice(0, 3);

  if (rows.length === 0) {
    return (
      <div className="flex items-center justify-center h-64 text-sm text-muted-foreground">
        No items yet — add one from the toolbar above.
      </div>
    );
  }

  return (
    <div className="p-4">
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
        {paginatedRows.map((row) => {
          const rowVals = values[row.id] || {};
          return (
            <button
              key={row.id}
              onClick={() => router.push(workspacePageHref(orgSlug, row))}
              className="group/card flex flex-col text-left rounded-xl border border-border/60 bg-card hover:border-border hover:shadow-sm transition-all overflow-hidden"
            >
              {/* Cover — row.cover_url wins; fallback is an icon on a
                  soft gradient that matches the row's icon color. */}
              <div
                className={cn(
                  "relative h-32 shrink-0 flex items-center justify-center",
                  !row.cover_url &&
                    "bg-gradient-to-br from-muted/70 to-muted/30",
                )}
                style={
                  row.cover_url
                    ? row.cover_url.startsWith("http") ||
                      row.cover_url.startsWith("/")
                      ? {
                          backgroundImage: `url(${row.cover_url})`,
                          backgroundSize: "cover",
                          backgroundPosition: "center",
                        }
                      : { background: row.cover_url }
                    : undefined
                }
              >
                {!row.cover_url && (
                  <span className="text-muted-foreground/60">
                    {row.icon ? (
                      <RenderStoredIcon value={row.icon} size={40} />
                    ) : (
                      <FileText className="h-10 w-10" />
                    )}
                  </span>
                )}
              </div>

              {/* Body */}
              <div className="flex flex-col gap-1.5 px-3 py-2.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  {row.cover_url &&
                    (row.icon ? (
                      <span className="shrink-0 inline-flex items-center">
                        <RenderStoredIcon value={row.icon} size={14} />
                      </span>
                    ) : (
                      <FileText className="h-3.5 w-3.5 text-muted-foreground/70 shrink-0" />
                    ))}
                  <span className="text-sm font-medium truncate">
                    {row.title || "Untitled"}
                  </span>
                </div>
                {visibleCardProps.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {visibleCardProps.map((prop) => (
                      <GalleryPropertyValue
                        key={prop.id}
                        property={prop}
                        value={rowVals[prop.id]}
                        row={row}
                      />
                    ))}
                  </div>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Pagination footer — same labels/styling as the table view. */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between mt-4 px-3 py-2 border-t border-border/40 text-xs text-muted-foreground">
          <span>
            {page * PAGE_SIZE + 1}-
            {Math.min((page + 1) * PAGE_SIZE, rows.length)} of {rows.length}
          </span>
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              className="h-7 w-7 p-0"
              disabled={page === 0}
              onClick={() => setPage((p) => p - 1)}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="px-2">
              {page + 1} / {totalPages}
            </span>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 w-7 p-0"
              disabled={page >= totalPages - 1}
              onClick={() => setPage((p) => p + 1)}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

// Compact renderer for gallery card property pills — a slim subset of
// what the board/table views render, optimized for small card footprint.
function GalleryPropertyValue({
  property,
  value,
  row,
}: {
  property: DatabaseProperty;
  value: unknown;
  row?: WorkspacePage;
}) {
  // Auto types resolve from row metadata. Compact gallery cards only show
  // the time-based auto types — created_by / last_edited_by would require
  // a person name lookup, which the gallery view doesn't currently plumb.
  if (isAutoPropertyType(property.type)) {
    if (!row) return null;
    if (
      property.type === "created_time" ||
      property.type === "last_edited_time"
    ) {
      const v = resolveAutoPropertyValue(
        property.type as AutoPropertyType,
        row,
      );
      if (!v) return null;
      const d = new Date(v);
      if (Number.isNaN(d.getTime())) return null;
      return (
        <span className="text-[10px] text-muted-foreground tabular-nums">
          {d.toLocaleDateString(undefined, {
            month: "short",
            day: "numeric",
          })}
        </span>
      );
    }
    return null;
  }

  if (value === null || value === undefined || value === "") return null;

  switch (property.type) {
    case "checkbox": {
      const checked = value === true || value === "true" || value === 1;
      if (!checked) return null;
      return (
        <span className="inline-flex items-center justify-center w-3 h-3 rounded border bg-primary border-primary text-primary-foreground">
          <svg
            viewBox="0 0 16 16"
            className="w-2 h-2"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
          >
            <path
              d="M3 8.5L6.5 12L13 4.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      );
    }
    case "select":
    case "status": {
      const str = String(value);
      const opts = parsePropertyOptions(property);
      const option = opts.find((o) => o.label === str);
      return (
        <Badge
          variant="outline"
          className={cn(
            "text-[10px] font-normal rounded-full px-2 py-0 h-5",
            getStatusBadgeColor(option?.color || "default"),
          )}
        >
          {str}
        </Badge>
      );
    }
    case "multi_select": {
      const items: string[] = Array.isArray(value)
        ? value.map(String)
        : String(value)
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
      if (items.length === 0) return null;
      const opts = parsePropertyOptions(property);
      return (
        <>
          {items.slice(0, 2).map((label) => {
            const opt = opts.find((o) => o.label === label);
            return (
              <Badge
                key={label}
                variant="outline"
                className={cn(
                  "text-[10px] font-normal rounded-full px-2 py-0 h-5",
                  getStatusBadgeColor(opt?.color || "default"),
                )}
              >
                {label}
              </Badge>
            );
          })}
          {items.length > 2 && (
            <span className="text-[10px] text-muted-foreground self-center">
              +{items.length - 2}
            </span>
          )}
        </>
      );
    }
    case "date": {
      const label = formatDateStart(value);
      if (!label) return null;
      return <span className="text-[10px] text-muted-foreground">{label}</span>;
    }
    case "text":
    default: {
      const str = Array.isArray(value)
        ? value.map(String).join(", ")
        : String(value);
      return (
        <span className="text-[10px] text-muted-foreground truncate">
          {str}
        </span>
      );
    }
  }
}
