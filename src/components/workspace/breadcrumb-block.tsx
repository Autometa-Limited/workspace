"use client";

import { createReactBlockSpec } from "@blocknote/react";
import { useEffect, useState } from "react";
import { useParams, usePathname } from "next/navigation";
import { CaretRight } from "@phosphor-icons/react/dist/csr/CaretRight";
import { FileText } from "@phosphor-icons/react/dist/csr/FileText";
import { resolvePageId, workspacePageHref } from "@/lib/utils/page-slug";
import {
  getPageAncestorsForCurrentUser,
  type PageAncestor,
} from "@/lib/actions/workspace";
import { RenderStoredIcon } from "./render-stored-icon";

// Notion-style breadcrumb block. Renders the current page's full
// ancestor chain (root → … → this page). Page context is derived from
// the URL because BlockNote block renders are intentionally isolated
// from page-level props; the slug regex extracts the UUID without a
// round-trip. Hidden when not on a workspace page (e.g. inside a
// synced-block preview on a non-workspace surface).

export const BreadcrumbBlock = createReactBlockSpec(
  {
    type: "breadcrumb" as const,
    propSchema: {},
    content: "none",
  },
  {
    render: () => {
      const pathname = usePathname();
      const params = useParams<{ orgSlug?: string }>();
      const orgSlug = params?.orgSlug ?? "";
      const [ancestors, setAncestors] = useState<PageAncestor[] | null>(null);

      // Parse the current page UUID out of the workspace path. Falls back
      // to null on routes that don't contain one.
      const pageId = (() => {
        const m = pathname?.match(/\/workspace\/([^/?#]+)/);
        if (!m) return null;
        return resolvePageId(m[1]);
      })();

      useEffect(() => {
        let cancelled = false;
        if (!pageId) {
          setAncestors([]);
          return;
        }
        getPageAncestorsForCurrentUser(pageId)
          .then((list) => {
            if (!cancelled) setAncestors(list);
          })
          .catch(() => {
            if (!cancelled) setAncestors([]);
          });
        return () => {
          cancelled = true;
        };
      }, [pageId]);

      if (!pageId) {
        return (
          <div
            className="my-1 text-xs text-muted-foreground italic"
            contentEditable={false}
          >
            Breadcrumb is only available on workspace pages.
          </div>
        );
      }

      if (ancestors === null) {
        return (
          <div
            className="my-1 h-5 w-48 bg-muted/40 rounded animate-pulse"
            contentEditable={false}
          />
        );
      }

      // Ancestors come back depth-DESC (root first). Re-confirm sort for
      // safety in case the RPC ever changes.
      const ordered = [...ancestors].sort((a, b) => b.depth - a.depth);

      return (
        <div
          className="my-1 flex items-center flex-wrap gap-1 text-sm text-muted-foreground"
          contentEditable={false}
        >
          {ordered.map((a, i) => {
            const isCurrent = i === ordered.length - 1;
            // workspacePageHref returns the org-agnostic /workspace/<slug> path,
            // so build it unconditionally. The standalone workspace route has no
            // orgSlug param (orgSlug === ""), which previously made href null and
            // left every breadcrumb crumb non-clickable.
            const href = workspacePageHref(orgSlug, { id: a.id, title: a.title });
            const inner = (
              <span className="flex items-center gap-1 px-1 rounded hover:bg-muted/60">
                {a.icon ? (
                  <RenderStoredIcon value={a.icon} size={14} />
                ) : (
                  <FileText className="h-3.5 w-3.5 opacity-60" />
                )}
                <span
                  className={
                    isCurrent ? "text-foreground font-medium" : "underline-offset-2 hover:underline"
                  }
                >
                  {a.title || "Untitled"}
                </span>
              </span>
            );
            return (
              <span key={a.id} className="flex items-center gap-1">
                {href && !isCurrent ? <a href={href}>{inner}</a> : inner}
                {!isCurrent && (
                  <CaretRight className="h-3 w-3 opacity-50" weight="bold" />
                )}
              </span>
            );
          })}
        </div>
      );
    },
  },
);
