"use client";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import {
  BlockerWithRelations,
  BLOCKER_STATUS_CONFIG,
  BLOCKER_PRIORITY_CONFIG,
  getBlockerAge,
  getResolutionDeadline,
} from "@/lib/types/blockers";
import { archiveBlocker } from "@/lib/actions/blockers";
import { useOrgConfig } from "@/contexts/org-config-context";
import {
  AlertTriangle,
  Archive,
  Calendar,
  Clock,
  User,
  Users,
  ArrowRight,
  FileText,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";

interface BlockerCardProps {
  blocker: BlockerWithRelations;
  orgSlug: string;
}

export function BlockerCard({ blocker, orgSlug }: BlockerCardProps) {
  const { singular } = useOrgConfig();
  const [archiving, setArchiving] = useState(false);
  const statusConfig = BLOCKER_STATUS_CONFIG[blocker.status];
  const priorityConfig = BLOCKER_PRIORITY_CONFIG[blocker.priority];
  const age = getBlockerAge(blocker.created_at);
  const deadline = getResolutionDeadline(blocker.target_resolution_date);

  const isResolved =
    blocker.status === "resolved" || blocker.status === "cancelled";

  async function handleArchive(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (!confirm("Archive this blocker? It will be hidden from all views."))
      return;
    setArchiving(true);
    await archiveBlocker(blocker.id);
  }

  return (
    <Card
      className={cn(
        "hover:shadow-md transition-shadow",
        isResolved && "opacity-60",
      )}
    >
      <CardHeader className="pb-3">
        <div className="flex items-start gap-3">
          {/* Priority indicator */}
          <div
            className={cn(
              "mt-1.5 h-3 w-3 rounded-full flex-shrink-0",
              priorityConfig.dotColor,
            )}
          />
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap mb-1">
              <Badge
                variant="outline"
                className={cn("text-xs", priorityConfig.color)}
              >
                {priorityConfig.label}
              </Badge>
              <Badge
                variant="secondary"
                className={cn("text-xs", statusConfig.color)}
              >
                {statusConfig.label}
              </Badge>
            </div>
            <Link
              href={`/org/${orgSlug}/blockers/${blocker.id}`}
              className="font-medium text-base leading-tight hover:text-primary hover:underline transition-colors"
            >
              {blocker.title}
            </Link>
          </div>
          <button
            onClick={handleArchive}
            disabled={archiving}
            className="mt-1 p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors flex-shrink-0"
            title="Archive blocker"
          >
            <Archive className="h-4 w-4" />
          </button>
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        {/* Description */}
        {blocker.description && (
          <p className="text-sm text-muted-foreground line-clamp-2">
            {blocker.description}
          </p>
        )}

        {/* Team blocking info */}
        {(blocker.blocked_team ||
          blocker.blocking_team ||
          blocker.blocking_person) && (
          <div className="flex items-center gap-2 text-sm">
            {blocker.blocked_team && (
              <div className="flex items-center gap-1 text-muted-foreground">
                <Users className="h-3.5 w-3.5" />
                <span>{blocker.blocked_team.name}</span>
              </div>
            )}
            {(blocker.blocking_team || blocker.blocking_person) && (
              <>
                <ArrowRight className="h-3 w-3 text-muted-foreground" />
                <div className="flex items-center gap-1 text-muted-foreground">
                  {blocker.blocking_team ? (
                    <>
                      <Users className="h-3.5 w-3.5" />
                      <span>{blocker.blocking_team.name}</span>
                    </>
                  ) : blocker.blocking_person ? (
                    <>
                      <User className="h-3.5 w-3.5" />
                      <span>{blocker.blocking_person.name}</span>
                    </>
                  ) : null}
                </div>
              </>
            )}
          </div>
        )}

        {/* Meta info */}
        <div className="flex items-center justify-between pt-2 border-t">
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            {/* Age */}
            <div className="flex items-center gap-1">
              <Clock className="h-3 w-3" />
              <span>{age.label}</span>
            </div>

            {/* Deadline */}
            {deadline && (
              <div
                className={cn(
                  "flex items-center gap-1",
                  deadline.isOverdue ? "text-red-500" : "",
                )}
              >
                <Calendar className="h-3 w-3" />
                <span>{deadline.label}</span>
              </div>
            )}
          </div>

          {/* Owner */}
          <div className="flex items-center gap-2">
            {blocker.owner ? (
              <div className="flex items-center gap-1.5">
                <Avatar className="h-6 w-6">
                  <AvatarFallback className="text-[10px]">
                    {blocker.owner.name.slice(0, 2).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <span className="text-xs text-muted-foreground">
                  {blocker.owner.name}
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                <span>Unassigned</span>
              </div>
            )}
          </div>
        </div>

        {/* Linked Task */}
        {blocker.task && (
          <div className="pt-2 border-t">
            <Link
              href={`/org/${orgSlug}/tasks/${blocker.task.id}`}
              className="flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground transition-colors group"
            >
              <FileText className="h-3.5 w-3.5" />
              <span className="group-hover:underline">
                Linked {singular("Tasks")}: {blocker.task.title}
              </span>
            </Link>
          </div>
        )}

        {/* Resolution notes (for resolved blockers) */}
        {blocker.status === "resolved" && blocker.resolution_notes && (
          <div className="pt-2 border-t">
            <p className="text-xs text-muted-foreground">
              <span className="font-medium">Resolution:</span>{" "}
              {blocker.resolution_notes}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
