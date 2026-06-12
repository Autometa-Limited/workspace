"use client";

/**
 * Import Markdown dialog. Two input modes:
 *   - File upload (one or more .md files)
 *   - Paste a single markdown blob
 *
 * Hands off to importMarkdownBulk so multi-file imports run through a
 * single round-trip per file (server action serialises them to avoid
 * the Turbopack cookie-race trap).
 */

import { useState, useTransition } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  importMarkdownAsPage,
  importMarkdownBulk,
  type BulkImportResult,
} from "@/lib/actions/markdown-import";

interface ImportMarkdownDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  parentId?: string | null;
  teamspaceId?: string | null;
}

export function ImportMarkdownDialog({
  open,
  onOpenChange,
  parentId,
  teamspaceId,
}: ImportMarkdownDialogProps) {
  const [files, setFiles] = useState<File[]>([]);
  const [pasted, setPasted] = useState("");
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<BulkImportResult | null>(null);
  const [pasteResultMsg, setPasteResultMsg] = useState<string | null>(null);

  const reset = () => {
    setFiles([]);
    setPasted("");
    setResult(null);
    setPasteResultMsg(null);
  };

  const handleFilesChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []);
    setFiles(picked);
    setResult(null);
  };

  const handleImport = () => {
    if (pending) return;
    setResult(null);
    setPasteResultMsg(null);
    startTransition(async () => {
      try {
        // Paste path first (singular). If both are populated we run
        // them back-to-back so users don't have to make two trips.
        if (pasted.trim()) {
          const res = await importMarkdownAsPage({
            markdown: pasted,
            parentId: parentId ?? null,
            teamspaceId: teamspaceId ?? null,
            fallbackTitle: "Untitled",
          });
          setPasteResultMsg(
            res.ok ? `Created: ${res.page?.title ?? "page"}` : `Failed: ${res.error}`,
          );
        }
        if (files.length > 0) {
          const items = await Promise.all(
            files.map(async (f) => ({ name: f.name, markdown: await f.text() })),
          );
          const bulk = await importMarkdownBulk(
            items,
            parentId ?? null,
            teamspaceId ?? null,
          );
          setResult(bulk);
        }
      } catch (err) {
        console.error("[ImportMarkdownDialog] import failed", err);
        setPasteResultMsg(
          err instanceof Error ? `Failed: ${err.message}` : "Failed",
        );
      }
    });
  };

  const handleClose = (next: boolean) => {
    onOpenChange(next);
    if (!next) reset();
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Import Markdown</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div>
            <label className="text-sm font-medium mb-1 block">
              Upload .md files
            </label>
            <input
              type="file"
              accept=".md,text/markdown,text/plain"
              multiple
              onChange={handleFilesChange}
              disabled={pending}
              className="block w-full text-sm file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border file:bg-muted file:text-sm hover:file:bg-muted/80"
            />
            {files.length > 0 && (
              <p className="text-xs text-muted-foreground mt-1">
                {files.length} file{files.length === 1 ? "" : "s"} selected
              </p>
            )}
          </div>

          <div className="text-xs text-muted-foreground text-center">— or —</div>

          <div>
            <label className="text-sm font-medium mb-1 block">
              Paste markdown
            </label>
            <Textarea
              value={pasted}
              onChange={(e) => setPasted(e.target.value)}
              placeholder={`---\ntitle: My Page\nicon: 📄\n---\n\n# Heading\n\nSome content...`}
              rows={8}
              disabled={pending}
              className="font-mono text-xs"
            />
          </div>

          {pasteResultMsg && (
            <div className="text-xs px-2 py-1.5 rounded bg-muted">
              {pasteResultMsg}
            </div>
          )}

          {result && (
            <div className="text-xs space-y-1 max-h-32 overflow-y-auto border rounded p-2">
              <div className="font-medium">
                Imported {result.ok} of {result.ok + result.failed} files
              </div>
              {result.results.map((r) => (
                <div
                  key={r.name}
                  className={r.ok ? "text-muted-foreground" : "text-destructive"}
                >
                  {r.ok ? "✓" : "✗"} {r.name}
                  {r.error ? ` — ${r.error}` : ""}
                </div>
              ))}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="outline"
              onClick={() => handleClose(false)}
              disabled={pending}
            >
              Cancel
            </Button>
            <Button
              onClick={handleImport}
              disabled={pending || (files.length === 0 && !pasted.trim())}
            >
              {pending ? "Importing…" : "Import"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
