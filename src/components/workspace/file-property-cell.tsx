"use client";

// File property cell — display + upload editor for the `file` database
// property type. Pre-Phase 2 the file type was wired in PropertyIcon and
// the type union but had no render or editor case, so any file column
// rendered as raw JSON in the table and was un-editable. This component
// closes that gap and reuses the existing `workspace-files` Supabase
// Storage bucket via uploadWorkspaceFile (same path used by inline file
// blocks in the page editor + comment attachments).
//
// Storage shape (database_row_values.value JSONB):
//   FilePropertyValue = Array<{ name, url, size?, mimeType? }>
//
// `url` already carries `#size=<bytes>&mime=<type>` as a fragment from
// uploadWorkspaceFile so external readers can reconstruct metadata
// without an extra column. We mirror them as separate fields too for
// convenience (and forward-compat if uploadWorkspaceFile ever changes).

import { useRef, useState, useTransition } from "react";
import { uploadWorkspaceFile } from "@/lib/actions/workspace";
import { Paperclip } from "@phosphor-icons/react/dist/csr/Paperclip";
import { X } from "@phosphor-icons/react/dist/csr/X";
import { Plus } from "@phosphor-icons/react/dist/csr/Plus";

export interface FileAttachment {
  name: string;
  url: string;
  size?: number;
  mimeType?: string;
}

export function parseFileValue(raw: unknown): FileAttachment[] {
  if (!raw) return [];
  // Legacy: a single string URL (pre-typed import). Treat as one
  // unnamed file so existing data still renders + can be edited.
  if (typeof raw === "string") {
    if (!raw.trim()) return [];
    return [{ name: raw.split("/").pop() || raw, url: raw }];
  }
  if (Array.isArray(raw)) {
    return raw.flatMap((item) => {
      if (typeof item === "string") {
        return item.trim()
          ? [{ name: item.split("/").pop() || item, url: item }]
          : [];
      }
      if (item && typeof item === "object") {
        const obj = item as Record<string, unknown>;
        const url = typeof obj.url === "string" ? obj.url : "";
        if (!url) return [];
        return [
          {
            name: typeof obj.name === "string" ? obj.name : url.split("/").pop() || url,
            url,
            size: typeof obj.size === "number" ? obj.size : undefined,
            mimeType:
              typeof obj.mimeType === "string"
                ? obj.mimeType
                : typeof obj.mime_type === "string"
                  ? (obj.mime_type as string)
                  : undefined,
          },
        ];
      }
      return [];
    });
  }
  return [];
}

export function FileCellDisplay({ value }: { value: unknown }) {
  const files = parseFileValue(value);
  if (files.length === 0) return null;
  if (files.length === 1) {
    const f = files[0];
    return (
      <a
        href={f.url}
        target="_blank"
        rel="noopener noreferrer"
        className="text-sm text-primary hover:underline truncate inline-flex items-center gap-1 max-w-[220px]"
        onClick={(e) => e.stopPropagation()}
      >
        <Paperclip className="w-3 h-3 shrink-0" />
        <span className="truncate">{f.name}</span>
      </a>
    );
  }
  // Multi-file: show first name + "+N more" so the row stays compact.
  const [first, ...rest] = files;
  return (
    <span className="text-sm inline-flex items-center gap-1 max-w-[220px]">
      <Paperclip className="w-3 h-3 shrink-0 text-muted-foreground" />
      <a
        href={first.url}
        target="_blank"
        rel="noopener noreferrer"
        className="text-primary hover:underline truncate"
        onClick={(e) => e.stopPropagation()}
      >
        {first.name}
      </a>
      <span className="text-muted-foreground">+{rest.length}</span>
    </span>
  );
}

export function FileCellEditor({
  value,
  pageId,
  onSave,
  compact = false,
}: {
  value: unknown;
  // pageId is passed to uploadWorkspaceFile to scope the storage path;
  // for database rows we pass the row id so files live alongside their
  // owning row in the bucket (mirrors how page block files are scoped).
  pageId?: string;
  onSave: (next: FileAttachment[]) => void;
  compact?: boolean;
}) {
  const [files, setFiles] = useState<FileAttachment[]>(() => parseFileValue(value));
  const [isPending, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);

  const handleUpload = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const arr = Array.from(fileList);
    startTransition(async () => {
      const uploaded: FileAttachment[] = [];
      for (const f of arr) {
        const fd = new FormData();
        fd.append("file", f);
        if (pageId) fd.append("pageId", pageId);
        const res = await uploadWorkspaceFile(fd);
        if (res) {
          uploaded.push({
            name: f.name,
            url: res.url,
            size: res.size,
            mimeType: res.mimeType,
          });
        }
      }
      if (uploaded.length === 0) return;
      const next = [...files, ...uploaded];
      setFiles(next);
      onSave(next);
    });
  };

  const removeAt = (idx: number) => {
    const next = files.filter((_, i) => i !== idx);
    setFiles(next);
    onSave(next);
  };

  return (
    <div
      className={
        compact
          ? "flex flex-wrap gap-1 items-center"
          : "flex flex-col gap-2 min-w-[260px]"
      }
      onClick={(e) => e.stopPropagation()}
    >
      {files.map((f, i) => (
        <span
          key={i}
          className="inline-flex items-center gap-1 text-xs px-1.5 py-0.5 rounded border border-border bg-muted/40 max-w-[180px]"
        >
          <Paperclip className="w-3 h-3 shrink-0 text-muted-foreground" />
          <a
            href={f.url}
            target="_blank"
            rel="noopener noreferrer"
            className="truncate text-primary hover:underline"
          >
            {f.name}
          </a>
          <button
            type="button"
            className="text-muted-foreground hover:text-foreground"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              removeAt(i);
            }}
            aria-label={`Remove ${f.name}`}
          >
            <X className="w-3 h-3" />
          </button>
        </span>
      ))}
      <button
        type="button"
        disabled={isPending}
        onClick={(e) => {
          e.stopPropagation();
          inputRef.current?.click();
        }}
        className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded border border-dashed border-border hover:border-primary/40 hover:bg-muted/40 disabled:opacity-50"
      >
        <Plus className="w-3 h-3" />
        {isPending ? "Uploading..." : files.length === 0 ? "Add file" : "Add"}
      </button>
      <input
        ref={inputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => handleUpload(e.target.files)}
      />
    </div>
  );
}
