"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Paperclip, Upload, X, ExternalLink, FileText } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { attachFileToTask, removeTaskAttachment } from "@/lib/actions/tasks";
import type { TaskAttachment } from "@/lib/types/tasks";

interface TaskAttachmentsProps {
  taskId: string;
  initial: TaskAttachment[];
}

function isPdf(a: TaskAttachment): boolean {
  return a.mime === "application/pdf" || /\.pdf$/i.test(a.name);
}

function humanSize(bytes: number): string {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * File attachments on a task. Drop (or upload) files — PDFs render inline in an
 * embedded viewer, other types show as an open link. Files are stored in the
 * workspace-files bucket and tracked in tasks.attachments.
 */
export function TaskAttachments({ taskId, initial }: TaskAttachmentsProps) {
  const router = useRouter();
  const [items, setItems] = useState<TaskAttachment[]>(initial);
  const [dragOver, setDragOver] = useState(false);
  const [pending, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);

  const upload = (files: File[]) =>
    startTransition(async () => {
      for (const file of files) {
        const fd = new FormData();
        fd.append("file", file);
        fd.append("pageId", taskId);
        const res = await attachFileToTask(taskId, fd);
        if (!res.success) {
          toast.error("Upload failed", { description: res.error });
          continue;
        }
        const added = res.data;
        setItems((s) => [...s, added]);
        toast.success(`Attached ${file.name}`);
      }
      router.refresh();
    });

  const remove = (url: string) =>
    startTransition(async () => {
      const res = await removeTaskAttachment(taskId, url);
      if (res.success) {
        setItems((s) => s.filter((a) => a.url !== url));
        toast.success("Attachment removed");
        router.refresh();
      } else {
        toast.error("Failed to remove", { description: res.error });
      }
    });

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length) upload(files);
  };

  return (
    <Card
      data-testid="task-attachments"
      onDragOver={(e) => {
        e.preventDefault();
        if (!dragOver) setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={onDrop}
      className={cn(dragOver && "ring-2 ring-brand ring-offset-2")}
    >
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center justify-between text-sm font-medium text-muted-foreground">
          <span className="flex items-center gap-2">
            <Paperclip className="h-4 w-4" />
            Attachments ({items.length})
          </span>
          <input
            ref={inputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              if (files.length) upload(files);
              e.target.value = "";
            }}
          />
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2"
            disabled={pending}
            onClick={() => inputRef.current?.click()}
          >
            <Upload className="mr-1 h-4 w-4" />
            Upload
          </Button>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {items.length === 0 ? (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className={cn(
              "flex w-full flex-col items-center justify-center gap-1 rounded-md border border-dashed py-8 text-sm text-muted-foreground transition-colors hover:bg-muted/50",
              dragOver && "border-brand bg-brand/5 text-brand",
            )}
          >
            <Upload className="h-5 w-5" />
            <span>Drag a file here (.md, PDF, image…), or click to upload</span>
            <span className="text-xs">Each shows as an attachment — PDFs preview inline</span>
          </button>
        ) : (
          items.map((a) => (
            <div key={a.url} className="rounded-md border">
              <div className="flex items-center gap-2 px-3 py-2">
                <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="flex-1 truncate text-sm">{a.name}</span>
                {a.size > 0 && (
                  <span className="text-xs text-muted-foreground">
                    {humanSize(a.size)}
                  </span>
                )}
                <a
                  href={a.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-muted-foreground hover:text-foreground"
                  aria-label="Open"
                >
                  <ExternalLink className="h-4 w-4" />
                </a>
                <button
                  onClick={() => remove(a.url)}
                  disabled={pending}
                  className="text-muted-foreground hover:text-destructive"
                  aria-label="Remove attachment"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              {isPdf(a) && (
                <iframe
                  src={a.url}
                  title={a.name}
                  className="h-96 w-full rounded-b-md border-t bg-muted"
                />
              )}
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}
