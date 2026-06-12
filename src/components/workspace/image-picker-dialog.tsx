"use client";

// Picker for the "Reference an image" slash command. Shows every image
// already uploaded in the workspace (newest first) as a thumbnail grid;
// choosing one inserts a normal image block pointing at the SAME stored
// file — a true reference, no re-upload and no extra storage. Mirrors the
// SyncedBlockPickerDialog shape (fetch-on-open, search, onSelect → insert
// handled by the slash-menu path that owns the cursor anchor).

import { useEffect, useMemo, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { CircleNotch as Loader2 } from "@phosphor-icons/react/dist/csr/CircleNotch";
import { listWorkspaceImages } from "@/lib/actions/workspace";
import type { WorkspaceImage } from "@/lib/utils/workspace-images";

export function ImagePickerDialog({
  open,
  onOpenChange,
  onSelect,
}: {
  open: boolean;
  onOpenChange: (next: boolean) => void;
  onSelect: (url: string, name: string) => void;
}) {
  const [images, setImages] = useState<WorkspaceImage[]>([]);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [query, setQuery] = useState("");

  // Fetch once on first open; cached for the dialog's lifetime so re-opening
  // within a session is instant.
  useEffect(() => {
    if (!open || loaded) return;
    let cancelled = false;
    setLoading(true);
    listWorkspaceImages()
      .then((rows) => {
        if (cancelled) return;
        setImages(rows);
        setLoaded(true);
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [open, loaded]);

  // Reset the search each time the dialog closes.
  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  const filtered = useMemo(() => {
    if (!query.trim()) return images;
    const q = query.toLowerCase();
    return images.filter((i) => i.name.toLowerCase().includes(q));
  }, [images, query]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl p-0 gap-0 max-h-[80vh] overflow-hidden flex flex-col">
        <DialogHeader className="px-4 py-3 border-b">
          <DialogTitle className="text-sm font-medium">
            Reference an image
          </DialogTitle>
        </DialogHeader>

        <div className="px-3 pt-3">
          <Input
            placeholder="Search images by name…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoFocus
          />
        </div>

        <div className="flex-1 overflow-y-auto p-3">
          {loading ? (
            <div className="flex items-center justify-center py-10 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin mr-2" />
              Loading images…
            </div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-10 text-sm text-muted-foreground">
              {images.length === 0
                ? "No images uploaded in this workspace yet."
                : `No images match "${query}"`}
            </div>
          ) : (
            <div
              className="grid grid-cols-2 sm:grid-cols-3 gap-3"
              data-testid="image-picker-grid"
            >
              {filtered.map((img) => (
                <button
                  key={img.url}
                  type="button"
                  title={img.name}
                  onClick={() => {
                    onSelect(img.url, img.name);
                    onOpenChange(false);
                  }}
                  className="group flex flex-col rounded-md border border-border overflow-hidden text-left hover:border-primary/60 hover:ring-1 hover:ring-primary/30 transition-colors"
                >
                  <span className="block aspect-video bg-muted/40 overflow-hidden">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={img.url}
                      alt={img.name}
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform group-hover:scale-[1.02]"
                    />
                  </span>
                  <span className="px-2 py-1.5 text-xs truncate text-foreground/80">
                    {img.name}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
