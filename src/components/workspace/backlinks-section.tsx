"use client";

import Link from "next/link";
import { FileText } from "@phosphor-icons/react/dist/csr/FileText";
import { Database } from "@phosphor-icons/react/dist/csr/Database";
import { ArrowElbowDownRight } from "@phosphor-icons/react/dist/csr/ArrowElbowDownRight";
import type { WorkspacePage } from "@/lib/actions/workspace";
import { workspacePageHref } from "@/lib/utils/page-slug";
import { RenderStoredIcon } from "./render-stored-icon";

// Notion-style "Linked from" footer. Renders nothing when no other page
// references this one — avoids adding visual noise to fresh pages.
export function BacklinksSection({
  backlinks,
  orgSlug,
}: {
  backlinks: WorkspacePage[];
  orgSlug: string;
}) {
  if (!backlinks || backlinks.length === 0) return null;

  return (
    <div className="max-w-4xl mx-auto px-4 pb-10 pt-2">
      <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground/70 mb-2">
        <ArrowElbowDownRight className="h-3.5 w-3.5" />
        <span>
          {backlinks.length} backlink{backlinks.length === 1 ? "" : "s"}
        </span>
      </div>
      <div className="flex flex-col border rounded-md divide-y overflow-hidden">
        {backlinks.map((page) => (
          <Link
            key={page.id}
            href={workspacePageHref(orgSlug, page)}
            className="flex items-center gap-2 px-3 py-2 hover:bg-muted/50 transition-colors text-sm"
          >
            {page.icon ? (
              <span className="shrink-0 inline-flex items-center">
                <RenderStoredIcon value={page.icon} size={16} />
              </span>
            ) : page.page_type === "database" ? (
              <Database className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
            ) : (
              <FileText className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
            )}
            <span className="truncate">{page.title || "Untitled"}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
