"use client";

import { useState } from "react";
import Link from "next/link";
import { MoreHorizontal, Trash2, ThumbsUp, ThumbsDown, ListTodo, Users, Gauge } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { Retro } from "@/lib/types/retros";
import { deleteRetro } from "@/lib/actions/retros";
import { useOrgConfig } from "@/contexts/org-config-context";

interface RetroCardProps {
  retro: Retro;
  orgSlug: string;
}

function getScoreColor(score: number) {
  if (score >= 8) return "bg-success";
  if (score >= 6) return "bg-lime-500";
  if (score >= 4) return "bg-yellow-500";
  if (score >= 2) return "bg-brand";
  return "bg-destructive";
}

export function RetroCard({ retro, orgSlug }: RetroCardProps) {
  const { singular } = useOrgConfig();
  const [showMenu, setShowMenu] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleDelete = async () => {
    setLoading(true);
    await deleteRetro(retro.id);
    setShowDeleteDialog(false);
    setLoading(false);
  };

  const totalItems =
    (retro.what_went_well?.length || 0) +
    (retro.what_didnt_go_well?.length || 0) +
    (retro.action_items?.length || 0);

  return (
    <>
      <Link href={`/org/${orgSlug}/retros/${retro.id}`}>
        <Card className="group hover:border-primary/50 transition-colors cursor-pointer overflow-hidden">
          <CardHeader className="pb-3 px-4">
            <div className="flex items-start justify-between gap-2">
              <div className="flex-1 min-w-0">
                <h3 className="font-semibold text-sm sm:text-base leading-tight line-clamp-2 mb-1">
                  {retro.sprint?.name ||
                    `${singular("Sprints")} ${retro.sprint?.number}`}
                </h3>
                <div className="flex items-center gap-2 text-sm text-muted-foreground flex-wrap">
                  {retro.team && (
                    <Badge variant="outline" className="text-[10px] sm:text-xs">
                      <Users className="h-3 w-3 mr-1" />
                      {retro.team.name}
                    </Badge>
                  )}
                  <span className="text-[10px] sm:text-xs">
                    {new Date(retro.created_at).toLocaleDateString()}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {retro.team_health_score && (
                  <Badge
                    className={cn(
                      "text-white text-[10px] sm:text-xs px-1.5 sm:px-2",
                      getScoreColor(retro.team_health_score)
                    )}
                  >
                    <Gauge className="h-3 w-3 sm:mr-1" />
                    <span className="hidden sm:inline">{retro.team_health_score}/10</span>
                    <span className="sm:hidden">{retro.team_health_score}</span>
                  </Badge>
                )}
                <div
                  className="relative"
                  onClick={(e) => e.preventDefault()}
                >
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 w-7 sm:h-8 sm:w-8 p-0 opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
                    onClick={(e) => {
                      e.preventDefault();
                      setShowMenu(!showMenu);
                    }}
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </Button>
                  {showMenu && (
                    <div className="absolute right-0 top-8 z-10 w-32 rounded-md border bg-popover p-1 shadow-md">
                      <button
                        className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm text-destructive hover:bg-accent"
                        onClick={(e) => {
                          e.preventDefault();
                          setShowDeleteDialog(true);
                          setShowMenu(false);
                        }}
                      >
                        <Trash2 className="h-4 w-4" />
                        Delete
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </CardHeader>
          <CardContent className="pt-0 px-4">
            <div className="flex items-center gap-3 sm:gap-4 text-sm">
              <div className="flex items-center gap-1 text-success">
                <ThumbsUp className="h-4 w-4" />
                <span>{retro.what_went_well?.length || 0}</span>
              </div>
              <div className="flex items-center gap-1 text-destructive">
                <ThumbsDown className="h-4 w-4" />
                <span>{retro.what_didnt_go_well?.length || 0}</span>
              </div>
              <div className="flex items-center gap-1 text-info">
                <ListTodo className="h-4 w-4" />
                <span>{retro.action_items?.length || 0}</span>
              </div>
              <span className="text-muted-foreground ml-auto text-xs">
                {totalItems} items
              </span>
            </div>

            {/* Preview of recent items */}
            {totalItems > 0 && (
              <div className="mt-3 space-y-1 overflow-hidden">
                {retro.what_went_well?.slice(0, 1).map((item, i) => (
                  <div
                    key={`well-${i}`}
                    className="text-xs text-muted-foreground flex items-center gap-2 min-w-0"
                  >
                    <span className="text-success shrink-0">+</span>
                    <span className="truncate">{item}</span>
                  </div>
                ))}
                {retro.action_items?.slice(0, 1).map((item, i) => (
                  <div
                    key={`action-${i}`}
                    className="text-xs text-muted-foreground flex items-center gap-2 min-w-0"
                  >
                    <span className="text-info shrink-0">•</span>
                    <span className="truncate">{item}</span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </Link>

      {/* Delete Confirmation Dialog */}
      <Dialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <DialogContent onClick={(e) => e.stopPropagation()}>
          <DialogHeader>
            <DialogTitle>Delete Retrospective</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Are you sure you want to delete this retrospective? All items and
            scores will be permanently removed.
          </p>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setShowDeleteDialog(false)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleDelete}
              disabled={loading}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
