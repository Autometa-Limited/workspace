"use client";

import { createReactBlockSpec } from "@blocknote/react";
import { FilePdf } from "@phosphor-icons/react/dist/csr/FilePdf";
import { DownloadSimple } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { ArrowSquareOut } from "@phosphor-icons/react/dist/csr/ArrowSquareOut";

// Notion-style inline PDF preview. Renders the file via native browser PDF
// viewer (iframe src=PDF URL) so users can scroll through a document
// without leaving the page. Falls back to a download button when the file
// fails to load. Height is fixed at 640px to match Notion's default.

function formatSize(bytes: number | undefined): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return "";
  const units = ["B", "KB", "MB", "GB"];
  let n = bytes;
  let i = 0;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i += 1;
  }
  return `${n.toFixed(n >= 100 ? 0 : n >= 10 ? 1 : 2)} ${units[i]}`;
}

export const PdfEmbedBlock = createReactBlockSpec(
  {
    type: "pdfEmbed" as const,
    propSchema: {
      url: { default: "" },
      name: { default: "PDF" },
      size: { default: 0 },
    },
    content: "none",
  },
  {
    render: (props) => {
      const { url, name, size } = props.block.props;
      if (!url) {
        return (
          <div className="border rounded-md p-4 text-sm text-muted-foreground my-1">
            PDF not loaded yet — upload in progress.
          </div>
        );
      }

      // Strip the #size=…&mime=… fragment before feeding to the iframe.
      // Some browsers (Safari) get confused by unknown fragments.
      const cleanUrl = url.split("#")[0];
      const displaySize = formatSize(Number(size));

      return (
        <div
          className="my-2 border border-border rounded-lg overflow-hidden bg-muted/30"
          contentEditable={false}
        >
          <div className="flex items-center gap-2 px-3 py-2 border-b border-border/60 bg-background/50">
            <FilePdf className="h-4 w-4 text-red-500 shrink-0" />
            <span
              className="text-sm font-medium truncate flex-1"
              title={name || "PDF"}
            >
              {name || "PDF"}
            </span>
            {displaySize && (
              <span className="text-xs text-muted-foreground tabular-nums shrink-0">
                {displaySize}
              </span>
            )}
            <a
              href={cleanUrl}
              target="_blank"
              rel="noopener noreferrer"
              title="Open in new tab"
              className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors shrink-0"
            >
              <ArrowSquareOut className="h-4 w-4" />
            </a>
            <a
              href={`${cleanUrl}?download=${encodeURIComponent(name || "file.pdf")}`}
              title="Download"
              className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors shrink-0"
            >
              <DownloadSimple className="h-4 w-4" />
            </a>
          </div>
          <iframe
            src={cleanUrl}
            className="w-full h-[60vh] max-h-[640px] min-h-[320px] bg-white dark:bg-neutral-900"
            style={{ border: 0 }}
            title={name || "PDF preview"}
          />
        </div>
      );
    },
  },
);
