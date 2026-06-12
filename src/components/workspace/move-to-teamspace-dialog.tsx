"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Folder } from "@phosphor-icons/react/dist/csr/Folder";
import {
  getTeamspaces,
  getWorkspacePage,
  movePageToTeamspace,
  type WorkspaceTeamspace,
} from "@/lib/actions/workspace";

interface MoveToTeamspaceDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pageId: string;
}

export function MoveToTeamspaceDialog({
  open,
  onOpenChange,
  pageId,
}: MoveToTeamspaceDialogProps) {
  const router = useRouter();
  const [teamspaces, setTeamspaces] = useState<WorkspaceTeamspace[]>([]);
  const [currentTeamspaceId, setCurrentTeamspaceId] = useState<string | null>(
    null,
  );
  const [loading, setLoading] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  // Lazy-load page metadata + teamspace list on open. Both calls run
  // serially to avoid the Turbopack cookie race (two parallel server
  // actions reading auth cookies panics under Next.js 16).
  useEffect(() => {
    if (!open) return;
    setLoading(true);
    (async () => {
      try {
        const page = await getWorkspacePage(pageId);
        if (!page) {
          setError("Page not found");
          return;
        }
        setCurrentTeamspaceId(page.teamspace_id ?? null);
        const ts = await getTeamspaces(page.org_id);
        setTeamspaces(ts);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Load failed");
      } finally {
        setLoading(false);
      }
    })();
  }, [open, pageId]);

  const move = (teamspaceId: string | null) => {
    if (pending || teamspaceId === currentTeamspaceId) return;
    setError(null);
    startTransition(async () => {
      try {
        const ok = await movePageToTeamspace(pageId, teamspaceId);
        if (!ok) {
          setError(
            "Could not move. You need org_owner role and the page must be top-level.",
          );
          return;
        }
        onOpenChange(false);
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Move failed");
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Move to teamspace</DialogTitle>
        </DialogHeader>
        <div className="space-y-2">
          {loading && (
            <div className="text-xs text-muted-foreground py-2">Loading…</div>
          )}
          {!loading && teamspaces.length === 0 && (
            <div className="text-xs text-muted-foreground py-2">
              No teamspaces available.
            </div>
          )}
          {teamspaces.map((ts) => {
            const isCurrent = ts.id === currentTeamspaceId;
            return (
              <button
                key={ts.id}
                onClick={() => move(ts.id)}
                disabled={pending || isCurrent}
                className="w-full flex items-center gap-2 px-2 py-2 rounded-md hover:bg-muted text-sm text-left disabled:opacity-50"
              >
                <Folder className="h-4 w-4 text-muted-foreground" />
                <span className="flex-1">{ts.name}</span>
                {isCurrent && (
                  <span className="text-[10px] text-muted-foreground bg-muted px-1.5 py-0.5 rounded">
                    Current
                  </span>
                )}
              </button>
            );
          })}
          <div className="border-t pt-2">
            <button
              onClick={() => move(null)}
              disabled={pending || currentTeamspaceId === null}
              className="w-full flex items-center gap-2 px-2 py-2 rounded-md hover:bg-muted text-sm text-left disabled:opacity-50"
            >
              <Folder className="h-4 w-4 text-muted-foreground" />
              <span className="flex-1">Move to Private</span>
              {currentTeamspaceId === null && (
                <span className="text-[10px] text-muted-foreground bg-muted px-1.5 py-0.5 rounded">
                  Current
                </span>
              )}
            </button>
          </div>
          {error && (
            <div className="text-xs text-destructive">{error}</div>
          )}
        </div>
        <div className="flex justify-end pt-2">
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={pending}
          >
            Cancel
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
