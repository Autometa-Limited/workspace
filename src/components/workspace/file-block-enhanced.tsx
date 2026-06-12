"use client";

import { createReactBlockSpec } from "@blocknote/react";
import { File as FileIcon } from "@phosphor-icons/react/dist/csr/File";
import { FilePdf } from "@phosphor-icons/react/dist/csr/FilePdf";
import { FileDoc } from "@phosphor-icons/react/dist/csr/FileDoc";
import { FileXls } from "@phosphor-icons/react/dist/csr/FileXls";
import { FilePpt } from "@phosphor-icons/react/dist/csr/FilePpt";
import { FileZip } from "@phosphor-icons/react/dist/csr/FileZip";
import { FileText as FileTextIcon } from "@phosphor-icons/react/dist/csr/FileText";
import { DownloadSimple } from "@phosphor-icons/react/dist/csr/DownloadSimple";

// Drop-in replacement for BlockNote's default "file" block. Same prop
// surface so existing content keeps rendering, plus a size+mime label
// parsed from the URL fragment that uploadWorkspaceFile now appends
// (#size=1234&mime=application/pdf). Size only shows for uploads made
// AFTER the fragment was introduced — older files degrade gracefully
// (no label).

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

// Read #size=1234&mime=foo/bar from a URL without mutating it.
function parseFragment(url: string): { size: number; mime: string } {
  const hash = url.split("#")[1];
  if (!hash) return { size: 0, mime: "" };
  const params = new URLSearchParams(hash);
  const size = Number(params.get("size") || 0);
  const mime = params.get("mime") || "";
  return {
    size: Number.isFinite(size) ? size : 0,
    mime: mime ? decodeURIComponent(mime) : "",
  };
}

function pickIcon(mime: string, name: string) {
  const lowerName = (name || "").toLowerCase();
  if (mime === "application/pdf" || lowerName.endsWith(".pdf")) return FilePdf;
  if (mime.includes("word") || /\.(doc|docx)$/.test(lowerName)) return FileDoc;
  if (
    mime.includes("spreadsheet") ||
    mime.includes("excel") ||
    /\.(xls|xlsx|csv)$/.test(lowerName)
  )
    return FileXls;
  if (
    mime.includes("presentation") ||
    mime.includes("powerpoint") ||
    /\.(ppt|pptx)$/.test(lowerName)
  )
    return FilePpt;
  if (mime.includes("zip") || /\.(zip|rar|7z|tar|gz)$/.test(lowerName))
    return FileZip;
  if (mime.startsWith("text/") || /\.(txt|md|json)$/.test(lowerName))
    return FileTextIcon;
  return FileIcon;
}

export const FileBlockEnhanced = createReactBlockSpec(
  {
    type: "file" as const,
    propSchema: {
      // Match BlockNote's default file-block prop shape so drag/drop
      // and pre-existing content don't break.
      backgroundColor: { default: "default" },
      textColor: { default: "default" },
      name: { default: "" },
      url: { default: "" },
      caption: { default: "" },
      showPreview: { default: false },
      previewWidth: { default: 512 },
    },
    content: "none",
  },
  {
    render: (props) => {
      const { url, name, caption } = props.block.props;

      // Upload-in-progress: BlockNote leaves url empty until our action
      // resolves, and re-renders on each internal state change.
      if (!url) {
        return (
          <div
            className="my-1 border border-dashed border-border/60 rounded-md px-3 py-2 text-xs text-muted-foreground"
            contentEditable={false}
          >
            Uploading…
          </div>
        );
      }

      const { size, mime } = parseFragment(url);
      const Icon = pickIcon(mime, name);
      const cleanUrl = url.split("#")[0];
      const sizeLabel = formatSize(size);
      const displayName = name || "File";

      return (
        <div
          className="my-1 border border-border rounded-md bg-muted/20 hover:bg-muted/40 transition-colors"
          contentEditable={false}
        >
          <a
            href={`${cleanUrl}?download=${encodeURIComponent(displayName)}`}
            className="flex items-center gap-3 px-3 py-2 no-underline"
            download={displayName}
          >
            <Icon className="h-5 w-5 text-muted-foreground shrink-0" />
            <div className="flex-1 min-w-0">
              <div className="text-sm font-medium truncate">{displayName}</div>
              <div className="text-xs text-muted-foreground flex items-center gap-2">
                {sizeLabel && <span className="tabular-nums">{sizeLabel}</span>}
                {sizeLabel && mime && (
                  <span className="text-muted-foreground/40">·</span>
                )}
                {mime && <span className="truncate">{mime}</span>}
              </div>
            </div>
            <DownloadSimple className="h-4 w-4 text-muted-foreground/60 shrink-0" />
          </a>
          {caption && (
            <div className="px-3 pb-2 text-xs text-muted-foreground">
              {caption}
            </div>
          )}
        </div>
      );
    },
  },
);
