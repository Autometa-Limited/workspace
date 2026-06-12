"use client";

import { useState, useTransition } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import {
  updatePageCustomize,
  type PageCustomize,
} from "@/lib/actions/workspace";
import { useRouter } from "next/navigation";

// Notion-parity "Customize page" panel. Renders the 4 supported toggles
// over the current PageCustomize jsonb. All writes are optimistic so
// the switch flips instantly; the server roundtrip only matters for
// persistence + revalidation.

interface CustomizePageDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pageId: string;
  initial: PageCustomize;
}

const ROW_CLASS =
  "flex items-center justify-between py-2.5 border-b border-border/40 last:border-b-0";

export function CustomizePageDialog({
  open,
  onOpenChange,
  pageId,
  initial,
}: CustomizePageDialogProps) {
  const [state, setState] = useState<PageCustomize>(initial);
  const [, startTransition] = useTransition();
  const router = useRouter();

  const update = (partial: PageCustomize) => {
    const next = { ...state, ...partial };
    setState(next);
    startTransition(async () => {
      await updatePageCustomize(pageId, partial);
      router.refresh();
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Customize page</DialogTitle>
          <DialogDescription>
            Display preferences for this page. Saved instantly.
          </DialogDescription>
        </DialogHeader>
        <div className="mt-2">
          <div className={ROW_CLASS}>
            <div>
              <div className="text-sm font-medium">Full width</div>
              <div className="text-xs text-muted-foreground">
                Use the entire screen width for the content area.
              </div>
            </div>
            <Switch
              checked={state.page_width === "wide"}
              onCheckedChange={(checked) =>
                update({ page_width: checked ? "wide" : "default" })
              }
            />
          </div>
          <div className={ROW_CLASS}>
            <div>
              <div className="text-sm font-medium">Small text</div>
              <div className="text-xs text-muted-foreground">
                Compact line-height and a smaller base font.
              </div>
            </div>
            <Switch
              checked={!!state.small_text}
              onCheckedChange={(checked) => update({ small_text: checked })}
            />
          </div>
          <div className={ROW_CLASS}>
            <div>
              <div className="text-sm font-medium">Show backlinks</div>
              <div className="text-xs text-muted-foreground">
                Display the list of pages linking here at the bottom.
              </div>
            </div>
            <Switch
              checked={!state.hide_backlinks}
              onCheckedChange={(checked) => update({ hide_backlinks: !checked })}
            />
          </div>
          <div className={ROW_CLASS}>
            <div>
              <div className="text-sm font-medium">Show comments</div>
              <div className="text-xs text-muted-foreground">
                Open the comments sidebar on this page.
              </div>
            </div>
            <Switch
              checked={!state.hide_comments}
              onCheckedChange={(checked) => update({ hide_comments: !checked })}
            />
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
